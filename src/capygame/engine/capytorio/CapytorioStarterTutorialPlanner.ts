// Pure Deterministic Capytorio Smart Starter-Factory Spatial Planner
// Zero Three.js dependencies — 100% unit-testable via node:test across any Nauvis map seed.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../CapytorioData';
import type { CapytorioFactoryEngine } from '../CapytorioFactoryEngine';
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

export type StarterResourceType = 'iron_ore' | 'copper_ore' | 'coal' | 'stone';

export const STARTER_RESOURCE_TYPES: readonly StarterResourceType[] = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
];

export interface GridCoord {
  gx: number;
  gz: number;
}

export interface PlannedMachineBuild {
  kind: 'place_machine';
  label: string;
  machineType: CapytorioMachineType;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  recipeId?: CapytorioRecipeId;
}

export interface PlannedBeltDrag {
  kind: 'drag_belt_line';
  label: string;
  path: GridCoord[];
  /** Optional override direction for the final tile (e.g. dead-end south turn into an inserter) */
  finalDirOverride?: CapytorioDirection;
}

export interface PlannedHandMine {
  kind: 'hand_mine';
  label: string;
  resource: StarterResourceType;
  tile: GridCoord;
  amount: number;
}

export interface PlannedFuelGenerator {
  kind: 'fuel_generator';
  label: string;
  gx: number;
  gz: number;
  amount: number;
}

export interface PlannedVerifyOutput {
  kind: 'verify_output';
  label: string;
  standTile: GridCoord;
  chestTiles: {
    ironGear: GridCoord;
    transportBelt: GridCoord;
    inserter: GridCoord;
    stoneBrick: GridCoord;
  };
}

export type StarterTutorialAction =
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedHandMine
  | PlannedFuelGenerator
  | PlannedVerifyOutput;

export interface StarterTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: StarterTutorialAction[];
}

export interface StarterPatchDiscovery {
  resource: StarterResourceType;
  mineTile: GridCoord;
  drillGx: number;
  drillGz: number;
  drillDir: CapytorioDirection;
  ejectTile: GridCoord;
}

export interface StarterTutorialPlan {
  patches: Record<StarterResourceType, StarterPatchDiscovery>;
  hubOrigin: GridCoord;
  ironFurnaceTiles: GridCoord[];
  copperFurnaceTile: GridCoord;
  coalGeneratorTile: GridCoord;
  stoneFurnaceTile: GridCoord;
  outputChests: {
    ironGear: GridCoord;
    transportBelt: GridCoord;
    inserter: GridCoord;
    stoneBrick: GridCoord;
  };
  ironBeltPath: GridCoord[];
  copperBeltPath: GridCoord[];
  phases: StarterTutorialPhase[];
}

export interface StarterTutorialPlanResult {
  ok: boolean;
  plan?: StarterTutorialPlan;
  reason?: string;
  missingResources?: StarterResourceType[];
}

const HUB_WIDTH = 14;
const HUB_HEIGHT = 11;
const DEFAULT_SCAN_RADIUS = 148;

function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function isLandingPadApron(gx: number, gz: number): boolean {
  return (
    Math.abs(gx - CAPYTORIO_LANDING_PAD_GX) <= 2 &&
    Math.abs(gz - CAPYTORIO_LANDING_PAD_GZ) <= 2
  );
}

function isDryTile(gx: number, gz: number): boolean {
  return !isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
}

function isTileAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number
): boolean {
  if (isLandingPadApron(gx, gz)) return false;
  if (!isDryTile(gx, gz)) return false;
  if (reserved.has(tileKey(gx, gz))) return false;
  if (engine.getMachineAt(gx, gz)) return false;
  return true;
}

function isRectAvailable(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  gx: number,
  gz: number,
  width: number,
  height: number
): boolean {
  for (let dx = 0; dx < width; dx++) {
    for (let dz = 0; dz < height; dz++) {
      if (!isTileAvailable(engine, reserved, gx + dx, gz + dz)) {
        return false;
      }
    }
  }
  return true;
}

function reserveRect(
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

/**
 * Checks whether a 3x3 drill placed at (gx, gz) will extract `targetResource` first
 * (matching CapytorioFactoryEngine.findFirstOreInFootprint scan order) and counts matching ore tiles.
 */
function evaluateDrillOreMatch(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  targetResource: StarterResourceType
): { valid: boolean; matchingTiles: number; totalRichness: number } {
  let firstSolid: CapytorioItemId | null = null;
  let matchingTiles = 0;
  let totalRichness = 0;
  for (let dx = 0; dx < 3; dx++) {
    for (let dz = 0; dz < 3; dz++) {
      const res = engine.getResourceAt(gx + dx, gz + dz);
      if (!res || res.resource === 'crude_oil') continue;
      if (firstSolid === null) {
        firstSolid = res.resource;
      }
      if (res.resource === targetResource) {
        matchingTiles++;
        totalRichness += res.richness;
      }
    }
  }
  return {
    valid: firstSolid === targetResource && matchingTiles > 0,
    matchingTiles,
    totalRichness,
  };
}

interface DrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  eject: GridCoord;
  score: number;
}

interface CoalOutpostPlacement {
  drillGx: number;
  drillGz: number;
  dir: CapytorioDirection;
  belt: GridCoord;
  inserter: GridCoord;
  generator: GridCoord;
  score: number;
}

interface StoneOutpostPlacement {
  drillGx: number;
  drillGz: number;
  dir: CapytorioDirection;
  belt: GridCoord;
  inserter: GridCoord;
  furnace: GridCoord;
  chest: GridCoord;
  score: number;
}

function computeGeneratorAnchorForDrop(
  dropGx: number,
  dropGz: number,
  dir: CapytorioDirection
): GridCoord {
  if (dir === 0) return { gx: dropGx - 1, gz: dropGz - 2 };
  if (dir === 1) return { gx: dropGx, gz: dropGz - 1 };
  if (dir === 2) return { gx: dropGx - 1, gz: dropGz };
  return { gx: dropGx - 2, gz: dropGz - 1 };
}

function computeFurnaceAnchorForDrop(
  dropGx: number,
  dropGz: number,
  dir: CapytorioDirection
): GridCoord {
  if (dir === 0) return { gx: dropGx, gz: dropGz - 1 };
  if (dir === 1) return { gx: dropGx, gz: dropGz };
  if (dir === 2) return { gx: dropGx, gz: dropGz };
  return { gx: dropGx - 1, gz: dropGz };
}

function findNearestOreTiles(
  engine: CapytorioFactoryEngine,
  scanRadius: number
): Record<StarterResourceType, GridCoord[]> {
  const buckets: Record<StarterResourceType, Array<{ gx: number; gz: number; distSq: number }>> = {
    iron_ore: [],
    copper_ore: [],
    coal: [],
    stone: [],
  };
  const firstFoundRing: Record<StarterResourceType, number> = {
    iron_ore: -1,
    copper_ore: -1,
    coal: -1,
    stone: -1,
  };
  const done: Record<StarterResourceType, boolean> = {
    iron_ore: false,
    copper_ore: false,
    coal: false,
    stone: false,
  };
  const PATCH_MARGIN_RINGS = 14;
  const MIN_TILES_PER_PATCH = 48;

  const visitTile = (gx: number, gz: number, ring: number): void => {
    const distSq = gx * gx + gz * gz;
    if (distSq > scanRadius * scanRadius) return;
    if (isLandingPadApron(gx, gz)) return;
    if (!isDryTile(gx, gz)) return;
    const base = sampleCapytorioBaseResource(gx, gz);
    if (!base) return;
    const resType = base.resource as StarterResourceType;
    if (
      resType !== 'iron_ore' &&
      resType !== 'copper_ore' &&
      resType !== 'coal' &&
      resType !== 'stone'
    ) {
      return;
    }
    if (done[resType]) return;
    const live = engine.getResourceAt(gx, gz);
    if (!live || live.richness < 20) return;
    if (firstFoundRing[resType] < 0) {
      firstFoundRing[resType] = ring;
    }
    buckets[resType].push({ gx, gz, distSq });
  };

  for (let r = 1; r <= scanRadius; r++) {
    for (let gx = -r; gx <= r; gx++) {
      visitTile(gx, -r, r);
      visitTile(gx, r, r);
    }
    for (let gz = -r + 1; gz <= r - 1; gz++) {
      visitTile(-r, gz, r);
      visitTile(r, gz, r);
    }

    let allDone = true;
    for (let i = 0; i < STARTER_RESOURCE_TYPES.length; i++) {
      const res = STARTER_RESOURCE_TYPES[i];
      if (!done[res]) {
        const firstR = firstFoundRing[res];
        if (
          firstR >= 0 &&
          (buckets[res].length >= MIN_TILES_PER_PATCH || r >= firstR + PATCH_MARGIN_RINGS)
        ) {
          done[res] = true;
        } else {
          allDone = false;
        }
      }
    }
    if (allDone) break;
  }

  const out: Record<StarterResourceType, GridCoord[]> = {
    iron_ore: [],
    copper_ore: [],
    coal: [],
    stone: [],
  };
  for (let i = 0; i < STARTER_RESOURCE_TYPES.length; i++) {
    const r = STARTER_RESOURCE_TYPES[i];
    buckets[r].sort((a, b) => a.distSq - b.distSq || a.gx - b.gx || a.gz - b.gz);
    out[r] = buckets[r].map((t) => ({ gx: t.gx, gz: t.gz }));
  }
  return out;
}

function pickHandMineTile(
  engine: CapytorioFactoryEngine,
  tiles: readonly GridCoord[],
  reserved: ReadonlySet<string>
): GridCoord | null {
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (engine.getMachineAt(t.gx, t.gz)) continue;
    // Prefer an ore tile not covered by our planned drill and with at least one walkable dry neighbor
    if (reserved.has(tileKey(t.gx, t.gz))) continue;
    for (let d = 0; d < 4; d++) {
      if (isDryTile(t.gx + CAPYTORIO_DIR_DX[d], t.gz + CAPYTORIO_DIR_DZ[d])) {
        return t;
      }
    }
  }
  // Fallback: any tile on the patch (can still be mined before drill placement)
  return tiles.length > 0 ? tiles[0] : null;
}

function collectDrillCandidates(
  engine: CapytorioFactoryEngine,
  oreTiles: readonly GridCoord[],
  targetResource: StarterResourceType,
  reserved: ReadonlySet<string>,
  maxCandidates: number
): DrillCandidate[] {
  const seenAnchors = new Set<string>();
  const candidates: DrillCandidate[] = [];
  const sampleLimit = Math.min(oreTiles.length, 90);

  for (let i = 0; i < sampleLimit; i++) {
    const ore = oreTiles[i];
    for (let ox = -2; ox <= 0; ox++) {
      for (let oz = -2; oz <= 0; oz++) {
        const gx = ore.gx + ox;
        const gz = ore.gz + oz;
        const aKey = tileKey(gx, gz);
        if (seenAnchors.has(aKey)) continue;
        seenAnchors.add(aKey);

        if (!isRectAvailable(engine, reserved, gx, gz, 3, 3)) continue;
        const match = evaluateDrillOreMatch(engine, gx, gz, targetResource);
        if (!match.valid) continue;

        const centerDist = Math.hypot(gx + 1, gz + 1);
        for (let d = 0; d < 4; d++) {
          const dir = d as CapytorioDirection;
          const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
          if (!isTileAvailable(engine, reserved, eject.targetGx, eject.targetGz)) continue;
          const score = match.matchingTiles * 12 - centerDist * 1.4;
          candidates.push({
            gx,
            gz,
            dir,
            eject: { gx: eject.targetGx, gz: eject.targetGz },
            score,
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxCandidates);
}

function findBestCoalOutpost(
  engine: CapytorioFactoryEngine,
  coalTiles: readonly GridCoord[],
  reserved: ReadonlySet<string>
): CoalOutpostPlacement | null {
  const drills = collectDrillCandidates(engine, coalTiles, 'coal', reserved, 64);
  let best: CoalOutpostPlacement | null = null;

  for (let i = 0; i < drills.length; i++) {
    const d = drills[i];
    const dx = CAPYTORIO_DIR_DX[d.dir];
    const dz = CAPYTORIO_DIR_DZ[d.dir];
    const belt = d.eject;
    const inserter = { gx: belt.gx + dx, gz: belt.gz + dz };
    const drop = { gx: inserter.gx + dx, gz: inserter.gz + dz };
    const generator = computeGeneratorAnchorForDrop(drop.gx, drop.gz, d.dir);

    if (!isTileAvailable(engine, reserved, belt.gx, belt.gz)) continue;
    if (!isTileAvailable(engine, reserved, inserter.gx, inserter.gz)) continue;
    if (!isRectAvailable(engine, reserved, generator.gx, generator.gz, 3, 3)) continue;

    if (!best || d.score > best.score) {
      best = {
        drillGx: d.gx,
        drillGz: d.gz,
        dir: d.dir,
        belt,
        inserter,
        generator,
        score: d.score,
      };
    }
  }
  return best;
}

function findBestStoneOutpost(
  engine: CapytorioFactoryEngine,
  stoneTiles: readonly GridCoord[],
  reserved: ReadonlySet<string>
): StoneOutpostPlacement | null {
  const drills = collectDrillCandidates(engine, stoneTiles, 'stone', reserved, 64);
  let best: StoneOutpostPlacement | null = null;

  for (let i = 0; i < drills.length; i++) {
    const d = drills[i];
    const dx = CAPYTORIO_DIR_DX[d.dir];
    const dz = CAPYTORIO_DIR_DZ[d.dir];
    const belt = d.eject;
    const inserter = { gx: belt.gx + dx, gz: belt.gz + dz };
    const drop = { gx: inserter.gx + dx, gz: inserter.gz + dz };
    const furnace = computeFurnaceAnchorForDrop(drop.gx, drop.gz, d.dir);
    const furnaceEject = computeMachineFrontEjectTile(furnace.gx, furnace.gz, 2, 2, d.dir);
    const chest = { gx: furnaceEject.targetGx, gz: furnaceEject.targetGz };

    if (!isTileAvailable(engine, reserved, belt.gx, belt.gz)) continue;
    if (!isTileAvailable(engine, reserved, inserter.gx, inserter.gz)) continue;
    if (!isRectAvailable(engine, reserved, furnace.gx, furnace.gz, 2, 2)) continue;
    if (!isTileAvailable(engine, reserved, chest.gx, chest.gz)) continue;

    if (!best || d.score > best.score) {
      best = {
        drillGx: d.gx,
        drillGz: d.gz,
        dir: d.dir,
        belt,
        inserter,
        furnace,
        chest,
        score: d.score,
      };
    }
  }
  return best;
}

/**
 * Deterministic A* orthogonal belt router that avoids water, existing machines,
 * Landing Pad apron, and reserved building footprints, with a mild turn penalty
 * so belts run cleanly along straight axes.
 */
export function routeOrthogonalBeltPath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blocked: ReadonlySet<string>,
  maxExpansions: number = 9500
): GridCoord[] | null {
  if (start.gx === goal.gx && start.gz === goal.gz) {
    return [{ gx: start.gx, gz: start.gz }];
  }

  const startKey = tileKey(start.gx, start.gz);
  const goalKey = tileKey(goal.gx, goal.gz);

  const minGx = Math.min(start.gx, goal.gx) - 24;
  const maxGx = Math.max(start.gx, goal.gx) + 24;
  const minGz = Math.min(start.gz, goal.gz) - 24;
  const maxGz = Math.max(start.gz, goal.gz) + 24;

  interface Node {
    gx: number;
    gz: number;
    dir: number; // -1 at start, 0..3 otherwise
    g: number;
    f: number;
    parent: Node | null;
  }

  const open: Node[] = [
    {
      gx: start.gx,
      gz: start.gz,
      dir: -1,
      g: 0,
      f: Math.abs(goal.gx - start.gx) + Math.abs(goal.gz - start.gz),
      parent: null,
    },
  ];
  const bestG = new Map<string, number>();
  bestG.set(startKey, 0);

  let expansions = 0;
  while (open.length > 0 && expansions < maxExpansions) {
    // Pop lowest f node
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();
    expansions++;

    if (cur.gx === goal.gx && cur.gz === goal.gz) {
      const path: GridCoord[] = [];
      let n: Node | null = cur;
      while (n) {
        path.push({ gx: n.gx, gz: n.gz });
        n = n.parent;
      }
      path.reverse();
      return path;
    }

    for (let d = 0; d < 4; d++) {
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;
      const nKey = tileKey(nx, nz);

      if (nKey !== goalKey) {
        if (blocked.has(nKey)) continue;
        if (isLandingPadApron(nx, nz)) continue;
        if (!isDryTile(nx, nz)) continue;
        if (engine.getMachineAt(nx, nz)) continue;
      }

      const turnCost = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;
      const ng = cur.g + 1 + turnCost;
      const prevBest = bestG.get(nKey);
      if (prevBest !== undefined && ng >= prevBest - 1e-6) continue;
      bestG.set(nKey, ng);

      const h = Math.abs(goal.gx - nx) + Math.abs(goal.gz - nz);
      open.push({ gx: nx, gz: nz, dir: d, g: ng, f: ng + h, parent: cur });
    }
  }

  return null;
}

function findDryStandTileNear(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  preferredGx: number,
  preferredGz: number
): GridCoord {
  for (let r = 0; r <= 8; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = preferredGx + dx;
        const gz = preferredGz + dz;
        if (isDryTile(gx, gz) && !reserved.has(tileKey(gx, gz)) && !engine.getMachineAt(gx, gz)) {
          return { gx, gz };
        }
      }
    }
  }
  return { gx: preferredGx, gz: preferredGz };
}

/**
 * Dynamically scans the live Capytorio Nauvis terrain around (0, 0) to discover starter patches
 * of iron_ore, copper_ore, coal, and stone, and computes a complete collision-free starter factory
 * plan covering mining, coal power, stone bricks, iron/copper smelting, and automated production
 * of Iron Gears, Transport Belts, and Inserters.
 */
export function planStarterFactoryForEngine(
  engine: CapytorioFactoryEngine,
  scanRadius: number = DEFAULT_SCAN_RADIUS
): StarterTutorialPlanResult {
  const oreTiles = findNearestOreTiles(engine, scanRadius);
  const missing: StarterResourceType[] = [];
  for (let i = 0; i < STARTER_RESOURCE_TYPES.length; i++) {
    const r = STARTER_RESOURCE_TYPES[i];
    if (oreTiles[r].length === 0) missing.push(r);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      missingResources: missing,
      reason: `Could not find nearby ${missing.map((m) => m.replace('_', ' ')).join(', ')} patches within ${scanRadius} tiles of the Landing Pad. Enable all four starter ores in World Gen to run the Starter Factory tutorial.`,
    };
  }

  const baseReserved = new Set<string>();

  // 1. Place Coal Power Outpost at the Coal patch
  const coalOutpost = findBestCoalOutpost(engine, oreTiles.coal, baseReserved);
  if (!coalOutpost) {
    return {
      ok: false,
      reason: 'Could not find a dry, unobstructed build site next to the Coal patch for the Coal Steam Generator.',
    };
  }
  reserveRect(baseReserved, coalOutpost.drillGx, coalOutpost.drillGz, 3, 3);
  baseReserved.add(tileKey(coalOutpost.belt.gx, coalOutpost.belt.gz));
  baseReserved.add(tileKey(coalOutpost.inserter.gx, coalOutpost.inserter.gz));
  reserveRect(baseReserved, coalOutpost.generator.gx, coalOutpost.generator.gz, 3, 3);

  // 2. Place Stone Brick Smelter Outpost at the Stone patch
  const stoneOutpost = findBestStoneOutpost(engine, oreTiles.stone, baseReserved);
  if (!stoneOutpost) {
    return {
      ok: false,
      reason: 'Could not find a dry, unobstructed build site next to the Stone patch for the Stone Brick smelter.',
    };
  }
  reserveRect(baseReserved, stoneOutpost.drillGx, stoneOutpost.drillGz, 3, 3);
  baseReserved.add(tileKey(stoneOutpost.belt.gx, stoneOutpost.belt.gz));
  baseReserved.add(tileKey(stoneOutpost.inserter.gx, stoneOutpost.inserter.gz));
  reserveRect(baseReserved, stoneOutpost.furnace.gx, stoneOutpost.furnace.gz, 2, 2);
  baseReserved.add(tileKey(stoneOutpost.chest.gx, stoneOutpost.chest.gz));

  // 3. Collect top Iron & Copper drill candidates
  const ironDrills = collectDrillCandidates(engine, oreTiles.iron_ore, 'iron_ore', baseReserved, 10);
  const copperDrills = collectDrillCandidates(engine, oreTiles.copper_ore, 'copper_ore', baseReserved, 10);
  if (ironDrills.length === 0 || copperDrills.length === 0) {
    return {
      ok: false,
      reason: 'Could not find clear 3×3 Mining Drill spots on both the Iron and Copper starter patches.',
    };
  }

  // 4. Search for the best dry, unobstructed 14x11 Starter Production Hub right between Iron & Copper
  const anchorIron = ironDrills[0];
  const anchorCopper = copperDrills[0];
  const idealCenterX = Math.round((anchorIron.gx + anchorCopper.gx) * 0.5);
  const idealCenterZ = Math.round((anchorIron.gz + anchorCopper.gz) * 0.5);

  const candidateHubs: Array<{ hx: number; hz: number; priority: number }> = [];
  for (let r = 0; r <= 40; r += 2) {
    for (let dz = -r; dz <= r; dz += 2) {
      for (let dx = -r; dx <= r; dx += 2) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const hx = idealCenterX + dx - Math.floor(HUB_WIDTH * 0.5);
        const hz = idealCenterZ + dz - Math.floor(HUB_HEIGHT * 0.5);
        if (!isRectAvailable(engine, baseReserved, hx, hz, HUB_WIDTH, HUB_HEIGHT)) continue;
        // Prefer hubs that don't pave over Iron/Copper ore tiles
        let oreOverlapPenalty = 0;
        for (let ix = 0; ix < HUB_WIDTH; ix += 2) {
          for (let iz = 0; iz < HUB_HEIGHT; iz += 2) {
            if (sampleCapytorioBaseResource(hx + ix, hz + iz)) {
              oreOverlapPenalty += 6;
            }
          }
        }
        const ironDist = Math.hypot(hx - anchorIron.gx, hz - anchorIron.gz);
        const copperDist = Math.hypot(hx + 8 - anchorCopper.gx, hz - anchorCopper.gz);
        const originDist = Math.hypot(hx + 6, hz + 5);
        candidateHubs.push({
          hx,
          hz,
          priority: ironDist + copperDist + originDist * 0.05 + oreOverlapPenalty,
        });
      }
    }
    if (candidateHubs.length >= 28) break;
  }

  // Fallback with 1-tile step around origin if coarse grid was tight
  if (candidateHubs.length === 0) {
    for (let r = 3; r <= 34; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const hx = dx - Math.floor(HUB_WIDTH * 0.5);
          const hz = dz - Math.floor(HUB_HEIGHT * 0.5);
          if (!isRectAvailable(engine, baseReserved, hx, hz, HUB_WIDTH, HUB_HEIGHT)) continue;
          candidateHubs.push({
            hx,
            hz,
            priority: Math.hypot(hx - anchorIron.gx, hz - anchorIron.gz) + Math.hypot(hx + 8 - anchorCopper.gx, hz - anchorCopper.gz),
          });
          if (candidateHubs.length >= 20) break;
        }
        if (candidateHubs.length >= 20) break;
      }
      if (candidateHubs.length >= 20) break;
    }
  }

  candidateHubs.sort((a, b) => a.priority - b.priority);

  let chosenHub: GridCoord | null = null;
  let chosenIronDrill: DrillCandidate | null = null;
  let chosenCopperDrill: DrillCandidate | null = null;
  let chosenIronPath: GridCoord[] | null = null;
  let chosenCopperPath: GridCoord[] | null = null;
  let bestLayoutCost = Infinity;

  const hubsToTest = candidateHubs.slice(0, 14);
  for (let hi = 0; hi < hubsToTest.length; hi++) {
    const hub = hubsToTest[hi];
    const hubReserved = new Set(baseReserved);
    reserveRect(hubReserved, hub.hx, hub.hz, HUB_WIDTH, HUB_HEIGHT);

    // Pick closest compatible Iron & Copper drills that don't collide with this hub
    let bestFe: DrillCandidate | null = null;
    for (let i = 0; i < ironDrills.length; i++) {
      const d = ironDrills[i];
      if (!isRectAvailable(engine, hubReserved, d.gx, d.gz, 3, 3)) continue;
      if (!isTileAvailable(engine, hubReserved, d.eject.gx, d.eject.gz)) continue;
      if (
        !bestFe ||
        Math.hypot(d.eject.gx - hub.hx, d.eject.gz - hub.hz) <
          Math.hypot(bestFe.eject.gx - hub.hx, bestFe.eject.gz - hub.hz)
      ) {
        bestFe = d;
      }
    }
    if (!bestFe) continue;

    const withFe = new Set(hubReserved);
    reserveRect(withFe, bestFe.gx, bestFe.gz, 3, 3);

    let bestCu: DrillCandidate | null = null;
    for (let i = 0; i < copperDrills.length; i++) {
      const d = copperDrills[i];
      if (!isRectAvailable(engine, withFe, d.gx, d.gz, 3, 3)) continue;
      if (!isTileAvailable(engine, withFe, d.eject.gx, d.eject.gz)) continue;
      if (
        !bestCu ||
        Math.hypot(d.eject.gx - (hub.hx + 8), d.eject.gz - hub.hz) <
          Math.hypot(bestCu.eject.gx - (hub.hx + 8), bestCu.eject.gz - hub.hz)
      ) {
        bestCu = d;
      }
    }
    if (!bestCu) continue;

    const blockedAll = new Set(withFe);
    reserveRect(blockedAll, bestCu.gx, bestCu.gz, 3, 3);

    const ironGoal: GridCoord = { gx: hub.hx, gz: hub.hz };
    const copperGoal: GridCoord = { gx: hub.hx + 8, gz: hub.hz };

    // Try routing Iron first then Copper; if blocked, try Copper first then Iron
    let fePath = routeOrthogonalBeltPath(engine, bestFe.eject, ironGoal, blockedAll);
    let cuPath: GridCoord[] | null = null;
    if (fePath) {
      const blockedAfterFe = new Set(blockedAll);
      for (let p = 0; p < fePath.length; p++) {
        blockedAfterFe.add(tileKey(fePath[p].gx, fePath[p].gz));
      }
      cuPath = routeOrthogonalBeltPath(engine, bestCu.eject, copperGoal, blockedAfterFe);
    }

    if (!fePath || !cuPath) {
      const cuFirst = routeOrthogonalBeltPath(engine, bestCu.eject, copperGoal, blockedAll);
      if (cuFirst) {
        const blockedAfterCu = new Set(blockedAll);
        for (let p = 0; p < cuFirst.length; p++) {
          blockedAfterCu.add(tileKey(cuFirst[p].gx, cuFirst[p].gz));
        }
        const feSecond = routeOrthogonalBeltPath(engine, bestFe.eject, ironGoal, blockedAfterCu);
        if (feSecond) {
          fePath = feSecond;
          cuPath = cuFirst;
        }
      }
    }

    if (!fePath || !cuPath) continue;

    const totalCost =
      fePath.length + cuPath.length + Math.hypot(hub.hx + 6, hub.hz + 5) * 0.25;
    if (totalCost < bestLayoutCost) {
      bestLayoutCost = totalCost;
      chosenHub = { gx: hub.hx, gz: hub.hz };
      chosenIronDrill = bestFe;
      chosenCopperDrill = bestCu;
      chosenIronPath = fePath;
      chosenCopperPath = cuPath;
    }
  }

  if (
    !chosenHub ||
    !chosenIronDrill ||
    !chosenCopperDrill ||
    !chosenIronPath ||
    !chosenCopperPath
  ) {
    return {
      ok: false,
      reason:
        'Could not find a clear dry area near the Iron and Copper patches to route starter belts and build the Starter Production Hub.',
    };
  }

  // Final reserved set for choosing clean hand-mining & observation stand tiles
  const allReserved = new Set(baseReserved);
  reserveRect(allReserved, chosenHub.gx, chosenHub.gz, HUB_WIDTH, HUB_HEIGHT);
  reserveRect(allReserved, chosenIronDrill.gx, chosenIronDrill.gz, 3, 3);
  reserveRect(allReserved, chosenCopperDrill.gx, chosenCopperDrill.gz, 3, 3);
  for (let i = 0; i < chosenIronPath.length; i++) {
    allReserved.add(tileKey(chosenIronPath[i].gx, chosenIronPath[i].gz));
  }
  for (let i = 0; i < chosenCopperPath.length; i++) {
    allReserved.add(tileKey(chosenCopperPath[i].gx, chosenCopperPath[i].gz));
  }

  const hx = chosenHub.gx;
  const hz = chosenHub.gz;

  // Split Iron Ore branches inside the hub:
  // Splitter at (hx+1, hz+0, dir=1) splits incoming Iron Ore 50/50:
  //   - Right branch (hx+2, hz+1) -> (hx+3, hz+1) -> (hx+3, hz+2) feeds Furnace #1 at (hx+0, hz+2)
  //   - Left branch  (hx+2, hz+0) -> ... -> (hx+5, hz+0) feeds Furnace #2 at (hx+5, hz+2)
  const ironRightBranchBelt: GridCoord[] = [
    { gx: hx + 2, gz: hz + 1 },
    { gx: hx + 3, gz: hz + 1 },
    { gx: hx + 3, gz: hz + 2 },
  ];
  const ironLeftBranchBelt: GridCoord[] = [
    { gx: hx + 2, gz: hz },
    { gx: hx + 3, gz: hz },
    { gx: hx + 4, gz: hz },
    { gx: hx + 5, gz: hz },
  ];

  // Iron Plate main bus: (hx+0, hz+4) -> ... -> (hx+11, hz+4) with final tile turning South (dir=2) so it never side-loads Copper Cable at (hx+12, hz+4)
  const ironPlateBus: GridCoord[] = [];
  for (let dx = 0; dx <= 11; dx++) {
    ironPlateBus.push({ gx: hx + dx, gz: hz + 4 });
  }

  // Gear distribution belt: (hx+1, hz+9) -> (hx+1, hz+10) -> ... -> (hx+8, hz+10)
  const gearBeltPath: GridCoord[] = [{ gx: hx + 1, gz: hz + 9 }];
  for (let dx = 1; dx <= 8; dx++) {
    gearBeltPath.push({ gx: hx + dx, gz: hz + 10 });
  }

  const patches: Record<StarterResourceType, StarterPatchDiscovery> = {
    iron_ore: {
      resource: 'iron_ore',
      mineTile: pickHandMineTile(engine, oreTiles.iron_ore, allReserved) ?? oreTiles.iron_ore[0],
      drillGx: chosenIronDrill.gx,
      drillGz: chosenIronDrill.gz,
      drillDir: chosenIronDrill.dir,
      ejectTile: chosenIronDrill.eject,
    },
    copper_ore: {
      resource: 'copper_ore',
      mineTile: pickHandMineTile(engine, oreTiles.copper_ore, allReserved) ?? oreTiles.copper_ore[0],
      drillGx: chosenCopperDrill.gx,
      drillGz: chosenCopperDrill.gz,
      drillDir: chosenCopperDrill.dir,
      ejectTile: chosenCopperDrill.eject,
    },
    coal: {
      resource: 'coal',
      mineTile: pickHandMineTile(engine, oreTiles.coal, allReserved) ?? oreTiles.coal[0],
      drillGx: coalOutpost.drillGx,
      drillGz: coalOutpost.drillGz,
      drillDir: coalOutpost.dir,
      ejectTile: coalOutpost.belt,
    },
    stone: {
      resource: 'stone',
      mineTile: pickHandMineTile(engine, oreTiles.stone, allReserved) ?? oreTiles.stone[0],
      drillGx: stoneOutpost.drillGx,
      drillGz: stoneOutpost.drillGz,
      drillDir: stoneOutpost.dir,
      ejectTile: stoneOutpost.belt,
    },
  };

  const outputChests = {
    ironGear: { gx: hx + 10, gz: hz + 10 },
    transportBelt: { gx: hx + 6, gz: hz + 7 },
    inserter: { gx: hx + 8, gz: hz + 9 },
    stoneBrick: stoneOutpost.chest,
  };

  // Pick a clean viewing vantage point south of the hub (outside 3.8m auto-pickup radius of chests)
  const standTile = findDryStandTileNear(engine, allReserved, hx + 5, hz + HUB_HEIGHT + 2);

  const phases: StarterTutorialPhase[] = [
    {
      id: 'hand_mine_bootstrap',
      title: 'Hand-Mine Stone & Iron + First Smelter',
      summary:
        'Mine starter Stone and Iron Ore by hand, pocket-craft your first Electric Foundry, and start smelting Iron Plates.',
      actions: [
        {
          kind: 'hand_mine',
          label: 'Hand-mining Stone for your first Foundry',
          resource: 'stone',
          tile: patches.stone.mineTile,
          amount: 4,
        },
        {
          kind: 'hand_mine',
          label: 'Hand-mining Iron Ore for starter plates',
          resource: 'iron_ore',
          tile: patches.iron_ore.mineTile,
          amount: 10,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Electric Foundry #1',
          machineType: 'furnace',
          gx: hx,
          gz: hz + 2,
          dir: 2,
        },
      ],
    },
    {
      id: 'iron_mining_smelting',
      title: 'Automate Iron Mining & Smelting',
      summary:
        'Pocket-craft an Iron Mining Drill, split the Iron Ore belt across two Electric Foundries, and lay the main Iron Plate bus.',
      actions: [
        {
          kind: 'place_machine',
          label: 'Placing Iron Mining Drill',
          machineType: 'drill',
          gx: chosenIronDrill.gx,
          gz: chosenIronDrill.gz,
          dir: chosenIronDrill.dir,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging Iron Ore Transport Belt line',
          path: chosenIronPath,
          finalDirOverride: 1,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Ore Belt Splitter',
          machineType: 'splitter',
          gx: hx + 1,
          gz: hz,
          dir: 1,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging Iron Ore branch to Foundry #1',
          path: ironRightBranchBelt,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Ore Inserter #1',
          machineType: 'inserter',
          gx: hx + 2,
          gz: hz + 2,
          dir: 3,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging Iron Ore branch to Foundry #2',
          path: ironLeftBranchBelt,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Electric Foundry #2',
          machineType: 'furnace',
          gx: hx + 5,
          gz: hz + 2,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Ore Inserter #2',
          machineType: 'inserter',
          gx: hx + 5,
          gz: hz + 1,
          dir: 2,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging main Iron Plate bus',
          path: ironPlateBus,
          finalDirOverride: 2,
        },
      ],
    },
    {
      id: 'stone_brick_smelter',
      title: 'Stone Mining & Brick Smelting',
      summary:
        'Automate Stone extraction and smelt Stone Bricks into a dedicated Supply Chest.',
      actions: [
        {
          kind: 'place_machine',
          label: 'Placing Stone Mining Drill',
          machineType: 'drill',
          gx: stoneOutpost.drillGx,
          gz: stoneOutpost.drillGz,
          dir: stoneOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Stone feed Belt',
          machineType: 'belt',
          gx: stoneOutpost.belt.gx,
          gz: stoneOutpost.belt.gz,
          dir: stoneOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Stone Furnace Inserter',
          machineType: 'inserter',
          gx: stoneOutpost.inserter.gx,
          gz: stoneOutpost.inserter.gz,
          dir: stoneOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Stone Brick Foundry',
          machineType: 'furnace',
          gx: stoneOutpost.furnace.gx,
          gz: stoneOutpost.furnace.gz,
          dir: stoneOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Stone Brick Supply Chest',
          machineType: 'chest',
          gx: stoneOutpost.chest.gx,
          gz: stoneOutpost.chest.gz,
          dir: stoneOutpost.dir,
        },
      ],
    },
    {
      id: 'copper_mining_smelting',
      title: 'Copper Mining & Smelting',
      summary:
        'Mine Copper Ore, route the Copper belt to the Starter Hub, and start smelting Copper Plates for generators and circuits.',
      actions: [
        {
          kind: 'hand_mine',
          label: 'Hand-mining starter Copper Ore',
          resource: 'copper_ore',
          tile: patches.copper_ore.mineTile,
          amount: 6,
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Mining Drill',
          machineType: 'drill',
          gx: chosenCopperDrill.gx,
          gz: chosenCopperDrill.gz,
          dir: chosenCopperDrill.dir,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging Copper Ore Transport Belt line',
          path: chosenCopperPath,
          finalDirOverride: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Foundry Inserter',
          machineType: 'inserter',
          gx: hx + 8,
          gz: hz + 1,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Electric Foundry',
          machineType: 'furnace',
          gx: hx + 8,
          gz: hz + 2,
          dir: 1,
        },
      ],
    },
    {
      id: 'coal_power_station',
      title: 'Coal Mining & Steam Power',
      summary:
        'Mine Coal and automate a Coal Steam Generator to scale factory power alongside the Landing Pad.',
      actions: [
        {
          kind: 'hand_mine',
          label: 'Hand-mining starter Coal',
          resource: 'coal',
          tile: patches.coal.mineTile,
          amount: 4,
        },
        {
          kind: 'place_machine',
          label: 'Placing Coal Mining Drill',
          machineType: 'drill',
          gx: coalOutpost.drillGx,
          gz: coalOutpost.drillGz,
          dir: coalOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Coal feed Belt',
          machineType: 'belt',
          gx: coalOutpost.belt.gx,
          gz: coalOutpost.belt.gz,
          dir: coalOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Coal Generator Inserter',
          machineType: 'inserter',
          gx: coalOutpost.inserter.gx,
          gz: coalOutpost.inserter.gz,
          dir: coalOutpost.dir,
        },
        {
          kind: 'place_machine',
          label: 'Placing Coal Steam Generator',
          machineType: 'generator',
          gx: coalOutpost.generator.gx,
          gz: coalOutpost.generator.gz,
          dir: coalOutpost.dir,
        },
        {
          kind: 'fuel_generator',
          label: 'Loading Coal to ignite Steam Generator',
          gx: coalOutpost.generator.gx,
          gz: coalOutpost.generator.gz,
          amount: 4,
        },
      ],
    },
    {
      id: 'automate_gears',
      title: 'Automate Iron Gear Wheels',
      summary:
        'Build an Iron Gear Assembler fed from the Iron Plate bus and route Gears down the starter mall.',
      actions: [
        {
          kind: 'place_machine',
          label: 'Placing Iron Gear Assembler',
          machineType: 'assembler',
          gx: hx,
          gz: hz + 6,
          dir: 2,
          recipeId: 'iron_gear',
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Plate -> Gear Inserter',
          machineType: 'inserter',
          gx: hx + 1,
          gz: hz + 5,
          dir: 2,
        },
        {
          kind: 'drag_belt_line',
          label: 'Dragging Iron Gear distribution belt',
          path: gearBeltPath,
        },
        {
          kind: 'place_machine',
          label: 'Placing Gear Chest Inserter',
          machineType: 'inserter',
          gx: hx + 9,
          gz: hz + 10,
          dir: 1,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Gear Supply Chest',
          machineType: 'chest',
          gx: hx + 10,
          gz: hz + 10,
          dir: 1,
        },
      ],
    },
    {
      id: 'automate_belts',
      title: 'Automate Transport Belts',
      summary:
        'Combine Iron Plates and Iron Gears in a second Assembler to stockpile Transport Belts automatically.',
      actions: [
        {
          kind: 'place_machine',
          label: 'Placing Transport Belt Assembler',
          machineType: 'assembler',
          gx: hx + 3,
          gz: hz + 6,
          dir: 1,
          recipeId: 'transport_belt',
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Plate -> Belt Inserter',
          machineType: 'inserter',
          gx: hx + 4,
          gz: hz + 5,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Gear -> Belt Inserter',
          machineType: 'inserter',
          gx: hx + 4,
          gz: hz + 9,
          dir: 0,
        },
        {
          kind: 'place_machine',
          label: 'Placing Transport Belt Supply Chest',
          machineType: 'chest',
          gx: hx + 6,
          gz: hz + 7,
          dir: 1,
        },
      ],
    },
    {
      id: 'automate_inserters',
      title: 'Automate Circuits & Smart Inserters',
      summary:
        'Wire Copper Cables into Electronic Circuits, then feed Circuits, Gears, and Iron Plates into an Inserter Assembler.',
      actions: [
        {
          kind: 'place_machine',
          label: 'Placing Copper Cable Assembler',
          machineType: 'assembler',
          gx: hx + 11,
          gz: hz + 1,
          dir: 2,
          recipeId: 'copper_cable',
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Plate -> Cable Inserter',
          machineType: 'inserter',
          gx: hx + 10,
          gz: hz + 2,
          dir: 1,
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Cable drop Belt',
          machineType: 'belt',
          gx: hx + 12,
          gz: hz + 4,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Electronic Circuit Assembler',
          machineType: 'assembler',
          gx: hx + 11,
          gz: hz + 6,
          dir: 3,
          recipeId: 'electronic_circuit',
        },
        {
          kind: 'place_machine',
          label: 'Placing Copper Cable -> Circuit Inserter',
          machineType: 'inserter',
          gx: hx + 12,
          gz: hz + 5,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Plate -> Circuit Inserter',
          machineType: 'inserter',
          gx: hx + 11,
          gz: hz + 5,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Smart Inserter Assembler',
          machineType: 'assembler',
          gx: hx + 7,
          gz: hz + 6,
          dir: 2,
          recipeId: 'inserter',
        },
        {
          kind: 'place_machine',
          label: 'Placing Circuit -> Inserter Direct Arm',
          machineType: 'inserter',
          gx: hx + 10,
          gz: hz + 7,
          dir: 3,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Plate -> Inserter Arm',
          machineType: 'inserter',
          gx: hx + 8,
          gz: hz + 5,
          dir: 2,
        },
        {
          kind: 'place_machine',
          label: 'Placing Iron Gear -> Inserter Arm',
          machineType: 'inserter',
          gx: hx + 7,
          gz: hz + 9,
          dir: 0,
        },
        {
          kind: 'place_machine',
          label: 'Placing Smart Inserter Supply Chest',
          machineType: 'chest',
          gx: hx + 8,
          gz: hz + 9,
          dir: 2,
        },
      ],
    },
    {
      id: 'verify_live_factory',
      title: 'Starter Factory Online',
      summary:
        'Step back and watch Iron Gears, Transport Belts, Inserters, and Stone Bricks flow into their Supply Chests.',
      actions: [
        {
          kind: 'verify_output',
          label: 'Waiting for Gears, Belts & Inserters to reach Supply Chests',
          standTile,
          chestTiles: outputChests,
        },
      ],
    },
  ];

  return {
    ok: true,
    plan: {
      patches,
      hubOrigin: chosenHub,
      ironFurnaceTiles: [
        { gx: hx, gz: hz + 2 },
        { gx: hx + 5, gz: hz + 2 },
      ],
      copperFurnaceTile: { gx: hx + 8, gz: hz + 2 },
      coalGeneratorTile: coalOutpost.generator,
      stoneFurnaceTile: stoneOutpost.furnace,
      outputChests,
      ironBeltPath: chosenIronPath,
      copperBeltPath: chosenCopperPath,
      phases,
    },
  };
}
