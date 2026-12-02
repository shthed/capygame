// Pure Deterministic Capytorio Coal Power Plant (Autopilot) Spatial Planner
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.
//
// Capabilities:
// 1. Detects existing Coal Power Stations (Boiler / Steam engine clusters) and repairs broken ones
//    in-place instead of duplicating them.
// 2. Adopts existing starter-lake Water pipe networks / Offshore pumps with spare capacity before
//    ever placing a new Offshore pump.
// 3. Plans a compact 4-orientation rotatable 6x14 (1 Offshore pump -> 2 Boilers -> 4 Steam engines,
//    3.6 MW) self-starting coal power plant with smart Pipe + Pipe-to-ground routing, Burner inserters,
//    2 Coal Electric mining drills, and a Small electric pole relay chain back to the main UFO grid.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
} from '../CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from './CapytorioElectricNetwork';
import {
  getMachineFluidBoxTemplates,
  isValidOffshorePumpShoreline,
  oppositeFluidDir,
  resolveOffshorePumpAutoDir,
} from './CapytorioFluidNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from './CapytorioLogisticsMath';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
} from './CapytorioTerrainGen';
import {
  routeBeltWithTunnels,
  tileKey,
  type GridCoord,
  type PlannedBeltDrag,
  type PlannedCollectUfo,
  type PlannedFuelGenerator,
  type PlannedHandMine,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
} from './CapytorioStarterTutorialPlanner';
import {
  createTutorialPoleBudget,
  formatTutorialPoleDisplayName,
  getTutorialPoleCenter,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPolePlacement,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';

export const COAL_POWER_UNDERGROUND_PIPE_MAX_SPAN = 10;
export const COAL_POWER_SMALL_POLE_WIRE_REACH =
  CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole?.maxWireDistance ?? 7.5;
export const COAL_POWER_SMALL_POLE_SUPPLY =
  CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole?.supplyAreaDistance ?? 2.5;

export interface PlannedPipeDrag {
  kind: 'drag_pipe_line';
  label: string;
  thought?: string;
  /** Ordered surface tiles to connect with Pipe (tunnel entry/exit tiles included; buried spans omitted). */
  path: GridCoord[];
  /** Underground Pipe-to-ground jump pairs embedded along `path`. */
  tunnels: PlannedTunnelPair[];
}

export interface PlannedPoleRelay {
  kind: 'place_pole_relay';
  label: string;
  thought?: string;
  poles: Array<GridCoord & { toolId?: TutorialElectricPoleId }>;
}

export interface PlannedVerifyColdStart {
  kind: 'verify_cold_start';
  label: string;
  thought?: string;
  standTile: GridCoord;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
}

export interface PlannedVerifyCoalPowerGrid {
  kind: 'verify_coal_power_grid';
  label: string;
  thought?: string;
  standTile: GridCoord;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
  requireMainGridLink: boolean;
}

export interface PlannedSurveyNote {
  kind: 'survey_note';
  label: string;
  thought?: string;
  targetTile: GridCoord;
}

export type CoalPowerTutorialAction =
  | PlannedCollectUfo
  | PlannedSurveyNote
  | PlannedMachineBuild
  | PlannedPipeDrag
  | PlannedBeltDrag
  | PlannedPoleRelay
  | PlannedHandMine
  | PlannedFuelGenerator
  | PlannedVerifyColdStart
  | PlannedVerifyCoalPowerGrid;

export interface CoalPowerTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: CoalPowerTutorialAction[];
}

export type CoalPowerPlanMode = 'build_new' | 'repair_existing' | 'already_healthy';

export interface CoalPowerTutorialPlan {
  mode: CoalPowerPlanMode;
  adoptedWaterNetwork: boolean;
  adoptedExistingStation: boolean;
  repairSummary: string[];
  waterTapTile: GridCoord;
  offshorePumpTile: GridCoord | null;
  offshorePumpDir: CapytorioDirection | null;
  boilerTiles: GridCoord[];
  steamEngineTiles: GridCoord[];
  coalDrillTiles: GridCoord[];
  standTile: GridCoord;
  phases: CoalPowerTutorialPhase[];
}

export type CoalPowerTutorialPlanResult =
  | { ok: true; plan: CoalPowerTutorialPlan }
  | { ok: false; reason: string };

interface RotatedSubRect {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  width: number;
  height: number;
}

const BLOCK_W = 6;
const BLOCK_H = 14;

/**
 * Rigidly rotates a sub-rectangle `(lx, lz, bw, bh, localDir)` inside a `BLOCK_W x BLOCK_H`
 * (6x14) power-block frame to world coordinates at `(originGx, originGz)` with orientation `blockDir`.
 * Matches `CapytorioFluidNetwork.rotateLocalPort` clockwise 90-degree convention exactly.
 */
export function transformBlockSubRect(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  lx: number,
  lz: number,
  bw: number,
  bh: number,
  localDir: CapytorioDirection
): RotatedSubRect {
  const dir = ((localDir + blockDir) & 3) as CapytorioDirection;
  if (blockDir === 0) {
    return { gx: originGx + lx, gz: originGz + lz, dir, width: bw, height: bh };
  }
  if (blockDir === 1) {
    return {
      gx: originGx + (BLOCK_H - lz - bh),
      gz: originGz + lx,
      dir,
      width: bh,
      height: bw,
    };
  }
  if (blockDir === 2) {
    return {
      gx: originGx + (BLOCK_W - lx - bw),
      gz: originGz + (BLOCK_H - lz - bh),
      dir,
      width: bw,
      height: bh,
    };
  }
  return {
    gx: originGx + lz,
    gz: originGz + (BLOCK_W - lx - bw),
    dir,
    width: bh,
    height: bw,
  };
}

function transformBlockTile(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  lx: number,
  lz: number
): GridCoord {
  if (blockDir === 0) {
    return { gx: originGx + lx, gz: originGz + lz };
  }
  if (blockDir === 1) {
    return { gx: originGx + (BLOCK_H - 1 - lz), gz: originGz + lx };
  }
  if (blockDir === 2) {
    return { gx: originGx + (BLOCK_W - 1 - lx), gz: originGz + (BLOCK_H - 1 - lz) };
  }
  return { gx: originGx + lz, gz: originGz + (BLOCK_W - 1 - lx) };
}

function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz);
}

function euclid(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function isTileInsideLandingPad(gx: number, gz: number): boolean {
  return (
    gx >= CAPYTORIO_LANDING_PAD_GX - 1 &&
    gx <= CAPYTORIO_LANDING_PAD_GX + 1 &&
    gz >= CAPYTORIO_LANDING_PAD_GZ - 1 &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + 1
  );
}

function canPlaceDryRect(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>
): boolean {
  // O(1) landing pad 3x3 bounding-box overlap rejection
  if (
    gx <= CAPYTORIO_LANDING_PAD_GX + 1 &&
    gx + width - 1 >= CAPYTORIO_LANDING_PAD_GX - 1 &&
    gz <= CAPYTORIO_LANDING_PAD_GZ + 1 &&
    gz + height - 1 >= CAPYTORIO_LANDING_PAD_GZ - 1
  ) {
    return false;
  }
  if (reserved.size > 0) {
    for (let dx = 0; dx < width; dx++) {
      for (let dz = 0; dz < height; dz++) {
        if (reserved.has(tileKey(gx + dx, gz + dz))) return false;
      }
    }
  }
  // `canFootprintFit(..., allowWater = false)` checks both machine occupancy and water terrain
  return engine.canFootprintFit(gx, gz, width, height, undefined, false, false);
}

function markRectReserved(
  reserved: Set<string>,
  gx: number,
  gz: number,
  width: number,
  height: number
): void {
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      reserved.add(tileKey(gx + dx, gz + dz));
    }
  }
}

function countOreTilesInRect(gx: number, gz: number, width: number, height: number): number {
  let count = 0;
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (sampleCapytorioBaseResource(gx + dx, gz + dz) !== null) count++;
    }
  }
  return count;
}

function isWaterFn(gx: number, gz: number): boolean {
  return isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

function getMachineVariant(m: CapytorioMachine): CapytorioItemId {
  return m.variantItemId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.type];
}

function getBoilerWaterAdjacentTiles(boiler: CapytorioMachine): GridCoord[] {
  const templates = getMachineFluidBoxTemplates(
    boiler.type,
    boiler.variantItemId,
    boiler.gx,
    boiler.gz,
    boiler.dir,
    boiler.recipeId
  );
  const waterBox = templates[0];
  if (!waterBox) return [];
  const out: GridCoord[] = [];
  for (const port of waterBox.ports) {
    out.push({
      gx: port.gx + CAPYTORIO_DIR_DX[port.outDir],
      gz: port.gz + CAPYTORIO_DIR_DZ[port.outDir],
    });
  }
  return out;
}

function getBoilerSteamOutputPort(boiler: CapytorioMachine): {
  gx: number;
  gz: number;
  outDir: CapytorioDirection;
} | null {
  const templates = getMachineFluidBoxTemplates(
    boiler.type,
    boiler.variantItemId,
    boiler.gx,
    boiler.gz,
    boiler.dir,
    boiler.recipeId
  );
  const steamBox = templates[1];
  if (!steamBox || steamBox.ports.length === 0) return null;
  return steamBox.ports[0];
}

export interface ExistingWaterTapCandidate {
  /** Empty dry land tile adjacent to an existing water pipe/pump where our new pipe starts. */
  tapTile: GridCoord;
  /** The existing water entity providing water (pipe, pipe_to_ground, tank, or offshore_pump). */
  sourceMachineId: number;
  sourceTile: GridCoord;
  boilersOnSegment: number;
}

/**
 * Checks whether the map already has an active starter-lake water network (`offshore_pump` or
 * water-carrying pipe/tank fed by an `offshore_pump` with spare capacity for 2+ more boilers).
 */
export function findExistingStarterWaterTaps(
  engine: CapytorioFactoryEngine,
  maxRadiusFromOrigin: number = 96
): ExistingWaterTapCandidate[] {
  engine.ensureFluidNetworkSynced();

  // Count how many boilers are on each fluid segment and whether an offshore_pump feeds it
  const segmentHasPump = new Set<number>();
  const segmentBoilerCount = new Map<number, number>();

  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (v === 'offshore_pump') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) segmentHasPump.add(seg.segmentId);
    } else if (v === 'boiler') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) {
        segmentBoilerCount.set(seg.segmentId, (segmentBoilerCount.get(seg.segmentId) ?? 0) + 1);
      }
    }
  }

  if (segmentHasPump.size === 0) return [];

  const seenTapKeys = new Set<string>();
  const candidates: ExistingWaterTapCandidate[] = [];

  for (const m of engine.machines.values()) {
    const distOrigin = Math.hypot(m.gx - CAPYTORIO_LANDING_PAD_GX, m.gz - CAPYTORIO_LANDING_PAD_GZ);
    if (distOrigin > maxRadiusFromOrigin) continue;

    const v = getMachineVariant(m);
    if (
      v !== 'offshore_pump' &&
      v !== 'pipe' &&
      v !== 'pipe_to_ground' &&
      v !== 'storage_tank'
    ) {
      continue;
    }

    const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
    if (!seg || !segmentHasPump.has(seg.segmentId)) continue;
    if (seg.fluidId !== null && seg.fluidId !== 'water') continue;

    const boilersOnSegment = segmentBoilerCount.get(seg.segmentId) ?? 0;
    // 1 Offshore pump = 1200/s water = 200 Boilers at 6/s each (1:10 ratio); keep 2-boiler margin
    if (boilersOnSegment >= 198) continue;

    const templates = getMachineFluidBoxTemplates(m.type, m.variantItemId, m.gx, m.gz, m.dir, m.recipeId);
    const box0 = templates[0];
    if (!box0) continue;

    for (const port of box0.ports) {
      const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
      const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
      const key = tileKey(nx, nz);
      if (seenTapKeys.has(key)) continue;
      if (isTileInsideLandingPad(nx, nz)) continue;
      if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
      if (isWaterFn(nx, nz)) continue;

      const mix = engine.fluidNetwork.checkFluidMixingForPlacement('chest', 'pipe', nx, nz, 0);
      if (!mix.ok) continue;

      seenTapKeys.add(key);
      candidates.push({
        tapTile: { gx: nx, gz: nz },
        sourceMachineId: m.id,
        sourceTile: { gx: port.gx, gz: port.gz },
        boilersOnSegment,
      });
    }
  }

  return candidates;
}

export interface CoalDrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  ejectTile: GridCoord;
  coalTile: GridCoord;
  coalTileCount: number;
}

/**
 * Scans expanding rings around the UFO Landing Pad once for dry Coal ore tiles.
 * Callers can cache the returned array across multiple `findCoalDrillPlacements` calls per seed.
 */
export function scanStarterCoalTiles(maxRadius: number = 150): GridCoord[] {
  const coalTiles: GridCoord[] = [];
  let firstHitRing = -1;
  for (let r = 2; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dz of [-r, r]) {
        const gx = CAPYTORIO_LANDING_PAD_GX + dx;
        const gz = CAPYTORIO_LANDING_PAD_GZ + dz;
        if (sampleCapytorioBaseResource(gx, gz)?.resource === 'coal' && !isWaterFn(gx, gz)) {
          if (firstHitRing < 0) firstHitRing = r;
          coalTiles.push({ gx, gz });
        }
      }
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      for (const dx of [-r, r]) {
        const gx = CAPYTORIO_LANDING_PAD_GX + dx;
        const gz = CAPYTORIO_LANDING_PAD_GZ + dz;
        if (sampleCapytorioBaseResource(gx, gz)?.resource === 'coal' && !isWaterFn(gx, gz)) {
          if (firstHitRing < 0) firstHitRing = r;
          coalTiles.push({ gx, gz });
        }
      }
    }
    if (firstHitRing >= 0 && coalTiles.length >= 40 && r >= firstHitRing + 12) break;
  }
  return coalTiles;
}

/**
 * Finds the best Coal patch near the starter area (and optionally near `preferNear`), returning
 * 1-2 non-overlapping blackout-proof `Burner mining drill` (2x2) placements plus a hand-mineable Coal tile.
 */
export function findCoalDrillPlacements(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  preferNear?: GridCoord,
  maxRadius: number = 150,
  cachedCoalTiles?: readonly GridCoord[]
): { drills: CoalDrillCandidate[]; handMineTile: GridCoord } | null {
  // 1. Reuse cached Coal tiles if provided, otherwise scan once around origin
  const coalTiles: GridCoord[] = cachedCoalTiles
    ? cachedCoalTiles.slice()
    : scanStarterCoalTiles(maxRadius);

  if (coalTiles.length === 0) return null;

  // Sort Coal tiles closest to target (or Landing Pad)
  const anchor = preferNear ?? { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };
  coalTiles.sort((a, b) => manhattan(a, anchor) - manhattan(b, anchor));

  // Score candidate 2x2 Burner mining drill footprints over Coal tiles
  const triedAnchors = new Set<number>();
  const scored: Array<{ cand: CoalDrillCandidate; score: number }> = [];

  const maxSeedTiles = Math.min(coalTiles.length, 48);
  for (let i = 0; i < maxSeedTiles; i++) {
    const ct = coalTiles[i];
    for (let ox = -1; ox <= 0; ox++) {
      for (let oz = -1; oz <= 0; oz++) {
        const gx = ct.gx + ox;
        const gz = ct.gz + oz;
        const aKey = (gx + 32768) * 65536 + (gz + 32768);
        if (triedAnchors.has(aKey)) continue;
        triedAnchors.add(aKey);

        if (!canPlaceDryRect(engine, gx, gz, 2, 2, reserved)) continue;

        // Ensure footprint contains coal and NO other ore types if avoidable
        let coalCount = 0;
        let otherOre = 0;
        for (let dx = 0; dx < 2; dx++) {
          for (let dz = 0; dz < 2; dz++) {
            const res = sampleCapytorioBaseResource(gx + dx, gz + dz)?.resource ?? null;
            if (res === 'coal') coalCount++;
            else if (res !== null) otherOre++;
          }
        }
        if (coalCount === 0) continue;

        // Pick best eject direction pointing toward anchor with clear dry eject tile
        let bestDir: CapytorioDirection | null = null;
        let bestEject: GridCoord | null = null;
        let bestDirScore = Infinity;
        for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
          const ej = computeMachineFrontEjectTile(gx, gz, 2, 2, d);
          const ejCoord: GridCoord = { gx: ej.targetGx, gz: ej.targetGz };
          if (!canPlaceDryRect(engine, ejCoord.gx, ejCoord.gz, 1, 1, reserved)) continue;
          const dist = manhattan(ejCoord, anchor);
          if (dist < bestDirScore) {
            bestDirScore = dist;
            bestDir = d;
            bestEject = ejCoord;
          }
        }
        if (bestDir === null || !bestEject) continue;

        const score =
          bestDirScore +
          otherOre * 45 -
          Math.min(coalCount, 4) * 2.5 +
          manhattan({ gx: gx + 1, gz: gz + 1 }, { gx: 0, gz: 0 }) * 0.2;
        scored.push({
          cand: {
            gx,
            gz,
            dir: bestDir,
            ejectTile: bestEject,
            coalTile: ct,
            coalTileCount: coalCount,
          },
          score,
        });
      }
    }
  }

  if (scored.length === 0) {
    return null;
  }

  scored.sort((a, b) => a.score - b.score);

  const selected: CoalDrillCandidate[] = [];
  const used = new Set<string>(reserved);

  for (const { cand } of scored) {
    if (selected.length >= 2) break;
    // Ensure non-overlapping with previously picked 2x2 drill + its eject tile
    let overlaps = false;
    for (let dx = 0; dx < 2 && !overlaps; dx++) {
      for (let dz = 0; dz < 2; dz++) {
        if (used.has(tileKey(cand.gx + dx, cand.gz + dz))) {
          overlaps = true;
          break;
        }
      }
    }
    if (overlaps || used.has(tileKey(cand.ejectTile.gx, cand.ejectTile.gz))) continue;

    // Prefer 2nd drill within 14 tiles of 1st drill so both share one short Coal belt
    if (selected.length === 1 && manhattan({ gx: cand.gx, gz: cand.gz }, { gx: selected[0].gx, gz: selected[0].gz }) > 16) {
      continue;
    }

    selected.push(cand);
    markRectReserved(used, cand.gx, cand.gz, 2, 2);
    used.add(tileKey(cand.ejectTile.gx, cand.ejectTile.gz));
  }

  if (selected.length === 0) return null;

  // Pick a walkable coal tile for hand-mining kick-start Coal
  const handMineTile =
    coalTiles.find((t) => !used.has(tileKey(t.gx, t.gz)) && engine.canFootprintFit(t.gx, t.gz, 1, 1)) ??
    selected[0].coalTile;

  return { drills: selected, handMineTile };
}

interface ShorelineCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  outTile: GridCoord;
}

/**
 * Finds valid dry shoreline tiles adjacent to water (suitable for an `Offshore pump`)
 * within `maxRadius` of the Landing Pad.
 */
export function findShorelinePumpCandidates(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  maxRadius: number = 96
): ShorelineCandidate[] {
  const results: ShorelineCandidate[] = [];

  for (let r = 3; r <= maxRadius; r++) {
    const checkTile = (gx: number, gz: number): void => {
      // Fast water pre-rejection before string key allocation or footprint checks
      if (isWaterFn(gx, gz)) return;
      if (isTileInsideLandingPad(gx, gz)) return;
      if (reserved.size > 0 && reserved.has(tileKey(gx, gz))) return;
      if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return;

      const autoDir = resolveOffshorePumpAutoDir(gx, gz, 0, isWaterFn);
      if (autoDir === null) return;
      const outGx = gx + CAPYTORIO_DIR_DX[autoDir];
      const outGz = gz + CAPYTORIO_DIR_DZ[autoDir];
      if (isWaterFn(outGx, outGz)) return;
      if (!engine.canFootprintFit(outGx, outGz, 1, 1, undefined, false, false)) return;

      results.push({
        gx,
        gz,
        dir: autoDir,
        outTile: { gx: outGx, gz: outGz },
      });
    };

    for (let dx = -r; dx <= r; dx++) {
      checkTile(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ - r);
      checkTile(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ + r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      checkTile(CAPYTORIO_LANDING_PAD_GX - r, CAPYTORIO_LANDING_PAD_GZ + dz);
      checkTile(CAPYTORIO_LANDING_PAD_GX + r, CAPYTORIO_LANDING_PAD_GZ + dz);
    }

    if (results.length >= 64 && r >= 52) break;
  }

  return results;
}

export interface PipeRouteWithUndergroundsResult {
  path: GridCoord[];
  tunnels: PlannedTunnelPair[];
}

interface PipeAStarNode {
  gx: number;
  gz: number;
  dir: number; // -1 for start, 0..3 for arrival dir
  g: number;
  f: number;
  parent: PipeAStarNode | null;
  tunnelFrom: GridCoord | null;
  tunnelDir: CapytorioDirection | null;
}

function pipeHeapPush(heap: PipeAStarNode[], node: PipeAStarNode): void {
  heap.push(node);
  let idx = heap.length - 1;
  while (idx > 0) {
    const p = (idx - 1) >> 1;
    if (heap[p].f <= heap[idx].f) break;
    const tmp = heap[p];
    heap[p] = heap[idx];
    heap[idx] = tmp;
    idx = p;
  }
}

function pipeHeapPop(heap: PipeAStarNode[]): PipeAStarNode {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let idx = 0;
    const len = heap.length;
    while (true) {
      const l = (idx << 1) + 1;
      const r = l + 1;
      let smallest = idx;
      if (l < len && heap[l].f < heap[smallest].f) smallest = l;
      if (r < len && heap[r].f < heap[smallest].f) smallest = r;
      if (smallest === idx) break;
      const tmp = heap[idx];
      heap[idx] = heap[smallest];
      heap[smallest] = tmp;
      idx = smallest;
    }
  }
  return top;
}

/**
 * Deterministic A* pipe router supporting surface `Pipe` segments AND `Pipe to ground` underground
 * jumps (span 2..10 tiles center-to-center) over belts, machines, water inlets, or reserved areas.
 * Automatically rejects tiles that would cause fluid mixing with non-water fluid entities.
 */
export function routePipeWithUndergrounds(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blockedTiles: ReadonlySet<string>,
  maxSteps: number = 9000
): PipeRouteWithUndergroundsResult | null {
  const minGx = Math.min(start.gx, goal.gx) - 24;
  const maxGx = Math.max(start.gx, goal.gx) + 24;
  const minGz = Math.min(start.gz, goal.gz) - 24;
  const maxGz = Math.max(start.gz, goal.gz) + 24;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  // Flat typed-array cache for surface pipe passability: 0 = uncomputed, 1 = ok, 2 = blocked
  const surfaceOk = new Int8Array(totalCells);

  const canPlaceSurfacePipe = (gx: number, gz: number): boolean => {
    const inBounds = gx >= minGx && gx <= maxGx && gz >= minGz && gz <= maxGz;
    const cellIdx = inBounds ? (gz - minGz) * spanX + (gx - minGx) : -1;
    if (cellIdx >= 0) {
      const cached = surfaceOk[cellIdx];
      if (cached !== 0) return cached === 1;
    }

    let ok = true;
    const isEndpoint =
      (gx === start.gx && gz === start.gz) || (gx === goal.gx && gz === goal.gz);
    if (isTileInsideLandingPad(gx, gz) || isWaterFn(gx, gz)) {
      ok = false;
    } else if (!isEndpoint && blockedTiles.has(tileKey(gx, gz))) {
      ok = false;
    } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
      ok = false;
    } else if (!engine.fluidNetwork.checkFluidMixingForPlacement('chest', 'pipe', gx, gz, 0).ok) {
      ok = false;
    }

    if (cellIdx >= 0) {
      surfaceOk[cellIdx] = ok ? 1 : 2;
    }
    return ok;
  };

  if (!canPlaceSurfacePipe(start.gx, start.gz) || !canPlaceSurfacePipe(goal.gx, goal.gz)) {
    return null;
  }

  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [start], tunnels: [] };
  }

  // Flat typed-array bestG indexed by cellIdx * 5 + (dir + 1)
  const bestG = new Float32Array(totalCells * 5);
  bestG.fill(Infinity);

  const startCellIdx = (start.gz - minGz) * spanX + (start.gx - minGx);
  bestG[startCellIdx * 5] = 0;

  const open: PipeAStarNode[] = [];
  pipeHeapPush(open, {
    gx: start.gx,
    gz: start.gz,
    dir: -1,
    g: 0,
    f: Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz),
    parent: null,
    tunnelFrom: null,
    tunnelDir: null,
  });

  let expanded = 0;
  let goalNode: PipeAStarNode | null = null;

  while (open.length > 0 && expanded < maxSteps) {
    const cur = pipeHeapPop(open);
    expanded++;

    if (cur.gx === goal.gx && cur.gz === goal.gz) {
      goalNode = cur;
      break;
    }

    const curStateIdx = ((cur.gz - minGz) * spanX + (cur.gx - minGx)) * 5 + (cur.dir + 1);
    if (cur.g > bestG[curStateIdx] + 1e-4) continue;

    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      if (cur.dir !== -1 && d === oppositeFluidDir(cur.dir as CapytorioDirection)) continue;
      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const turnPenalty = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;

      // 1. Standard adjacent surface pipe step
      if (canPlaceSurfacePipe(nx, nz)) {
        const ng = cur.g + 1 + turnPenalty;
        const nStateIdx = ((nz - minGz) * spanX + (nx - minGx)) * 5 + (d + 1);
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          pipeHeapPush(open, {
            gx: nx,
            gz: nz,
            dir: d,
            g: ng,
            f: ng + Math.abs(nx - goal.gx) + Math.abs(nz - goal.gz),
            parent: cur,
            tunnelFrom: null,
            tunnelDir: null,
          });
        }
        continue;
      }

      // 2. Underground Pipe-to-ground jump over obstacle(s) (span 2..10 tiles center-to-center)
      // Entry tile `cur` must NOT itself be an underground exit of a perpendicular tunnel or same tile
      if (cur.tunnelFrom !== null) continue;
      // Ensure entry can accept a `pipe_to_ground` oriented in `d`
      const entryMix = engine.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe_to_ground',
        cur.gx,
        cur.gz,
        d
      );
      if (!entryMix.ok) continue;

      for (let span = 2; span <= COAL_POWER_UNDERGROUND_PIPE_MAX_SPAN; span++) {
        const ex = cur.gx + dx * span;
        const ez = cur.gz + dz * span;
        if (ex < minGx || ex > maxGx || ez < minGz || ez > maxGz) break;
        if (!canPlaceSurfacePipe(ex, ez)) continue;

        const exitDir = oppositeFluidDir(d);
        const exitMix = engine.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe_to_ground',
          ex,
          ez,
          exitDir
        );
        if (!exitMix.ok) continue;

        // Don't jump through another existing pipe_to_ground of the same axis along the buried span
        let blockedByOtherUnderground = false;
        for (let s = 1; s < span; s++) {
          const mx = cur.gx + dx * s;
          const mz = cur.gz + dz * s;
          const existing = engine.getMachineAt(mx, mz);
          if (existing && getMachineVariant(existing) === 'pipe_to_ground') {
            blockedByOtherUnderground = true;
            break;
          }
        }
        if (blockedByOtherUnderground) break;

        // Slight cost preference for shorter tunnels while still strongly enabling obstacle jumps
        const ng = cur.g + span + 2.2 + turnPenalty;
        const nStateIdx = ((ez - minGz) * spanX + (ex - minGx)) * 5 + (d + 1);
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          pipeHeapPush(open, {
            gx: ex,
            gz: ez,
            dir: d,
            g: ng,
            f: ng + Math.abs(ex - goal.gx) + Math.abs(ez - goal.gz),
            parent: cur,
            tunnelFrom: { gx: cur.gx, gz: cur.gz },
            tunnelDir: d,
          });
        }
        break; // First clear exit tile past the obstacle
      }
    }
  }

  if (!goalNode) return null;

  const revPath: GridCoord[] = [];
  const revTunnels: PlannedTunnelPair[] = [];
  let cursor: PipeAStarNode | null = goalNode;
  while (cursor) {
    revPath.push({ gx: cursor.gx, gz: cursor.gz });
    if (cursor.tunnelFrom && cursor.tunnelDir !== null) {
      revTunnels.push({
        entry: cursor.tunnelFrom,
        exit: { gx: cursor.gx, gz: cursor.gz },
        dir: cursor.tunnelDir,
      });
    }
    cursor = cursor.parent;
  }

  revPath.reverse();
  revTunnels.reverse();
  return { path: revPath, tunnels: revTunnels };
}

/**
 * Finds a clear, dry tile for a `Small electric pole` that overlaps a target machine's footprint
 * (within `5x5` supply area) while avoiding `reserved` tiles and existing machines.
 */
export function findCoveringPoleTile(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>,
  preferNear?: GridCoord
): GridCoord | null {
  const boundsScratch: PoleSupplyBounds = {
    cx: 0,
    cz: 0,
    minGx: 0,
    maxGx: 0,
    minGz: 0,
    maxGz: 0,
  };
  let best: GridCoord | null = null;
  let bestScore = Infinity;
  const anchor = preferNear ?? { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ };

  for (let px = gx - 2; px <= gx + width + 1; px++) {
    for (let pz = gz - 2; pz <= gz + height + 1; pz++) {
      if (!canPlaceDryRect(engine, px, pz, 1, 1, reserved)) continue;
      computePoleSupplyBounds(px, pz, 1, 1, COAL_POWER_SMALL_POLE_SUPPLY, boundsScratch);
      if (
        !doesFootprintOverlapSupplyBounds(
          gx,
          gz,
          width,
          height,
          boundsScratch.minGx,
          boundsScratch.maxGx,
          boundsScratch.minGz,
          boundsScratch.maxGz
        )
      ) {
        continue;
      }
      const dist = manhattan({ gx: px, gz: pz }, anchor);
      if (dist < bestScore) {
        bestScore = dist;
        best = { gx: px, gz: pz };
      }
    }
  }
  return best;
}

export type PoleRelayTargetNode =
  | PlannedPowerNode
  | {
      cx: number;
      cz: number;
      maxWireDistance: number;
      isHub?: boolean;
      toolId?: TutorialElectricPoleId;
    };

function normalizeRelayTargetNodes(
  targetNodes: ReadonlyArray<PoleRelayTargetNode>
): PlannedPowerNode[] {
  const out: PlannedPowerNode[] = [];
  for (let i = 0; i < targetNodes.length; i++) {
    const t = targetNodes[i];
    if ('wireReach' in t) {
      out.push(t);
    } else {
      out.push({
        cx: t.cx,
        cz: t.cz,
        minGx: Math.floor(t.cx),
        maxGx: Math.ceil(t.cx),
        minGz: Math.floor(t.cz),
        maxGz: Math.ceil(t.cz),
        wireReach: t.maxWireDistance,
        isHub: Boolean(t.isHub),
        toolId: t.toolId,
      });
    }
  }
  return out;
}

/**
 * Multi-tier pole relay planner returning `[]` when `fromPole` is already within wire reach of
 * `targetNodes`, an ordered chain of `PlannedPolePlacement` from `fromPole` toward `targetNodes`,
 * or `null` if no valid path exists (allowing candidate-site rejection).
 */
export function planMultiTierPoleRelayOrNull(
  engine: CapytorioFactoryEngine,
  fromPole: GridCoord & { toolId?: TutorialElectricPoleId },
  targetNodes: ReadonlyArray<PoleRelayTargetNode>,
  reserved: ReadonlySet<string>,
  existingPlannedPoles: ReadonlyArray<GridCoord & { toolId?: TutorialElectricPoleId }> = [],
  budget?: TutorialPoleBudget
): PlannedPolePlacement[] | null {
  if (targetNodes.length === 0) return [];

  const fromToolId: TutorialElectricPoleId = fromPole.toolId ?? 'small_electric_pole';
  const fromCenter = getTutorialPoleCenter(fromPole.gx, fromPole.gz, fromToolId);
  const fromWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS[fromToolId].maxWireDistance;

  const occupiedKeys = new Set<string>(reserved);
  reservePoleFootprint(occupiedKeys, fromPole.gx, fromPole.gz, fromToolId);
  for (let i = 0; i < existingPlannedPoles.length; i++) {
    const p = existingPlannedPoles[i];
    reservePoleFootprint(occupiedKeys, p.gx, p.gz, p.toolId ?? 'small_electric_pole');
  }

  const poweredTargets = normalizeRelayTargetNodes(targetNodes);
  const poleBudget = budget ?? createTutorialPoleBudget(engine);

  const bridge = planMultiTierPoleBridge(
    engine,
    poweredTargets,
    fromCenter.cx,
    fromCenter.cz,
    fromWireReach,
    occupiedKeys,
    poleBudget,
    false
  );
  if (bridge === null) return null;
  // Reverse so the hero walks smoothly from the power station anchor pole toward the Main Grid
  bridge.reverse();
  return bridge;
}

/**
 * Plans a multi-tier relay chain (`small_electric_pole`, `medium_electric_pole`, `big_electric_pole`,
 * or fallback `substation`) bridging from `fromPole` to any target node in `targetNodes`.
 */
export function planPoleRelayChain(
  engine: CapytorioFactoryEngine,
  fromPole: GridCoord & { toolId?: TutorialElectricPoleId },
  targetNodes: ReadonlyArray<PoleRelayTargetNode>,
  reserved: ReadonlySet<string>,
  existingPlannedPoles: ReadonlyArray<GridCoord & { toolId?: TutorialElectricPoleId }> = [],
  budget?: TutorialPoleBudget
): PlannedPolePlacement[] {
  return (
    planMultiTierPoleRelayOrNull(
      engine,
      fromPole,
      targetNodes,
      reserved,
      existingPlannedPoles,
      budget
    ) ?? []
  );
}

function getMainGridNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
  engine.getElectricNetworkSnapshot(1);
  const out: PlannedPowerNode[] = [];
  for (const node of engine.electricNetwork.nodes) {
    if (node.networkId === 1) {
      out.push({
        cx: node.cx,
        cz: node.cz,
        minGx: node.minSupplyGx,
        maxGx: node.maxSupplyGx,
        minGz: node.minSupplyGz,
        maxGz: node.maxSupplyGz,
        wireReach: node.maxWireDistance,
        isHub: node.nodeId < 0,
        toolId: isCapytorioElectricPoleVariant(node.variantId)
          ? (node.variantId as TutorialElectricPoleId)
          : undefined,
      });
    }
  }
  if (out.length === 0) {
    out.push({
      cx: CAPYTORIO_LANDING_PAD_GX,
      cz: CAPYTORIO_LANDING_PAD_GZ,
      minGx: CAPYTORIO_LANDING_PAD_GX - 8,
      maxGx: CAPYTORIO_LANDING_PAD_GX + 8,
      minGz: CAPYTORIO_LANDING_PAD_GZ - 8,
      maxGz: CAPYTORIO_LANDING_PAD_GZ + 8,
      wireReach: 18,
      isHub: true,
    });
  }
  return out;
}

function formatPoleRelayLabel(poles: readonly PlannedPolePlacement[], fallbackPrefix: string): string {
  if (poles.length === 0) return fallbackPrefix;
  const firstTier = poles[0].toolId;
  const allSame = poles.every((p) => p.toolId === firstTier);
  const tierName = allSame ? formatTutorialPoleDisplayName(firstTier) : 'power pole';
  return `${fallbackPrefix} (${poles.length} ${tierName}${poles.length === 1 ? '' : 's'})`;
}

function doesInserterFeedMachine(ins: CapytorioMachine, target: CapytorioMachine): boolean {
  if (ins.type !== 'inserter') return false;
  const reach = getMachineVariant(ins) === 'long_handed_inserter' ? 2 : 1;
  const dropGx = ins.gx + CAPYTORIO_DIR_DX[ins.dir] * reach;
  const dropGz = ins.gz + CAPYTORIO_DIR_DZ[ins.dir] * reach;
  const fp = getCapytorioFootprint(target.type, target.variantItemId, target.dir);
  return (
    dropGx >= target.gx &&
    dropGx < target.gx + fp.width &&
    dropGz >= target.gz &&
    dropGz < target.gz + fp.height
  );
}

/**
 * Inspects whether the current map already has an existing Coal Power Station (`boiler` / `steam_engine`).
 * If found and healthy, returns an adoption/verification plan without duplicating anything.
 * If found and broken/incomplete, returns a targeted repair plan fixing only missing links.
 */
function tryPlanExistingStationAdoptionOrRepair(
  engine: CapytorioFactoryEngine
): CoalPowerTutorialPlanResult | null {
  const existingBoilers: CapytorioMachine[] = [];
  const existingEngines: CapytorioMachine[] = [];

  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (v === 'boiler') existingBoilers.push(m);
    else if (v === 'steam_engine') existingEngines.push(m);
  }

  if (existingBoilers.length === 0 && existingEngines.length === 0) {
    return null;
  }

  engine.ensureFluidNetworkSynced();
  engine.electricNetwork.markDirty();
  engine.getElectricNetworkSnapshot(1);

  const reserved = new Set<string>();
  const repairSummary: string[] = [];
  const repairWaterActions: CoalPowerTutorialAction[] = [];
  const repairMachineActions: CoalPowerTutorialAction[] = [];
  const repairFuelActions: CoalPowerTutorialAction[] = [];
  const repairLocalPoleActions: CoalPowerTutorialAction[] = [];
  const repairGridPoleActions: CoalPowerTutorialAction[] = [];

  // Track which segments have an offshore pump
  const segmentsWithPump = new Set<number>();
  for (const m of engine.machines.values()) {
    if (getMachineVariant(m) === 'offshore_pump') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) segmentsWithPump.add(seg.segmentId);
    }
  }

  const boilerTiles: GridCoord[] = existingBoilers.map((b) => ({ gx: b.gx, gz: b.gz }));
  const steamEngineTiles: GridCoord[] = existingEngines.map((e) => ({ gx: e.gx, gz: e.gz }));
  const coalDrillTiles: GridCoord[] = [];
  let adoptedWaterNetwork = false;
  let waterTapTile: GridCoord = existingBoilers[0]
    ? { gx: existingBoilers[0].gx, gz: existingBoilers[0].gz }
    : { gx: existingEngines[0].gx, gz: existingEngines[0].gz };
  let offshorePumpTile: GridCoord | null = null;
  let offshorePumpDir: CapytorioDirection | null = null;

  const stationCenter = boilerTiles[0] ?? steamEngineTiles[0];
  // Record existing electric Coal drills near the station (skip burner_mining_drill which needs no electricity)
  for (const m of engine.machines.values()) {
    const variant = getMachineVariant(m);
    if (
      m.type === 'drill' &&
      variant !== 'offshore_pump' &&
      variant !== 'pumpjack' &&
      variant !== 'burner_mining_drill'
    ) {
      if (stationCenter && manhattan({ gx: m.gx, gz: m.gz }, stationCenter) > 48) continue;
      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      let hasCoal = false;
      for (let dx = 0; dx < fp.width && !hasCoal; dx++) {
        for (let dz = 0; dz < fp.height; dz++) {
          if (sampleCapytorioBaseResource(m.gx + dx, m.gz + dz)?.resource === 'coal') {
            hasCoal = true;
            break;
          }
        }
      }
      if (hasCoal) coalDrillTiles.push({ gx: m.gx, gz: m.gz });
    }
  }

  // Case 0: Orphaned steam engines with ZERO boilers — attach a Boiler directly to the first engine
  if (existingBoilers.length === 0 && existingEngines.length > 0) {
    const se = existingEngines[0];
    const templates = getMachineFluidBoxTemplates(se.type, se.variantItemId, se.gx, se.gz, se.dir, se.recipeId);
    const ports = templates[0]?.ports ?? [];
    let placedBoiler: { gx: number; gz: number; dir: CapytorioDirection } | null = null;
    for (const p of ports) {
      const wantBoilerDir = oppositeFluidDir(p.outDir);
      const bFp = getCapytorioFootprint('boiler', 'boiler', wantBoilerDir);
      // Try aligning Boiler's steam port directly against `p`
      const probeTemplates = getMachineFluidBoxTemplates('boiler', 'boiler', 0, 0, wantBoilerDir);
      const bSteam = probeTemplates[1]?.ports[0];
      if (!bSteam) continue;
      const targetPortGx = p.gx + CAPYTORIO_DIR_DX[p.outDir];
      const targetPortGz = p.gz + CAPYTORIO_DIR_DZ[p.outDir];
      const bgx = targetPortGx - bSteam.gx;
      const bgz = targetPortGz - bSteam.gz;
      if (canPlaceDryRect(engine, bgx, bgz, bFp.width, bFp.height, reserved)) {
        placedBoiler = { gx: bgx, gz: bgz, dir: wantBoilerDir };
        markRectReserved(reserved, bgx, bgz, bFp.width, bFp.height);
        break;
      }
    }
    if (placedBoiler) {
      repairSummary.push('Attach missing Boiler to existing Steam engine');
      repairMachineActions.push({
        kind: 'place_machine',
        label: 'Attach Boiler to existing Steam engine',
        thought:
          'A Steam engine cannot produce electricity without 165°C Steam. Connecting a Boiler directly to its Steam input port completes the loop.',
        machineType: 'boiler',
        toolId: 'boiler',
        gx: placedBoiler.gx,
        gz: placedBoiler.gz,
        dir: placedBoiler.dir,
      });
      boilerTiles.push({ gx: placedBoiler.gx, gz: placedBoiler.gz });
    }
  }

  // Diagnosis 1: Water supply to existing Boilers
  const boilersNeedingWater: CapytorioMachine[] = [];
  for (const b of existingBoilers) {
    const seg = engine.fluidNetwork.getMachineBoxSegment(b.id, 0);
    const hasWater = Boolean(
      (seg && (segmentsWithPump.has(seg.segmentId) || (seg.fluidId === 'water' && seg.amount > 0.05))) ||
        (b.fluidBoxes?.[0]?.fluidId === 'water' && (b.fluidBoxes[0].amount ?? 0) > 0.05)
    );
    if (!hasWater) boilersNeedingWater.push(b);
  }

  if (boilersNeedingWater.length > 0 || (existingBoilers.length === 0 && boilerTiles.length > 0)) {
    // Collect open adjacent water port tiles on the boilers needing water
    const targetWaterPorts: GridCoord[] = [];
    if (boilersNeedingWater.length > 0) {
      for (const b of boilersNeedingWater) {
        for (const adj of getBoilerWaterAdjacentTiles(b)) {
          if (canPlaceDryRect(engine, adj.gx, adj.gz, 1, 1, reserved)) {
            targetWaterPorts.push(adj);
          }
        }
      }
    } else if (boilerTiles.length > 0 && repairMachineActions[0]?.kind === 'place_machine') {
      const bm = repairMachineActions[0];
      const probe = getMachineFluidBoxTemplates('boiler', 'boiler', bm.gx, bm.gz, bm.dir);
      for (const p of probe[0]?.ports ?? []) {
        const adj = { gx: p.gx + CAPYTORIO_DIR_DX[p.outDir], gz: p.gz + CAPYTORIO_DIR_DZ[p.outDir] };
        if (canPlaceDryRect(engine, adj.gx, adj.gz, 1, 1, reserved)) {
          targetWaterPorts.push(adj);
        }
      }
    }

    if (targetWaterPorts.length > 0) {
      // Try existing starter water network first, else nearest shoreline Offshore pump
      const existingTaps = findExistingStarterWaterTaps(engine);
      let connected = false;

      if (existingTaps.length > 0) {
        existingTaps.sort(
          (a, b) => manhattan(a.tapTile, targetWaterPorts[0]) - manhattan(b.tapTile, targetWaterPorts[0])
        );
        for (const tap of existingTaps.slice(0, 6)) {
          for (const portTile of targetWaterPorts) {
            const route = routePipeWithUndergrounds(engine, tap.tapTile, portTile, reserved);
            if (route) {
              adoptedWaterNetwork = true;
              waterTapTile = tap.tapTile;
              repairSummary.push('Connect existing Boiler to starter water pipeline');
              repairWaterActions.push({
                kind: 'drag_pipe_line',
                label: 'Connect existing water pipeline to Boiler',
                thought:
                  'One Offshore pump supplies up to 1,200 Water/sec (enough for 20 Boilers!), so tapping your existing water pipe feeds this Boiler without adding another pump.',
                path: route.path,
                tunnels: route.tunnels,
              });
              for (const pt of route.path) reserved.add(tileKey(pt.gx, pt.gz));
              connected = true;
              break;
            }
          }
          if (connected) break;
        }
      }

      if (!connected) {
        const shores = findShorelinePumpCandidates(engine, reserved);
        shores.sort(
          (a, b) => manhattan(a.outTile, targetWaterPorts[0]) - manhattan(b.outTile, targetWaterPorts[0])
        );
        for (const shore of shores.slice(0, 12)) {
          for (const portTile of targetWaterPorts) {
            const route = routePipeWithUndergrounds(engine, shore.outTile, portTile, reserved);
            if (route) {
              offshorePumpTile = { gx: shore.gx, gz: shore.gz };
              offshorePumpDir = shore.dir;
              waterTapTile = shore.outTile;
              repairSummary.push('Build Offshore pump & water pipeline for existing Boiler');
              repairWaterActions.push({
                kind: 'place_machine',
                label: 'Place Offshore pump on shoreline',
                thought:
                  'Offshore pumps pull Water from the lake for free with zero electricity—the essential first piece of any Steam power station.',
                machineType: 'drill',
                toolId: 'offshore_pump',
                gx: shore.gx,
                gz: shore.gz,
                dir: shore.dir,
              });
              reserved.add(tileKey(shore.gx, shore.gz));
              repairWaterActions.push({
                kind: 'drag_pipe_line',
                label: 'Route Water pipeline to existing Boiler',
                thought:
                  'Piping shoreline Water into the Boiler side port gives it cold Water to boil into 165°C Steam.',
                path: route.path,
                tunnels: route.tunnels,
              });
              for (const pt of route.path) reserved.add(tileKey(pt.gx, pt.gz));
              connected = true;
              break;
            }
          }
          if (connected) break;
        }
      }

      if (!connected) {
        return {
          ok: false,
          reason:
            'Coal Power Tutorial could not repair existing Boiler: no reachable shoreline water found on this map.',
        };
      }
    }
  } else {
    adoptedWaterNetwork = true;
  }

  // Diagnosis 2: Steam engines attached to existing Boilers
  for (const b of existingBoilers) {
    const steamSeg = engine.fluidNetwork.getMachineBoxSegment(b.id, 1);
    const hasEngine = Boolean(
      steamSeg &&
        existingEngines.some(
          (se) => engine.fluidNetwork.getMachineBoxSegment(se.id, 0)?.segmentId === steamSeg.segmentId
        )
    );
    if (!hasEngine) {
      const sPort = getBoilerSteamOutputPort(b);
      if (sPort) {
        const seDir = b.dir;
        const seFp = getCapytorioFootprint('generator', 'steam_engine', seDir);
        const seProbe = getMachineFluidBoxTemplates('generator', 'steam_engine', 0, 0, seDir);
        const wantPortDir = oppositeFluidDir(sPort.outDir);
        const matchPort = seProbe[0]?.ports.find((p) => p.outDir === wantPortDir);
        if (matchPort) {
          const targetGx = sPort.gx + CAPYTORIO_DIR_DX[sPort.outDir];
          const targetGz = sPort.gz + CAPYTORIO_DIR_DZ[sPort.outDir];
          const seGx = targetGx - matchPort.gx;
          const seGz = targetGz - matchPort.gz;
          if (canPlaceDryRect(engine, seGx, seGz, seFp.width, seFp.height, reserved)) {
            repairSummary.push('Attach Steam engine to existing Boiler');
            repairMachineActions.push({
              kind: 'place_machine',
              label: 'Attach Steam engine to existing Boiler',
              thought:
                'Direct-coupling a Steam engine to the Boiler’s Steam outlet turns 165°C Steam straight into 900 kW of clean electricity without extra pipes.',
              machineType: 'generator',
              toolId: 'steam_engine',
              gx: seGx,
              gz: seGz,
              dir: seDir,
            });
            markRectReserved(reserved, seGx, seGz, seFp.width, seFp.height);
            steamEngineTiles.push({ gx: seGx, gz: seGz });
          }
        }
      }
    }
  }

  // Diagnosis 3: Automated Coal Feed & Cold-Start Fueling
  const boilersMissingInserter: CapytorioMachine[] = [];
  for (const b of existingBoilers) {
    let hasInserter = false;
    for (const m of engine.machines.values()) {
      if (doesInserterFeedMachine(m, b)) {
        hasInserter = true;
        break;
      }
    }
    if (!hasInserter) boilersMissingInserter.push(b);
  }

  let kickStartCoalHandMineTile: GridCoord | null = null;

  if (boilersMissingInserter.length > 0) {
    const anchorBoiler = boilersMissingInserter[0];
    const coalFound = findCoalDrillPlacements(engine, reserved, {
      gx: anchorBoiler.gx,
      gz: anchorBoiler.gz,
    });
    if (!coalFound) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not repair Coal supply: no reachable Coal patch found on this map.',
      };
    }
    kickStartCoalHandMineTile = coalFound.handMineTile;

    // Place Burner inserter + belt feed for each unfed boiler
    const beltDropTargets: GridCoord[] = [];
    for (const b of boilersMissingInserter) {
      const bFp = getCapytorioFootprint(b.type, b.variantItemId, b.dir);
      // Prefer placing Burner inserter on the rear/fuel side opposite boiler Steam output
      const fuelSideDir = oppositeFluidDir(b.dir);
      const tryDirs: CapytorioDirection[] = [
        fuelSideDir,
        ((b.dir + 1) & 3) as CapytorioDirection,
        ((b.dir + 3) & 3) as CapytorioDirection,
      ];
      let placedIns: { gx: number; gz: number; dir: CapytorioDirection; pickup: GridCoord } | null = null;
      for (const side of tryDirs) {
        const insDir = oppositeFluidDir(side);
        const candidates: GridCoord[] = [];
        if (side === 2) {
          for (let dx = 0; dx < bFp.width; dx++) candidates.push({ gx: b.gx + dx, gz: b.gz + bFp.height });
        } else if (side === 0) {
          for (let dx = 0; dx < bFp.width; dx++) candidates.push({ gx: b.gx + dx, gz: b.gz - 1 });
        } else if (side === 1) {
          for (let dz = 0; dz < bFp.height; dz++) candidates.push({ gx: b.gx + bFp.width, gz: b.gz + dz });
        } else {
          for (let dz = 0; dz < bFp.height; dz++) candidates.push({ gx: b.gx - 1, gz: b.gz + dz });
        }
        for (const c of candidates) {
          const pickup = {
            gx: c.gx - CAPYTORIO_DIR_DX[insDir],
            gz: c.gz - CAPYTORIO_DIR_DZ[insDir],
          };
          if (
            canPlaceDryRect(engine, c.gx, c.gz, 1, 1, reserved) &&
            canPlaceDryRect(engine, pickup.gx, pickup.gz, 1, 1, reserved)
          ) {
            placedIns = { gx: c.gx, gz: c.gz, dir: insDir, pickup };
            break;
          }
        }
        if (placedIns) break;
      }

      if (placedIns) {
        repairFuelActions.push({
          kind: 'place_machine',
          label: 'Place Burner inserter to feed Boiler',
          thought:
            'Burner inserters run on Coal instead of electricity. Even during a complete factory blackout, they keep feeding the Boiler so power recovers automatically!',
          machineType: 'inserter',
          toolId: 'burner_inserter',
          gx: placedIns.gx,
          gz: placedIns.gz,
          dir: placedIns.dir,
        });
        reserved.add(tileKey(placedIns.gx, placedIns.gz));
        beltDropTargets.push(placedIns.pickup);
      }
    }

    if (beltDropTargets.length > 0) {
      const drill = coalFound.drills[0];
      coalDrillTiles.push({ gx: drill.gx, gz: drill.gz });
      markRectReserved(reserved, drill.gx, drill.gz, 2, 2);
      repairSummary.push('Automate Burner mining drill, Coal belt & Burner inserter for existing Boiler');
      repairFuelActions.unshift({
        kind: 'place_machine',
        label: 'Place Burner mining drill on Coal patch',
        thought:
          'A Burner mining drill fuels itself with Coal, making the Coal supply 100% blackout-proof—it will never stop mining during a power brownout.',
        machineType: 'drill',
        toolId: 'burner_mining_drill',
        gx: drill.gx,
        gz: drill.gz,
        dir: drill.dir,
      });

      const beltRoute = routeBeltWithTunnels(engine, drill.ejectTile, beltDropTargets[0], reserved);
      if (beltRoute && beltRoute.path.length > 0) {
        repairFuelActions.push({
          kind: 'drag_belt_line',
          label: 'Drag Coal belt to Boiler Burner inserter',
          thought:
            'Transport belts use zero electricity, so carrying Coal on a belt from the Burner drill straight to the Boiler keeps fuel flowing no matter what.',
          path: beltRoute.path,
          tunnels: beltRoute.tunnels,
        });
        for (const pt of beltRoute.path) reserved.add(tileKey(pt.gx, pt.gz));
      }
      // Extend belt to any additional unfed boilers
      for (let i = 1; i < beltDropTargets.length; i++) {
        const extRoute = routeBeltWithTunnels(engine, beltDropTargets[i - 1], beltDropTargets[i], reserved);
        if (extRoute && extRoute.path.length > 0) {
          repairFuelActions.push({
            kind: 'drag_belt_line',
            label: 'Extend Coal belt to next Boiler',
            thought:
              'Extending the same Coal belt lets one continuous line fuel every Boiler in the station.',
            path: extRoute.path,
            tunnels: extRoute.tunnels,
          });
          for (const pt of extRoute.path) reserved.add(tileKey(pt.gx, pt.gz));
        }
      }
    }
  }

  // Diagnosis 4: Cold-start if all boilers have 0 fuel, 0 fuelTimer, and no active 165°C Steam
  const anyBoilerFueled = existingBoilers.some((b) => {
    if (b.fuelTimer > 0.25) return true;
    const buf = b.inputBuffer;
    if (
      (buf.coal ?? 0) > 0 ||
      (buf.wood ?? 0) > 0 ||
      (buf.solid_fuel ?? 0) > 0 ||
      (buf.rocket_fuel ?? 0) > 0 ||
      (buf.nuclear_fuel ?? 0) > 0
    ) {
      return true;
    }
    const steamSeg = engine.fluidNetwork.getMachineBoxSegment(b.id, 1);
    return Boolean(steamSeg && steamSeg.fluidId === 'steam' && steamSeg.amount > 0.1 && steamSeg.temperature >= 160);
  });
  if (!anyBoilerFueled && boilerTiles.length > 0) {
    if (!kickStartCoalHandMineTile) {
      const coalFound = findCoalDrillPlacements(engine, reserved, boilerTiles[0]);
      kickStartCoalHandMineTile = coalFound?.handMineTile ?? null;
    }
    repairSummary.push('Kick-start stalled Boiler with starter Coal');
    if (kickStartCoalHandMineTile) {
      repairFuelActions.push({
        kind: 'hand_mine',
        label: 'Hand-mine starter Coal to kick-start Boiler',
        thought:
          'A tiny scoop of hand-mined Coal lets us wake up the Boiler immediately while the automated Coal line fills up.',
        resource: 'coal',
        tile: kickStartCoalHandMineTile,
        amount: 6,
      });
    }
    repairFuelActions.push({
      kind: 'fuel_generator',
      label: 'Kick-start Boiler with Coal',
      thought:
        'Dropping Coal straight into the Boiler starts boiling Water into 165°C Steam right away.',
      gx: boilerTiles[0].gx,
      gz: boilerTiles[0].gz,
      amount: 5,
    });
  }

  // Diagnosis 5: Electric poles covering Steam engines and linking ONLY if the station is disconnected.
  // Never try to reconnect an existing Coal Power Plant that is already connected to Main Grid (network 1)
  // or to an active consumer electric network!
  const isNetworkAlreadyServingGrid = (netId: number): boolean => {
    if (netId <= 0) return false;
    if (netId === 1) return true;
    const rt = engine.electricNetwork.getNetworkById(netId);
    if (!rt) return false;
    return (
      rt.hasLandingPad ||
      rt.totalDemandMw > 0.001 ||
      rt.connectedMachineCount > rt.generatorMachines.length
    );
  };

  const findNearestPoleOnNetwork = (
    netId: number,
    nearGx: number,
    nearGz: number
  ): PlannedPolePlacement | null => {
    let best: PlannedPolePlacement | null = null;
    let bestDist = Infinity;
    for (const node of engine.electricNetwork.nodes) {
      if (node.networkId !== netId) continue;
      const d = euclid(node.cx, node.cz, nearGx, nearGz);
      if (d < bestDist) {
        bestDist = d;
        const toolId: TutorialElectricPoleId = isCapytorioElectricPoleVariant(node.variantId)
          ? (node.variantId as TutorialElectricPoleId)
          : 'small_electric_pole';
        best = { gx: node.gx, gz: node.gz, toolId };
      }
    }
    return best;
  };

  const alreadyConnectedToGrid = existingEngines.some((se) =>
    isNetworkAlreadyServingGrid(se.powerNetworkId ?? 0)
  );

  const repairPoleBudget = createTutorialPoleBudget(engine);
  const plannedPoles: PlannedPolePlacement[] = [];
  const stationAnchorPoles: PlannedPolePlacement[] = [];

  for (const se of existingEngines) {
    if ((se.powerNetworkId ?? 0) > 0) {
      const nearest = findNearestPoleOnNetwork(se.powerNetworkId!, se.gx, se.gz);
      if (nearest) stationAnchorPoles.push(nearest);
    }
  }

  for (const se of existingEngines) {
    if ((se.powerNetworkId ?? 0) === 0) {
      const fp = getCapytorioFootprint(se.type, se.variantItemId, se.dir);
      const pole = findCoveringPoleTile(
        engine,
        se.gx,
        se.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        stationAnchorPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  // Cover any newly placed steam engines in repair mode
  for (const act of repairMachineActions) {
    if (act.kind === 'place_machine' && act.toolId === 'steam_engine') {
      const fp = getCapytorioFootprint('generator', 'steam_engine', act.dir);
      const pole = findCoveringPoleTile(
        engine,
        act.gx,
        act.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        stationAnchorPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  // Only cover existing unpowered electric Coal drills (Burner mining drills need zero electricity!)
  const drillPoles: PlannedPolePlacement[] = [];
  for (const dt of coalDrillTiles) {
    const dm = engine.getMachineAt(dt.gx, dt.gz);
    if (dm && getMachineVariant(dm) !== 'burner_mining_drill' && (dm.powerNetworkId ?? 0) === 0) {
      const fp = getCapytorioFootprint(dm.type, dm.variantItemId, dm.dir);
      const pole = findCoveringPoleTile(
        engine,
        dm.gx,
        dm.gz,
        fp.width,
        fp.height,
        reserved,
        stationAnchorPoles[0] ?? boilerTiles[0]
      );
      if (pole) {
        const placed: PlannedPolePlacement = { gx: pole.gx, gz: pole.gz, toolId: 'small_electric_pole' };
        plannedPoles.push(placed);
        drillPoles.push(placed);
        reserved.add(tileKey(pole.gx, pole.gz));
      }
    }
  }

  if (stationAnchorPoles.length > 0 && drillPoles.length > 0) {
    const bridge = planMultiTierPoleRelayOrNull(
      engine,
      stationAnchorPoles[0],
      drillPoles.map((p) => ({
        cx: p.gx,
        cz: p.gz,
        maxWireDistance: CAPYTORIO_ELECTRIC_POLE_SPECS[p.toolId].maxWireDistance,
        toolId: p.toolId,
      })),
      reserved,
      plannedPoles,
      repairPoleBudget
    );
    if (bridge === null) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not connect the existing electric Coal drill to the Coal Power Station: no reachable electric pole path found.',
      };
    }
    for (const bp of bridge) {
      plannedPoles.push(bp);
      reservePoleFootprint(reserved, bp.gx, bp.gz, bp.toolId);
      if (Number.isFinite(repairPoleBudget[bp.toolId])) {
        repairPoleBudget[bp.toolId] = Math.max(0, repairPoleBudget[bp.toolId] - 1);
      }
    }
  }

  if (plannedPoles.length > 0) {
    repairSummary.push('Wire uncovered Steam engines with electric poles');
    repairLocalPoleActions.push({
      kind: 'place_pole_relay',
      label: formatPoleRelayLabel(plannedPoles, 'Wire uncovered Steam engines'),
      thought:
        'A Steam engine must sit inside an electric pole’s blue supply square to export its generated electricity onto the copper wire grid.',
      poles: plannedPoles,
    });
  }

  // Only plan a main-grid pole relay if the existing Coal Power Station is NOT already connected!
  if (!alreadyConnectedToGrid) {
    if (stationAnchorPoles.length === 0) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not link the existing Coal Power Station to the Main Grid: no clear tile for a station power pole.',
      };
    }
    const mainNodes = getMainGridNodes(engine);
    // Start from the station anchor pole closest to the main grid
    let bestAnchor = stationAnchorPoles[0];
    let bestDist = Infinity;
    for (const ap of stationAnchorPoles) {
      for (const mn of mainNodes) {
        const d = euclid(ap.gx, ap.gz, mn.cx, mn.cz);
        if (d < bestDist) {
          bestDist = d;
          bestAnchor = ap;
        }
      }
    }
    const relay = planMultiTierPoleRelayOrNull(
      engine,
      bestAnchor,
      mainNodes,
      reserved,
      plannedPoles,
      repairPoleBudget
    );
    if (relay === null) {
      return {
        ok: false,
        reason:
          'Coal Power Tutorial could not link the existing Coal Power Station to the Main Grid: no reachable electric pole path found.',
      };
    }
    if (relay.length > 0) {
      repairSummary.push('Link Coal Power Station to Main Factory / UFO Grid');
      repairGridPoleActions.push({
        kind: 'place_pole_relay',
        label: formatPoleRelayLabel(relay, 'Run pole relay to Main Grid'),
        thought:
          'Chaining electric poles bridges the power plant to your main UFO factory grid so every machine can share the Steam power.',
        poles: relay,
      });
    }
  }

  const standTile = boilerTiles[0] ?? steamEngineTiles[0] ?? { gx: 0, gz: 4 };

  // If ZERO repairs were needed, the existing Coal Power Station is already healthy & connected!
  if (repairSummary.length === 0) {
    return {
      ok: true,
      plan: {
        mode: 'already_healthy',
        adoptedWaterNetwork: true,
        adoptedExistingStation: true,
        repairSummary: [],
        waterTapTile,
        offshorePumpTile: null,
        offshorePumpDir: null,
        boilerTiles,
        steamEngineTiles,
        coalDrillTiles,
        standTile,
        phases: [
          {
            id: 'verify_existing',
            title: 'Existing Coal Power Station Online',
            summary:
              'Goal: Your existing Coal Power Station already has Water, Steam, Coal, and Grid poles connected—we will inspect it and confirm output without duplicating anything.',
            actions: [
              {
                kind: 'survey_note',
                label: 'Inspecting existing Coal Power Station...',
                thought:
                  'Great news—you already built a working Coal Power Station here! Let us inspect its water, steam temperature, and power wires.',
                targetTile: standTile,
              },
              {
                kind: 'verify_coal_power_grid',
                label: 'Verifying existing Coal Power Station output',
                thought:
                  'Checking that 165°C Steam is flowing cleanly and electricity is synced with your active factory grid.',
                standTile,
                boilerTiles,
                steamEngineTiles,
                coalDrillTiles,
                requireMainGridLink: false,
              },
            ],
          },
        ],
      },
    };
  }

  // Assemble targeted repair phases
  const phases: CoalPowerTutorialPhase[] = [
    {
      id: 'diagnose_existing',
      title: 'Inspect Existing Coal Power Station',
      summary: `Goal: Preserve your existing Coal Power Station and fix only what is missing (${repairSummary.join('; ')}).`,
      actions: [
        {
          kind: 'survey_note',
          label: `Inspecting existing station (${repairSummary[0]})`,
          thought:
            'Instead of building a duplicate plant, we diagnose why the existing station is stalled and repair only the missing links.',
          targetTile: standTile,
        },
        {
          kind: 'collect_ufo',
          label: 'Collect supplies from UFO Landing Pad & chests if needed',
          thought:
            'Grabbing spare pipes, poles, and plates from the UFO Landing Pad and nearby chests saves us extra hand-crafting.',
        },
      ],
    },
  ];

  if (repairWaterActions.length > 0) {
    phases.push({
      id: 'repair_water',
      title: 'Repair Water Supply',
      summary: adoptedWaterNetwork
        ? 'Goal: Tap your existing starter water network into the Boiler so cold Water flows steadily without adding a second pump.'
        : 'Goal: Place a zero-electricity shoreline Offshore pump and pipe Water straight to the Boiler.',
      actions: repairWaterActions,
    });
  }
  if (repairMachineActions.length > 0) {
    phases.push({
      id: 'repair_generators',
      title: 'Repair Boilers & Steam Engines',
      summary:
        'Goal: Direct-couple any missing Boiler or Steam engine so heated 165°C Steam converts immediately into electricity.',
      actions: repairMachineActions,
    });
  }
  if (repairFuelActions.length > 0 || repairLocalPoleActions.length > 0) {
    phases.push({
      id: 'repair_fuel_and_cold_start',
      title: 'Repair Coal Feed & Cold-Start',
      summary:
        'Goal: Wire blackout-proof Burner drills and Burner inserters so Coal feeds itself even at 0% power, then kick-start 165°C Steam.',
      actions: [
        ...repairLocalPoleActions,
        ...repairFuelActions,
        {
          kind: 'verify_cold_start',
          label: 'Verify 165°C Steam & active Coal feed',
          thought:
            'Watching the Boiler warm Water to 165°C Steam and checking that Coal is feeding smoothly before we connect the main factory load.',
          standTile,
          boilerTiles,
          steamEngineTiles,
          coalDrillTiles,
        },
      ],
    });
  }
  phases.push({
    id: 'repair_grid_link',
    title:
      repairGridPoleActions.length > 0
        ? 'Link Main Grid & Verify Power'
        : 'Verify Repaired Coal Power Station',
    summary:
      repairGridPoleActions.length > 0
        ? 'Goal: Bridge the repaired Coal Power Station into the main factory electric grid with Small electric poles.'
        : 'Goal: Confirm the repaired station is producing steady 165°C Steam and powering your existing grid.',
    actions: [
      ...repairGridPoleActions,
      {
        kind: 'verify_coal_power_grid',
        label:
          repairGridPoleActions.length > 0
            ? 'Verify repaired Coal Power Station is online & linked'
            : 'Verify repaired Coal Power Station output',
        thought:
          'Confirming steady Steam generation and electric grid sync so your whole factory runs smoothly.',
        standTile,
        boilerTiles,
        steamEngineTiles,
        coalDrillTiles,
        requireMainGridLink: !alreadyConnectedToGrid,
      },
    ],
  });

  return {
    ok: true,
    plan: {
      mode: 'repair_existing',
      adoptedWaterNetwork,
      adoptedExistingStation: true,
      repairSummary,
      waterTapTile,
      offshorePumpTile,
      offshorePumpDir,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      standTile,
      phases,
    },
  };
}

interface PowerBlockLayout {
  originGx: number;
  originGz: number;
  dir: CapytorioDirection;
  boilers: [RotatedSubRect, RotatedSubRect];
  steamEngines: [RotatedSubRect, RotatedSubRect, RotatedSubRect, RotatedSubRect];
  burnerInserters: [RotatedSubRect, RotatedSubRect];
  coalBeltTiles: GridCoord[];
  coalBeltEntry: GridCoord;
  waterIntakeWest: GridCoord;
  waterIntakeEast: GridCoord;
  poleWest: GridCoord;
  poleEast: GridCoord;
  oreOverlap: number;
}

function isDryRectFast(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  reserved: ReadonlySet<string>
): boolean {
  // Fast 5-point corner + center water/pad pre-rejection before full 84-tile scan
  const maxX = gx + width - 1;
  const maxZ = gz + height - 1;
  const midX = gx + (width >> 1);
  const midZ = gz + (height >> 1);
  if (
    isWaterFn(gx, gz) ||
    isWaterFn(maxX, gz) ||
    isWaterFn(gx, maxZ) ||
    isWaterFn(maxX, maxZ) ||
    isWaterFn(midX, midZ) ||
    isTileInsideLandingPad(midX, midZ)
  ) {
    return false;
  }
  return canPlaceDryRect(engine, gx, gz, width, height, reserved);
}

function buildPowerBlockLayout(
  originGx: number,
  originGz: number,
  blockDir: CapytorioDirection,
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  skipDryRectCheck: boolean = false,
  getOreOverlap?: () => number
): PowerBlockLayout | null {
  const blockW = blockDir === 0 || blockDir === 2 ? BLOCK_W : BLOCK_H;
  const blockH = blockDir === 0 || blockDir === 2 ? BLOCK_H : BLOCK_W;

  // Check full 6x14 rotated bounding box BEFORE allocating sub-rects
  if (!skipDryRectCheck && !isDryRectFast(engine, originGx, originGz, blockW, blockH, reserved)) {
    return null;
  }

  // Check flank poles at local (-1, 3..5) and (6, 3..5) covering all 4 steam engines & linking at 7.0 <= 7.5 reach
  let poleWest: GridCoord | null = null;
  let poleEast: GridCoord | null = null;
  for (const lz of [4, 3, 5]) {
    const pw = transformBlockTile(originGx, originGz, blockDir, -1, lz);
    if (!canPlaceDryRect(engine, pw.gx, pw.gz, 1, 1, reserved)) continue;
    const pe = transformBlockTile(originGx, originGz, blockDir, 6, lz);
    if (canPlaceDryRect(engine, pe.gx, pe.gz, 1, 1, reserved)) {
      poleWest = pw;
      poleEast = pe;
      break;
    }
  }
  if (!poleWest || !poleEast) return null;

  // Water intake approach tiles outside Boiler #1 West (-1, 11) and Boiler #2 East (6, 11)
  const waterIntakeWest = transformBlockTile(originGx, originGz, blockDir, -1, 11);
  const waterIntakeEast = transformBlockTile(originGx, originGz, blockDir, 6, 11);
  const westOk = canPlaceDryRect(engine, waterIntakeWest.gx, waterIntakeWest.gz, 1, 1, reserved);
  const eastOk = canPlaceDryRect(engine, waterIntakeEast.gx, waterIntakeEast.gz, 1, 1, reserved);
  if (!westOk && !eastOk) return null;

  // Defer sub-rect allocations & 84-tile ore count until dry-rect, pole, and water checks all pass
  const b1 = transformBlockSubRect(originGx, originGz, blockDir, 0, 10, 3, 2, 0);
  const b2 = transformBlockSubRect(originGx, originGz, blockDir, 3, 10, 3, 2, 0);
  const se1 = transformBlockSubRect(originGx, originGz, blockDir, 0, 5, 3, 5, 0);
  const se2 = transformBlockSubRect(originGx, originGz, blockDir, 0, 0, 3, 5, 0);
  const se3 = transformBlockSubRect(originGx, originGz, blockDir, 3, 5, 3, 5, 0);
  const se4 = transformBlockSubRect(originGx, originGz, blockDir, 3, 0, 3, 5, 0);
  const ins1 = transformBlockSubRect(originGx, originGz, blockDir, 1, 12, 1, 1, 0);
  const ins2 = transformBlockSubRect(originGx, originGz, blockDir, 4, 12, 1, 1, 0);

  // Coal belt row runs along local (0..5, 13)
  const coalBeltTiles: GridCoord[] = [];
  for (let lx = 0; lx < 6; lx++) {
    coalBeltTiles.push(transformBlockTile(originGx, originGz, blockDir, lx, 13));
  }

  const oreOverlap = getOreOverlap
    ? getOreOverlap()
    : countOreTilesInRect(originGx, originGz, blockW, blockH);

  return {
    originGx,
    originGz,
    dir: blockDir,
    boilers: [b1, b2],
    steamEngines: [se1, se2, se3, se4],
    burnerInserters: [ins1, ins2],
    coalBeltTiles,
    coalBeltEntry: coalBeltTiles[0],
    waterIntakeWest,
    waterIntakeEast,
    poleWest,
    poleEast,
    oreOverlap,
  };
}

/**
 * Pure deterministic planner for the Stage 3 Coal Power Plant (Autopilot) Tutorial.
 *
 * Order of precedence:
 * 1. Check for an existing Coal Power Station (`boiler` / `steam_engine`): adopt if healthy, or
 *    repair broken water/steam/coal/pole links without duplicating the station.
 * 2. Otherwise survey Coal + Water (adopting any existing starter-lake water network before placing
 *    a new `Offshore pump`), site a compact 4-orientation 6x14 `1:2:4` (3.6 MW) plant inland,
 *    route smart `Pipe` + `Pipe to ground` water & Coal belts, cold-start locally, and relay poles
 *    to the main factory / UFO grid.
 * 3. If Water or Coal is missing/unreachable on a custom World Gen map, returns `{ ok: false, reason }`.
 */
export function planCoalPowerTutorialForEngine(
  engine: CapytorioFactoryEngine
): CoalPowerTutorialPlanResult {
  // 1. Check for existing Coal Power Station first — never duplicate!
  const existingPlan = tryPlanExistingStationAdoptionOrRepair(engine);
  if (existingPlan !== null) {
    return existingPlan;
  }

  // 2. Survey Coal + Water (scan starter Coal tiles ONCE and reuse across all candidate sites)
  const baseReserved = new Set<string>();
  const cachedCoalTiles = scanStarterCoalTiles(150);
  const coalInfo = findCoalDrillPlacements(engine, baseReserved, undefined, 150, cachedCoalTiles);
  if (!coalInfo) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: no reachable Coal patch found in the starter area.',
    };
  }

  const existingWaterTaps = findExistingStarterWaterTaps(engine);
  const shorelineCandidates =
    existingWaterTaps.length > 0 ? [] : findShorelinePumpCandidates(engine, baseReserved);

  // Also fetch shoreline fallback if existing water taps are too boxed-in to route from
  const allWaterSources: Array<{
    adopted: boolean;
    tapTile: GridCoord;
    pumpTile: GridCoord | null;
    pumpDir: CapytorioDirection | null;
  }> = [];

  for (const tap of existingWaterTaps) {
    allWaterSources.push({
      adopted: true,
      tapTile: tap.tapTile,
      pumpTile: null,
      pumpDir: null,
    });
  }
  if (allWaterSources.length === 0) {
    for (const s of shorelineCandidates) {
      allWaterSources.push({
        adopted: false,
        tapTile: s.outTile,
        pumpTile: { gx: s.gx, gz: s.gz },
        pumpDir: s.dir,
      });
    }
  }

  if (allWaterSources.length === 0) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: no reachable shoreline water or water pipeline found in the starter area.',
    };
  }

  // Score water sources by proximity to BOTH Coal patch and Landing Pad
  const coalCenter: GridCoord = {
    gx: coalInfo.drills[0].gx + 1,
    gz: coalInfo.drills[0].gz + 1,
  };
  allWaterSources.sort((a, b) => {
    const scoreA =
      (a.adopted ? -18 : 0) +
      manhattan(a.tapTile, coalCenter) * 1.15 +
      manhattan(a.tapTile, { gx: 0, gz: 0 }) * 0.65;
    const scoreB =
      (b.adopted ? -18 : 0) +
      manhattan(b.tapTile, coalCenter) * 1.15 +
      manhattan(b.tapTile, { gx: 0, gz: 0 }) * 0.65;
    return scoreA - scoreB;
  });

  // 3. Search for the cleanest 6x14 rotatable power block near the top water sources
  interface ChosenSite {
    waterSource: (typeof allWaterSources)[number];
    layout: PowerBlockLayout;
    waterTargetPort: GridCoord;
    pipeRoute: PipeRouteWithUndergroundsResult;
    coalDrills: CoalDrillCandidate[];
    coalHandMineTile: GridCoord;
    coalBeltActions: PlannedBeltDrag[];
    coalBeltEntryRightToLeft: boolean;
    localPoles: PlannedPolePlacement[];
    mainGridRelayPoles: PlannedPolePlacement[];
    score: number;
  }

  const mainNodes = getMainGridNodes(engine);
  const basePoleBudget = createTutorialPoleBudget(engine);

  // Cache dry-rect & ore-overlap checks across all water-source iterations (adjacent shoreline
  // candidates overlap >90% of the same candidate block origins!)
  const dryCache6x14 = new Map<number, boolean>();
  const dryCache14x6 = new Map<number, boolean>();
  const oreCache6x14 = new Map<number, number>();
  const oreCache14x6 = new Map<number, number>();

  const checkCachedDry = (
    cache: Map<number, boolean>,
    ox: number,
    oz: number,
    w: number,
    h: number,
    pumpTile: GridCoord | null
  ): boolean => {
    if (
      pumpTile &&
      pumpTile.gx >= ox &&
      pumpTile.gx < ox + w &&
      pumpTile.gz >= oz &&
      pumpTile.gz < oz + h
    ) {
      return false;
    }
    const key = (ox + 32768) * 65536 + (oz + 32768);
    let ok = cache.get(key);
    if (ok === undefined) {
      ok = isDryRectFast(engine, ox, oz, w, h, baseReserved);
      cache.set(key, ok);
    }
    return ok;
  };

  const getCachedOre = (
    cache: Map<number, number>,
    ox: number,
    oz: number,
    w: number,
    h: number
  ): number => {
    const key = (ox + 32768) * 65536 + (oz + 32768);
    let val = cache.get(key);
    if (val === undefined) {
      val = countOreTilesInRect(ox, oz, w, h);
      cache.set(key, val);
    }
    return val;
  };

  let bestSite: ChosenSite | null = null;
  const maxWaterToTry = Math.min(allWaterSources.length, 10);

  for (let wi = 0; wi < maxWaterToTry; wi++) {
    const ws = allWaterSources[wi];
    const searchReserved = new Set<string>(baseReserved);
    if (ws.pumpTile) searchReserved.add(tileKey(ws.pumpTile.gx, ws.pumpTile.gz));

    // Candidate block origins radiating around water tap (step by 2 for speed, up to 22 tiles out)
    const blockCandidates: Array<{ layout: PowerBlockLayout; distScore: number }> = [];
    for (let dx = -22; dx <= 22; dx += 2) {
      for (let dz = -22; dz <= 22; dz += 2) {
        const ox = ws.tapTile.gx + dx;
        const oz = ws.tapTile.gz + dz;

        // Share cached 6x14 dry-rect & ore-overlap checks across dir=0, dir=2, and all water sources
        if (checkCachedDry(dryCache6x14, ox, oz, BLOCK_W, BLOCK_H, ws.pumpTile)) {
          const getOre6x14 = (): number => getCachedOre(oreCache6x14, ox, oz, BLOCK_W, BLOCK_H);
          for (const dir of [0, 2] as const) {
            const layout = buildPowerBlockLayout(ox, oz, dir, engine, searchReserved, true, getOre6x14);
            if (!layout) continue;
            const bCenter = {
              gx: layout.boilers[0].gx + 2,
              gz: layout.boilers[0].gz + 1,
            };
            const distWater = Math.min(
              manhattan(ws.tapTile, layout.waterIntakeWest),
              manhattan(ws.tapTile, layout.waterIntakeEast)
            );
            const distCoal = manhattan(bCenter, coalCenter);
            const distBase = manhattan(bCenter, { gx: 0, gz: 0 });
            const distScore =
              distWater * 2.2 + distCoal * 1.0 + distBase * 0.4 + layout.oreOverlap * 18;
            blockCandidates.push({ layout, distScore });
          }
        }

        // Share cached 14x6 dry-rect & ore-overlap checks across dir=1, dir=3, and all water sources
        if (checkCachedDry(dryCache14x6, ox, oz, BLOCK_H, BLOCK_W, ws.pumpTile)) {
          const getOre14x6 = (): number => getCachedOre(oreCache14x6, ox, oz, BLOCK_H, BLOCK_W);
          for (const dir of [1, 3] as const) {
            const layout = buildPowerBlockLayout(ox, oz, dir, engine, searchReserved, true, getOre14x6);
            if (!layout) continue;
            const bCenter = {
              gx: layout.boilers[0].gx + 2,
              gz: layout.boilers[0].gz + 1,
            };
            const distWater = Math.min(
              manhattan(ws.tapTile, layout.waterIntakeWest),
              manhattan(ws.tapTile, layout.waterIntakeEast)
            );
            const distCoal = manhattan(bCenter, coalCenter);
            const distBase = manhattan(bCenter, { gx: 0, gz: 0 });
            const distScore =
              distWater * 2.2 + distCoal * 1.0 + distBase * 0.4 + layout.oreOverlap * 18;
            blockCandidates.push({ layout, distScore });
          }
        }
      }
    }

    blockCandidates.sort((a, b) => a.distScore - b.distScore);

    const maxBlocksPerSource = Math.min(blockCandidates.length, 6);
    const adoptedBonus = ws.adopted ? -15 : 0;
    for (let bi = 0; bi < maxBlocksPerSource; bi++) {
      const { layout, distScore } = blockCandidates[bi];
      // Exact branch-and-bound: pipe, belt, and pole costs are all non-negative, and blockCandidates
      // is sorted ascending by distScore, so once distScore + adoptedBonus >= bestSite.score no later
      // candidate for this water source can beat bestSite.
      if (bestSite && distScore + adoptedBonus >= bestSite.score) break;

      const blockReserved = new Set<string>(searchReserved);
      const bW = layout.dir === 0 || layout.dir === 2 ? BLOCK_W : BLOCK_H;
      const bH = layout.dir === 0 || layout.dir === 2 ? BLOCK_H : BLOCK_W;
      markRectReserved(blockReserved, layout.originGx, layout.originGz, bW, bH);
      blockReserved.add(tileKey(layout.poleWest.gx, layout.poleWest.gz));
      blockReserved.add(tileKey(layout.poleEast.gx, layout.poleEast.gz));

      // Re-pick Coal drills avoiding the power block itself (reusing cachedCoalTiles!)
      const refinedCoal = findCoalDrillPlacements(
        engine,
        blockReserved,
        layout.coalBeltEntry,
        150,
        cachedCoalTiles
      );
      if (!refinedCoal) continue;

      const routeReserved = new Set<string>(blockReserved);
      for (const d of refinedCoal.drills) {
        markRectReserved(routeReserved, d.gx, d.gz, 2, 2);
      }

      // Route Water pipe (choose closer valid intake port: West or East)
      const intakeOrder: GridCoord[] =
        manhattan(ws.tapTile, layout.waterIntakeWest) <= manhattan(ws.tapTile, layout.waterIntakeEast)
          ? [layout.waterIntakeWest, layout.waterIntakeEast]
          : [layout.waterIntakeEast, layout.waterIntakeWest];

      let pipeRoute: PipeRouteWithUndergroundsResult | null = null;
      let chosenWaterPort: GridCoord | null = null;
      for (const intake of intakeOrder) {
        if (!canPlaceDryRect(engine, intake.gx, intake.gz, 1, 1, routeReserved)) continue;
        const r = routePipeWithUndergrounds(engine, ws.tapTile, intake, routeReserved);
        if (r) {
          pipeRoute = r;
          chosenWaterPort = intake;
          break;
        }
      }
      if (!pipeRoute || !chosenWaterPort) continue;

      // Exact lower bound after pipe routing (before expensive belt + pole A*)
      const scoreAfterPipe =
        distScore + pipeRoute.path.length * 1.2 + pipeRoute.tunnels.length * 4 + adoptedBonus;

      // Choose which end of the 6-tile Coal belt row is closer to Coal Drill #1
      const beltLeft = layout.coalBeltTiles[0];
      const beltRight = layout.coalBeltTiles[layout.coalBeltTiles.length - 1];
      const enterFromRight =
        manhattan(refinedCoal.drills[0].ejectTile, beltRight) <
        manhattan(refinedCoal.drills[0].ejectTile, beltLeft);

      const orderedRow = enterFromRight
        ? [...layout.coalBeltTiles].reverse()
        : [...layout.coalBeltTiles];
      const rowEntry = orderedRow[0];

      const minBeltLen = 1 + Math.ceil(manhattan(refinedCoal.drills[0].ejectTile, rowEntry) / 3);
      if (bestSite && scoreAfterPipe + minBeltLen * 0.9 >= bestSite.score) continue;

      // Reserve pipe path tiles before routing Coal belt (belt can tunnel under pipes!)
      const beltBlocked = new Set<string>(routeReserved);
      for (const pt of pipeRoute.path) {
        beltBlocked.add(tileKey(pt.gx, pt.gz));
      }

      // Allow Coal belt to enter `rowEntry` (it's inside blockReserved so exclude it from beltBlocked)
      beltBlocked.delete(tileKey(rowEntry.gx, rowEntry.gz));
      beltBlocked.delete(tileKey(refinedCoal.drills[0].ejectTile.gx, refinedCoal.drills[0].ejectTile.gz));

      const mainBelt = routeBeltWithTunnels(engine, refinedCoal.drills[0].ejectTile, rowEntry, beltBlocked);
      if (!mainBelt || mainBelt.path.length === 0) continue;

      const scoreAfterBelt = scoreAfterPipe + mainBelt.path.length * 0.9;
      if (bestSite && scoreAfterBelt >= bestSite.score) continue;

      const coalBeltActions: PlannedBeltDrag[] = [];
      // Combine mainBelt + boiler front row cleanly into one continuous belt drag
      const combinedPath = [...mainBelt.path];
      for (let i = 1; i < orderedRow.length; i++) {
        combinedPath.push(orderedRow[i]);
      }
      coalBeltActions.push({
        kind: 'drag_belt_line',
        label: 'Drag Coal belt from Drill #1 across both Boilers',
        thought:
          'Transport belts move Coal with zero electricity. Running the belt right past both Boiler fronts lets our Burner inserters grab Coal cleanly as it passes.',
        path: combinedPath,
        tunnels: mainBelt.tunnels,
      });

      // Route 2nd Coal drill (if found) to merge into Drill #1's belt or the boiler row entry
      if (refinedCoal.drills.length >= 2) {
        const d2 = refinedCoal.drills[1];
        const mergeTarget = mainBelt.path[Math.min(2, mainBelt.path.length - 1)] ?? rowEntry;
        const mergeBlocked = new Set<string>(beltBlocked);
        mergeBlocked.delete(tileKey(d2.ejectTile.gx, d2.ejectTile.gz));
        mergeBlocked.delete(tileKey(mergeTarget.gx, mergeTarget.gz));
        const spur = routeBeltWithTunnels(engine, d2.ejectTile, mergeTarget, mergeBlocked);
        if (spur && spur.path.length >= 2) {
          // Exclude the final merge tile itself so we side-load onto Drill #1's belt without rotating it
          const spurPath = spur.path.slice(0, spur.path.length - 1);
          const lastSpur = spurPath[spurPath.length - 1];
          const dxM = mergeTarget.gx - lastSpur.gx;
          const dzM = mergeTarget.gz - lastSpur.gz;
          let finalDir: CapytorioDirection = 0;
          if (dxM > 0) finalDir = 1;
          else if (dxM < 0) finalDir = 3;
          else if (dzM > 0) finalDir = 2;
          coalBeltActions.push({
            kind: 'drag_belt_line',
            label: 'Merge Coal Drill #2 onto Coal feed belt',
            thought:
              'Side-loading Drill #2 onto the main Coal belt merges both drills into one steady fuel stream—plenty of Coal to run both Boilers at full 3.6 MW load.',
            path: spurPath,
            tunnels: spur.tunnels.filter(
              (t) =>
                !(t.exit.gx === mergeTarget.gx && t.exit.gz === mergeTarget.gz)
            ),
            finalDirOverride: finalDir,
          });
        }
      }

      // Plan Local Power Poles: 2 Steam Engine flank poles (Burner mining drills need zero electricity!)
      const poleReserved = new Set<string>(beltBlocked);
      for (const act of coalBeltActions) {
        for (const p of act.path) poleReserved.add(tileKey(p.gx, p.gz));
      }
      const localPoles: PlannedPolePlacement[] = [
        { gx: layout.poleWest.gx, gz: layout.poleWest.gz, toolId: 'small_electric_pole' },
        { gx: layout.poleEast.gx, gz: layout.poleEast.gz, toolId: 'small_electric_pole' },
      ];

      // Plan Multi-Tier Main-Grid Pole Relay from closest outpost pole to Network 1 (UFO / existing factory poles)
      let relayStart = localPoles[0];
      let bestRelayDist = Infinity;
      for (const lp of localPoles) {
        for (const mn of mainNodes) {
          const d = euclid(lp.gx, lp.gz, mn.cx, mn.cz);
          if (d < bestRelayDist) {
            bestRelayDist = d;
            relayStart = lp;
          }
        }
      }
      const mainGridRelayPoles = planMultiTierPoleRelayOrNull(
        engine,
        relayStart,
        mainNodes,
        poleReserved,
        localPoles,
        { ...basePoleBudget }
      );
      // Cleanly reject candidate sites that cannot reach the Main Grid even with Big/Medium/Substation poles
      if (mainGridRelayPoles === null) continue;

      const totalScore =
        distScore +
        pipeRoute.path.length * 1.2 +
        pipeRoute.tunnels.length * 4 +
        mainBelt.path.length * 0.9 +
        mainGridRelayPoles.length * 3 +
        (ws.adopted ? -15 : 0);

      if (!bestSite || totalScore < bestSite.score) {
        bestSite = {
          waterSource: ws,
          layout,
          waterTargetPort: chosenWaterPort,
          pipeRoute,
          coalDrills: refinedCoal.drills,
          coalHandMineTile: refinedCoal.handMineTile,
          coalBeltActions,
          coalBeltEntryRightToLeft: enterFromRight,
          localPoles,
          mainGridRelayPoles,
          score: totalScore,
        };
      }
    }

    if (bestSite && bestSite.score < 70) break;
  }

  if (!bestSite) {
    return {
      ok: false,
      reason:
        'Coal Power Tutorial unavailable on this map: could not find clear inland space near shoreline Water and Coal for the 2-Boiler, 4-Steam-Engine plant.',
    };
  }

  // 4. Build the 7 interactive autopilot phases
  const { layout, waterSource, pipeRoute, coalDrills, coalBeltActions, localPoles, mainGridRelayPoles } =
    bestSite;

  const boilerTiles: GridCoord[] = layout.boilers.map((b) => ({ gx: b.gx, gz: b.gz }));
  const steamEngineTiles: GridCoord[] = layout.steamEngines.map((se) => ({ gx: se.gx, gz: se.gz }));
  const coalDrillTiles: GridCoord[] = coalDrills.map((d) => ({ gx: d.gx, gz: d.gz }));
  const standTile: GridCoord = {
    gx: layout.burnerInserters[0].gx,
    gz: layout.burnerInserters[0].gz,
  };

  const phase3Actions: CoalPowerTutorialAction[] = [];
  if (!waterSource.adopted && waterSource.pumpTile && waterSource.pumpDir !== null) {
    phase3Actions.push({
      kind: 'place_machine',
      label: 'Place Offshore pump on dry shoreline beside water',
      thought:
        'An Offshore pump sits on the dry shoreline facing the lake and pumps up to 1,200 Water/sec for free using zero electricity—enough to feed up to 20 Boilers!',
      machineType: 'drill',
      toolId: 'offshore_pump',
      gx: waterSource.pumpTile.gx,
      gz: waterSource.pumpTile.gz,
      dir: waterSource.pumpDir,
    });
  } else {
    phase3Actions.push({
      kind: 'survey_note',
      label: 'Adopting existing starter-lake water pipeline (no duplicate pump needed)',
      thought:
        'One Offshore pump supplies 1,200 Water/sec while our 2 Boilers only use 120 Water/sec, so we can tap straight into your existing water pipe instead of building a second pump.',
      targetTile: waterSource.tapTile,
    });
  }
  phase3Actions.push({
    kind: 'drag_pipe_line',
    label:
      pipeRoute.tunnels.length > 0
        ? `Smart-drag Water pipeline (${pipeRoute.tunnels.length} underground jump${pipeRoute.tunnels.length > 1 ? 's' : ''})`
        : 'Smart-drag Water pipeline to Boilers',
    thought:
      pipeRoute.tunnels.length > 0
        ? 'Pipes carry cold Water from the shoreline to our Boilers. Underground Pipe to ground sections hop cleanly under obstacles and keep walking lanes open.'
        : 'Pipes bring pressurized cold Water straight from the lake to Boiler #1’s side water intake port.',
    path: pipeRoute.path,
    tunnels: pipeRoute.tunnels,
  });

  const phase4Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'place_machine',
      label: 'Place Boiler #1 (6/s Water -> 60/s 165°C Steam)',
      thought:
        'A Boiler burns Coal to boil 6/s of Water into 60/s of hot 165°C Steam (Factorio 2.0/2.1 1:10 ratio). Its side ports pass extra Water straight through to neighboring Boilers.',
      machineType: 'boiler',
      toolId: 'boiler',
      gx: layout.boilers[0].gx,
      gz: layout.boilers[0].gz,
      dir: layout.boilers[0].dir,
    },
    {
      kind: 'place_machine',
      label: 'Place Boiler #2 side-by-side (direct Water passthrough)',
      thought:
        'Snapping Boiler #2 directly beside Boiler #1 connects their side Water ports automatically—zero extra pipes needed between them!',
      machineType: 'boiler',
      toolId: 'boiler',
      gx: layout.boilers[1].gx,
      gz: layout.boilers[1].gz,
      dir: layout.boilers[1].dir,
    },
    ...layout.steamEngines.map(
      (se, idx): PlannedMachineBuild => ({
        kind: 'place_machine',
        label: `Place Steam engine #${idx + 1} (900 kW, direct Steam passthrough)`,
        thought:
          idx % 2 === 0
            ? 'Each Steam engine drinks 30/s of 165°C Steam to generate 900 kW. Direct-coupling it to the Boiler’s Steam port avoids extra pipe clutter.'
            : 'Since one Boiler produces 60/s Steam and each Steam engine uses 30/s, snapping a 2nd engine end-to-end uses the exact 1:2 ratio (1.8 MW per Boiler, 3.6 MW total)!',
        machineType: 'generator',
        toolId: 'steam_engine',
        gx: se.gx,
        gz: se.gz,
        dir: se.dir,
      })
    ),
  ];

  const phase5Actions: CoalPowerTutorialAction[] = [
    ...coalDrills.map(
      (d, idx): PlannedMachineBuild => ({
        kind: 'place_machine',
        label: `Place Burner mining drill #${idx + 1} on Coal patch (blackout-proof)`,
        thought:
          idx === 0
            ? 'Why use a Burner mining drill instead of an Electric drill? Because a Burner drill fuels itself with Coal—even during a total blackout, it keeps mining Coal so your power plant can recover!'
            : 'Adding a second Burner mining drill guarantees plenty of Coal to keep both Boilers roaring even at full 3.6 MW load.',
        machineType: 'drill',
        toolId: 'burner_mining_drill',
        gx: d.gx,
        gz: d.gz,
        dir: d.dir,
      })
    ),
    ...coalBeltActions,
    ...layout.burnerInserters.map(
      (ins, idx): PlannedMachineBuild => ({
        kind: 'place_machine',
        label: `Place Burner inserter #${idx + 1} (blackout-proof Boiler feeder)`,
        thought:
          'Burner inserters grab Coal off the belt to fuel both themselves and the Boiler. Unlike electric inserters, they never slow down or stall when factory power drops!',
        machineType: 'inserter',
        toolId: 'burner_inserter',
        gx: ins.gx,
        gz: ins.gz,
        dir: ins.dir,
      })
    ),
  ];

  const phase6Actions: CoalPowerTutorialAction[] = [
    {
      kind: 'place_pole_relay',
      label: 'Wire local Small electric poles beside the Steam engines',
      thought:
        'Placing Small electric poles right beside the Steam engines collects all 4 generators onto a single local power bus ready to export 3.6 MW.',
      poles: localPoles,
    },
    {
      kind: 'hand_mine',
      label: 'Hand-mine starter Coal to kick-start Burner drills & Boiler #1',
      thought:
        'Burner drills and Boilers need a small starter scoop of Coal to wake up before the self-sustaining fuel loop takes over.',
      resource: 'coal',
      tile: bestSite.coalHandMineTile,
      amount: 12,
    },
    ...coalDrills.map(
      (d, idx): CoalPowerTutorialAction => ({
        kind: 'fuel_generator',
        label: `Seed Burner mining drill #${idx + 1} with Coal for continuous mining`,
        thought:
          'Dropping a few pieces of Coal into the Burner drill starts it digging immediately so Coal streams down our belt toward the Boilers.',
        gx: d.gx,
        gz: d.gz,
        amount: 3,
      })
    ),
    {
      kind: 'fuel_generator',
      label: 'Kick-start Boiler #1 with Coal to ignite 165°C Steam',
      thought:
        'Hand-loading Coal into Boiler #1 ignites 165°C Steam immediately while the Burner drills and Burner inserters take over continuous fueling.',
      gx: layout.boilers[0].gx,
      gz: layout.boilers[0].gz,
      amount: 6,
    },
    {
      kind: 'verify_cold_start',
      label: 'Verify 165°C Steam & blackout-proof Burner Coal feed',
      thought:
        'Always verify a power plant before plugging it into a hungry factory: we check that Water flows, Steam hits 165°C, and Burner drills are mining steadily.',
      standTile,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
    },
  ];

  const phase7Actions: CoalPowerTutorialAction[] = [
    ...(mainGridRelayPoles.length > 0
      ? [
          {
            kind: 'place_pole_relay' as const,
            label: formatPoleRelayLabel(mainGridRelayPoles, 'Link pole relay to Main Factory Grid'),
            thought:
              'Stretching electric poles across the gap bridges our new 3.6 MW Steam plant straight into your main factory & UFO power grid.',
            poles: mainGridRelayPoles,
          },
        ]
      : []),
    {
      kind: 'verify_coal_power_grid',
      label: 'Confirm 3.6 MW Steam power online & synced with Main Grid',
      thought:
        'Checking that all 4 Steam engines are synced onto the Main Grid and ready to carry your growing factory!',
      standTile,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      requireMainGridLink: true,
    },
  ];

  const phases: CoalPowerTutorialPhase[] = [
    {
      id: 'survey_site',
      title: 'Survey Shoreline & Coal Patch',
      summary: waterSource.adopted
        ? 'Goal: Pick a flat inland site near your existing starter-lake water line and Coal patch for a clean 1:2:4 (3.6 MW) Steam power plant.'
        : 'Goal: Pick a flat inland site between shoreline Water and a Coal patch so our compact 1:2:4 (3.6 MW) Steam plant has short pipes and fuel belts.',
      actions: [
        {
          kind: 'survey_note',
          label: waterSource.adopted
            ? 'Found existing water network & Coal patch — planning 3.6 MW Steam plant'
            : 'Found shoreline Water & Coal patch — planning 1:2:4 (3.6 MW) Steam plant',
          thought:
            'A great Steam power plant sits between Water and Coal. The classic 1 Offshore pump -> 2 Boilers -> 4 Steam engines layout packs 3.6 MW into a neat 6x14 footprint.',
          targetTile: waterSource.tapTile,
        },
      ],
    },
    {
      id: 'gather_supplies',
      title: 'Gather & Craft Supplies',
      summary:
        'Goal: Salvage ready-made parts and plates from the UFO Landing Pad and nearby chests before pocket-crafting any remaining Steam power hardware.',
      actions: [
        {
          kind: 'collect_ufo',
          label: 'Collect Iron plates, gears, Stone & poles from UFO Landing Pad & chests',
          thought:
            'Checking the UFO Landing Pad and chests first saves time—we reuse plates, gears, pipes, and poles already on hand before crafting more.',
        },
      ],
    },
    {
      id: 'water_pipeline',
      title: 'Water Intake & Smart Pipeline',
      summary: waterSource.adopted
        ? 'Goal: Tap your existing starter-lake water pipe using smart Pipes and Pipe to ground jumps so cold Water reaches the Boiler block.'
        : 'Goal: Place a zero-electricity shoreline Offshore pump and smart-drag a Water pipeline inland to the Boilers.',
      actions: phase3Actions,
    },
    {
      id: 'boilers_and_engines',
      title: 'Boilers & Steam Engines (3.6 MW)',
      summary:
        'Goal: Direct-couple 2 Boilers side-by-side with 4 Steam engines (1:2 ratio) so Water and 165°C Steam flow straight through with zero wasted capacity.',
      actions: phase4Actions,
    },
    {
      id: 'coal_supply',
      title: 'Burner Coal Drills, Belt & Inserters',
      summary:
        'Goal: Build a blackout-proof fuel line using Burner mining drills and Burner inserters so Coal keeps feeding the Boilers even if factory power drops to 0%.',
      actions: phase5Actions,
    },
    {
      id: 'cold_start',
      title: 'Cold-Start & Steam Ignition',
      summary:
        'Goal: Wire local poles beside the Steam engines, seed starter Coal into the drills and Boiler #1, and verify 165°C Steam spins up cleanly.',
      actions: phase6Actions,
    },
    {
      id: 'grid_relay',
      title: 'Link Main Grid (+3.6 MW)',
      summary:
        'Goal: Chain a multi-tier electric pole relay back to the main factory / UFO grid so all 3.6 MW of Steam power supports your entire base.',
      actions: phase7Actions,
    },
  ];

  return {
    ok: true,
    plan: {
      mode: 'build_new',
      adoptedWaterNetwork: waterSource.adopted,
      adoptedExistingStation: false,
      repairSummary: [],
      waterTapTile: waterSource.tapTile,
      offshorePumpTile: waterSource.pumpTile,
      offshorePumpDir: waterSource.pumpDir,
      boilerTiles,
      steamEngineTiles,
      coalDrillTiles,
      standTile,
      phases,
    },
  };
}

/**
 * Helper to check if a placed machine is an electric pole (for runner/test telemetry).
 */
export function isCoalTutorialPole(m: CapytorioMachine): boolean {
  return isCapytorioElectricPoleVariant(getMachineVariant(m));
}
