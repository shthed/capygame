// Pure Deterministic Living Bio-World Tutorial Site Planner
// Extracted from CapytorioBioWorldTutorialRunner.ts to separate spatial planning from runtime execution.
// Respects live factory behind-module expansion runways (`behindModuleStrips`) across Workshop, Hive & Miner sites.
//
// STRICT CHUNK BOUNDARY (`feature-capytorio-tutorial-bio`):
//   ZERO runtime imports from `three`, `/rail/`, `/space/`, `/planets/`, or `/bio/render/`.

import {
  CAPYTORIO_TILE_SIZE,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTileInto,
  type MachineFrontEjectCoords,
} from '../../core/CapytorioLogisticsMath';
import { computeTreeBloomPhase } from '../../bio/CapytorioBioHoneySystem';
import type { CapytorioSausageDogState } from '../../dogs/CapytorioDogContracts';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  isLandingPadApron,
  reserveRect,
  tileKey,
  type GridCoord,
} from '../CapytorioTutorialSpatialCore';
import {
  detectLiveFactoryZones,
  doesRectOverlapBehindModuleStrips,
  isCapytorioPlanetaryFluidVent,
  rectsOverlap,
} from '../CapytorioTutorialZonePlanner';
import { attachLiveSpineExclusionsToZoneMap } from '../CapytorioTutorialSpinePlanner';

export const BIO_PHASE_TITLES: readonly string[] = [
  'Starter Bees Build Bio Workshop',
  'Assign Friendly Bandana Dog',
  'Citrus Grove Honey Hive',
  'Tether Sausage-Dog Miner',
];

export const BIO_PHASE_SUMMARIES: readonly string[] = [
  'Queue a real Bio Workshop with Starter Companion Bees and watch them physically assemble it.',
  'Walk to the Friendly Meadow Kennel, leash a rested bandana Sausage Dog, and assign it to staff the workshop.',
  'Place a powered Beehive Beeport beside blooming citrus trees so Forager Bees pollinate oranges and brew Honey.',
  'Leash a second bandana dog onto an Uncommon Electric Mining Drill to ripple-deliver ore onto a Sausage-Dog Belt.',
];

export const STARTER_FRIENDLY_KENNEL_GX = 12;
export const STARTER_FRIENDLY_KENNEL_GZ = 10;
// Matches SAUSAGE_DOG_KENNEL_PROTOTYPE.footprintTiles (4x4) without coupling to `feature-capytorio-dogs`.
export const STARTER_FRIENDLY_KENNEL_FOOTPRINT = 4;

export interface BioPowerCluster {
  substation: GridCoord;
  solars: GridCoord[];
}

export interface BioWorkshopSite {
  gx: number;
  gz: number;
  rimLocalX: number;
  rimLocalZ: number;
  power: BioPowerCluster;
}

export interface BioHiveSite {
  gx: number;
  gz: number;
  power: BioPowerCluster;
  nearbyBloomingTrees: number;
}

export interface BioMinerSite {
  drillGx: number;
  drillGz: number;
  drillDir: CapytorioDirection;
  rimLocalX: number;
  rimLocalZ: number;
  beltTiles: GridCoord[];
  power: BioPowerCluster;
  oreResource: CapytorioItemId;
}

export interface BioTutorialPlan {
  workshop: BioWorkshopSite;
  hive: BioHiveSite;
  miner: BioMinerSite;
}

export type BioPlanResult =
  | { ok: true; plan: BioTutorialPlan }
  | { ok: false; blockedReason: string };

const EJECT_SCRATCH: MachineFrontEjectCoords = {
  targetGx: 0,
  targetGz: 0,
  edgeGx: 0,
  edgeGz: 0,
};

function isSolidOreTile(engine: CapytorioFactoryEngine, gx: number, gz: number): boolean {
  const res = engine.getResourceAt(gx, gz);
  return Boolean(res && !isCapytorioPlanetaryFluidVent(res.resource));
}

function isRectCleanDryOreFree(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  w: number,
  h: number,
  reserved: ReadonlySet<string>
): boolean {
  if (!engine.canFootprintFit(gx, gz, w, h)) return false;
  for (let dz = 0; dz < h; dz++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = gx + dx;
      const tz = gz + dz;
      if (isLandingPadApron(tx, tz)) return false;
      if (reserved.has(tileKey(tx, tz))) return false;
      if (isSolidOreTile(engine, tx, tz)) return false;
    }
  }
  return true;
}

function findExteriorRimPoint(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  forbiddenTiles?: ReadonlySet<string>
): { lx: number; lz: number } | null {
  const centerX = (gx + 1.5) * CAPYTORIO_TILE_SIZE;
  const centerZ = (gz + 1.5) * CAPYTORIO_TILE_SIZE;
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [3, 1],
    [1, 3],
    [2, 3],
    [3, 2],
    [0, 3],
    [3, 0],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const tx = gx + offsets[i][0];
    const tz = gz + offsets[i][1];
    if (forbiddenTiles?.has(tileKey(tx, tz))) continue;
    if (!engine.canFootprintFit(tx, tz, 1, 1)) continue;
    const lx = tx * CAPYTORIO_TILE_SIZE;
    const lz = tz * CAPYTORIO_TILE_SIZE;
    const d = Math.hypot(lx - centerX, lz - centerZ);
    if (d < 4.25) {
      return { lx, lz };
    }
  }
  return null;
}

function planPowerClusterNear(
  engine: CapytorioFactoryEngine,
  anchorGx: number,
  anchorGz: number,
  solarCount: number,
  reserved: Set<string>
): BioPowerCluster | null {
  let sub: GridCoord | null = null;
  for (let r = 2; r <= 8 && !sub; r++) {
    for (let dz = -r; dz <= r && !sub; dz++) {
      for (let dx = -r; dx <= r && !sub; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const sx = anchorGx + dx;
        const sz = anchorGz + dz;
        if (isRectCleanDryOreFree(engine, sx, sz, 2, 2, reserved)) {
          sub = { gx: sx, gz: sz };
        }
      }
    }
  }
  if (!sub) return null;

  const tempReserved = new Set<string>(reserved);
  reserveRect(tempReserved, sub.gx, sub.gz, 2, 2);

  const solars: GridCoord[] = [];
  for (let r = 2; r <= 8 && solars.length < solarCount; r++) {
    for (let dz = -r; dz <= r && solars.length < solarCount; dz++) {
      for (let dx = -r; dx <= r && solars.length < solarCount; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = sub.gx + dx;
        const pz = sub.gz + dz;
        if (Math.abs(px + 1 - (sub.gx + 0.5)) > 8.0 || Math.abs(pz + 1 - (sub.gz + 0.5)) > 8.0) {
          continue;
        }
        if (isRectCleanDryOreFree(engine, px, pz, 3, 3, tempReserved)) {
          solars.push({ gx: px, gz: pz });
          reserveRect(tempReserved, px, pz, 3, 3);
        }
      }
    }
  }
  if (solars.length < 1) return null;

  reserveRect(reserved, sub.gx, sub.gz, 2, 2);
  for (const s of solars) {
    reserveRect(reserved, s.gx, s.gz, 3, 3);
  }
  return { substation: sub, solars };
}

function countForageableCitrusTreesNear(
  engine: CapytorioFactoryEngine,
  beeportGx: number,
  beeportGz: number,
  radiusTiles: number,
  timeSec: number,
  excludedKeys: ReadonlySet<string>
): { totalTrees: number; parityTrees: number; bloomingParityTrees: number } {
  const cx = beeportGx + 2;
  const cz = beeportGz + 2;
  let totalTrees = 0;
  let parityTrees = 0;
  let bloomingParityTrees = 0;
  for (let dz = -radiusTiles; dz <= radiusTiles; dz++) {
    for (let dx = -radiusTiles; dx <= radiusTiles; dx++) {
      if (dx * dx + dz * dz > radiusTiles * radiusTiles) continue;
      const tx = cx + dx;
      const tz = cz + dz;
      if (tx >= beeportGx && tx < beeportGx + 4 && tz >= beeportGz && tz < beeportGz + 4) continue;
      if (excludedKeys.has(tileKey(tx, tz))) continue;
      if (!engine.hasTreeAt(tx, tz)) continue;
      totalTrees++;
      if ((dx & 1) !== 0 && (dz & 1) !== 0) {
        parityTrees++;
        if (computeTreeBloomPhase(tx, tz, timeSec) >= 0.25) {
          bloomingParityTrees++;
        }
      }
    }
  }
  return { totalTrees, parityTrees, bloomingParityTrees };
}

function tryPlanFallbackHiveAt(
  engine: CapytorioFactoryEngine,
  bx: number,
  bz: number,
  reserved: ReadonlySet<string>,
  overlapsSpine?: (gx: number, gz: number, width: number, height: number) => boolean
): BioHiveSite | null {
  if (overlapsSpine?.(bx, bz, 4, 4)) return null;
  if (!isRectCleanDryOreFree(engine, bx, bz, 4, 4, reserved)) return null;
  const counts = countForageableCitrusTreesNear(engine, bx, bz, 28, 0, reserved);
  if (counts.parityTrees < 1) return null;

  const tempRes = new Set<string>(reserved);
  reserveRect(tempRes, bx, bz, 4, 4);
  const power = planPowerClusterNear(engine, bx + 2, bz + 2, 3, tempRes);
  if (!power) return null;
  if (
    overlapsSpine &&
    (overlapsSpine(power.substation.gx, power.substation.gz, 2, 2) ||
      power.solars.some((s) => overlapsSpine(s.gx, s.gz, 3, 3)))
  ) {
    return null;
  }

  const powerExcl = new Set<string>(reserved);
  reserveRect(powerExcl, power.substation.gx, power.substation.gz, 2, 2);
  for (const s of power.solars) reserveRect(powerExcl, s.gx, s.gz, 3, 3);
  const postCounts = countForageableCitrusTreesNear(engine, bx, bz, 28, 0, powerExcl);
  if (postCounts.parityTrees < 1) return null;

  return {
    gx: bx,
    gz: bz,
    power,
    nearbyBloomingTrees: postCounts.bloomingParityTrees,
  };
}

function tryPlanFallbackHiveNearTree(
  engine: CapytorioFactoryEngine,
  treeGx: number,
  treeGz: number,
  reserved: ReadonlySet<string>,
  overlapsSpine?: (gx: number, gz: number, width: number, height: number) => boolean
): BioHiveSite | null {
  let nonBloomingFallback: BioHiveSite | null = null;
  for (let dist = 3; dist <= 15; dist += 2) {
    for (let oz = -dist; oz <= dist; oz += 2) {
      for (let ox = -dist; ox <= dist; ox += 2) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) !== dist) continue;
        const bx = treeGx - 2 + ox;
        const bz = treeGz - 2 + oz;
        const candidate = tryPlanFallbackHiveAt(engine, bx, bz, reserved, overlapsSpine);
        if (!candidate) continue;
        if (candidate.nearbyBloomingTrees >= 1) {
          return candidate;
        }
        if (!nonBloomingFallback) {
          nonBloomingFallback = candidate;
        }
      }
    }
  }
  return nonBloomingFallback;
}

export function planBioWorldTutorialSites(engine: CapytorioFactoryEngine): BioPlanResult {
  const reserved = new Set<string>();
  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const overlapsSpine = (gx: number, gz: number, width: number, height: number): boolean => {
    const rect = { gx, gz, width, height };
    for (let i = 0; i < liveZones.spineCorridorExcludeRects.length; i++) {
      if (rectsOverlap(rect, liveZones.spineCorridorExcludeRects[i])) return true;
    }
    return false;
  };

  // Pre-reserve the Starter Friendly Meadow Kennel at (12, 10) with a 1-tile safety margin
  // plus every already-spawned kennel so neither the Bio Workshop nor any power/hive/miner
  // footprint can ever overlap the kennel spawned on tick 0.
  reserveRect(
    reserved,
    STARTER_FRIENDLY_KENNEL_GX - 1,
    STARTER_FRIENDLY_KENNEL_GZ - 1,
    STARTER_FRIENDLY_KENNEL_FOOTPRINT + 2,
    STARTER_FRIENDLY_KENNEL_FOOTPRINT + 2
  );
  const existingKennels = engine.sausageDogSystem?.getKennels();
  if (existingKennels) {
    for (let i = 0; i < existingKennels.length; i++) {
      const k = existingKennels[i];
      reserveRect(
        reserved,
        k.gx - 1,
        k.gz - 1,
        STARTER_FRIENDLY_KENNEL_FOOTPRINT + 2,
        STARTER_FRIENDLY_KENNEL_FOOTPRINT + 2
      );
    }
  }

  // 1. Plan Phase 0 Bio Workshop (3x3 dry, ore-free site near UFO Landing Pad & Friendly Kennel,
  //    preferring sites clear of behind-module expansion runways and never overlapping the Main Spine)
  let workshop: BioWorkshopSite | null = null;
  let workshopFallback: BioWorkshopSite | null = null;
  for (let r = 6; r <= 28 && !workshop; r++) {
    for (let dz = -r; dz <= r && !workshop; dz++) {
      for (let dx = -r; dx <= r && !workshop; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (r <= 14 && (dx < -2 || dz < -2)) continue;
        if (overlapsSpine(dx, dz, 3, 3)) continue;
        if (!isRectCleanDryOreFree(engine, dx, dz, 3, 3, reserved)) continue;
        const rim = findExteriorRimPoint(engine, dx, dz, reserved);
        if (!rim) continue;
        const tempRes = new Set<string>(reserved);
        reserveRect(tempRes, dx, dz, 3, 3);
        const rimGx = Math.round(rim.lx / CAPYTORIO_TILE_SIZE);
        const rimGz = Math.round(rim.lz / CAPYTORIO_TILE_SIZE);
        tempRes.add(tileKey(rimGx, rimGz));
        const power = planPowerClusterNear(engine, dx + 1, dz + 1, 2, tempRes);
        if (!power) continue;
        const cand: BioWorkshopSite = { gx: dx, gz: dz, rimLocalX: rim.lx, rimLocalZ: rim.lz, power };
        if (
          doesRectOverlapBehindModuleStrips(
            { gx: dx, gz: dz, width: 3, height: 3 },
            liveZones.behindModuleStrips
          )
        ) {
          if (!workshopFallback) workshopFallback = cand;
          continue;
        }
        workshop = cand;
      }
    }
  }
  if (!workshop) workshop = workshopFallback;
  if (!workshop) {
    return {
      ok: false,
      blockedReason: 'No dry ore-free site near the Landing Pad for the Bio Workshop.',
    };
  }
  reserveRect(reserved, workshop.gx, workshop.gz, 3, 3);
  reserved.add(
    tileKey(
      Math.round(workshop.rimLocalX / CAPYTORIO_TILE_SIZE),
      Math.round(workshop.rimLocalZ / CAPYTORIO_TILE_SIZE)
    )
  );
  reserveRect(reserved, workshop.power.substation.gx, workshop.power.substation.gz, 2, 2);
  for (const s of workshop.power.solars) reserveRect(reserved, s.gx, s.gz, 3, 3);

  // 2. Plan Phase 2 Citrus Grove Beehive Beeport (4x4 dry, ore-free site near >= 4 standing citrus trees)
  let bestHive = null as BioHiveSite | null;
  let bestHiveScore = -Infinity;
  let bestHiveBlooming = 0;
  let anyStandingTreesFound = false;

  for (let r = 8; r <= 48; r += 4) {
    for (let dz = -r; dz <= r; dz += 4) {
      for (let dx = -r; dx <= r; dx += 4) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (overlapsSpine(dx, dz, 4, 4)) continue;
        if (!isRectCleanDryOreFree(engine, dx, dz, 4, 4, reserved)) continue;
        const counts = countForageableCitrusTreesNear(engine, dx, dz, 16, 0, reserved);
        if (counts.totalTrees > 0) anyStandingTreesFound = true;
        if (counts.totalTrees < 4 || counts.parityTrees < 2) continue;

        const distFromWorkshop = Math.hypot(dx - workshop.gx, dz - workshop.gz);
        const behindPenalty = doesRectOverlapBehindModuleStrips(
          { gx: dx, gz: dz, width: 4, height: 4 },
          liveZones.behindModuleStrips
        )
          ? 80
          : 0;
        const score =
          counts.bloomingParityTrees * 12 +
          counts.parityTrees * 5 +
          Math.min(counts.totalTrees, 16) * 2 -
          distFromWorkshop * 0.65 -
          behindPenalty;
        if (score <= bestHiveScore) continue;

        const tempRes = new Set<string>(reserved);
        reserveRect(tempRes, dx, dz, 4, 4);
        const power = planPowerClusterNear(engine, dx + 2, dz + 2, 3, tempRes);
        if (!power) continue;

        const powerExcl = new Set<string>(reserved);
        reserveRect(powerExcl, power.substation.gx, power.substation.gz, 2, 2);
        for (const s of power.solars) reserveRect(powerExcl, s.gx, s.gz, 3, 3);
        const postCounts = countForageableCitrusTreesNear(engine, dx, dz, 16, 0, powerExcl);
        if (postCounts.totalTrees < 4 || postCounts.parityTrees < 2) continue;

        bestHiveScore = score;
        bestHiveBlooming = postCounts.bloomingParityTrees;
        bestHive = {
          gx: dx,
          gz: dz,
          power,
          nearbyBloomingTrees: postCounts.bloomingParityTrees,
        };
      }
    }
    if (bestHive !== null && bestHiveBlooming >= 2 && r >= 16) break;
  }

  // Wider fallback check for standing trees on sparse or desert-origin maps
  if (!bestHive) {
    const mapCfg = engine.getMapGenConfig();
    if ((mapCfg.treesFrequency ?? 1) <= 0 || (mapCfg.treesSize ?? 1) <= 0) {
      return {
        ok: false,
        blockedReason: 'No blooming citrus trees found nearby — enable trees in World Gen and retry.',
      };
    }

    if (anyStandingTreesFound) {
      for (let r = 8; r <= 56 && !bestHive; r += 2) {
        for (let dz = -r; dz <= r && !bestHive; dz += 2) {
          for (let dx = -r; dx <= r && !bestHive; dx += 2) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            bestHive = tryPlanFallbackHiveAt(engine, dx, dz, reserved, overlapsSpine);
          }
        }
      }
    }

    if (!bestHive) {
      let anchorsTried = 0;
      const subOffsets: ReadonlyArray<readonly [number, number]> = [
        [0, 0],
        [2, 0],
        [0, 2],
        [2, 2],
      ];
      for (let r = 8; r <= 128 && !bestHive && anchorsTried < 24; r += 4) {
        for (let dz = -r; dz <= r && !bestHive && anchorsTried < 24; dz += 4) {
          for (let dx = -r; dx <= r && !bestHive && anchorsTried < 24; dx += 4) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            let hitTreeX: number | null = null;
            let hitTreeZ: number | null = null;
            for (let oi = 0; oi < subOffsets.length; oi++) {
              const tx = dx + subOffsets[oi][0];
              const tz = dz + subOffsets[oi][1];
              if (engine.hasTreeAt(tx, tz)) {
                hitTreeX = tx;
                hitTreeZ = tz;
                break;
              }
            }
            if (hitTreeX === null || hitTreeZ === null) continue;
            anyStandingTreesFound = true;
            anchorsTried++;
            bestHive = tryPlanFallbackHiveNearTree(engine, hitTreeX, hitTreeZ, reserved, overlapsSpine);
          }
        }
      }
    }
  }
  if (!bestHive) {
    return {
      ok: false,
      blockedReason: 'No blooming citrus trees found nearby — enable trees in World Gen and retry.',
    };
  }

  reserveRect(reserved, bestHive.gx, bestHive.gz, 4, 4);
  reserveRect(reserved, bestHive.power.substation.gx, bestHive.power.substation.gz, 2, 2);
  for (const s of bestHive.power.solars) reserveRect(reserved, s.gx, s.gz, 3, 3);

  // 3. Plan Phase 3 Uncommon Electric Mining Drill (3x3 on iron/copper ore) + 3 ore-free Sausage-Dog Belt tiles
  let miner: BioMinerSite | null = null;
  let minerFallback: BioMinerSite | null = null;
  for (let r = 6; r <= 104 && !miner; r += r > 32 ? 2 : 1) {
    const stride = r > 32 ? 2 : 1;
    for (let dz = -r; dz <= r && !miner; dz += stride) {
      for (let dx = -r; dx <= r && !miner; dx += stride) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const quickCenter = engine.getResourceAt(dx + 1, dz + 1);
        const quickCorner =
          quickCenter && (quickCenter.resource === 'iron_ore' || quickCenter.resource === 'copper_ore')
            ? quickCenter
            : engine.getResourceAt(dx, dz);
        if (
          !quickCorner ||
          (quickCorner.resource !== 'iron_ore' && quickCorner.resource !== 'copper_ore')
        ) {
          continue;
        }
        if (!engine.canFootprintFit(dx, dz, 3, 3)) continue;

        const oreFound: CapytorioItemId | null = quickCorner.resource;
        let blocked = false;
        for (let oz = 0; oz < 3 && !blocked; oz++) {
          for (let ox = 0; ox < 3 && !blocked; ox++) {
            const tx = dx + ox;
            const tz = dz + oz;
            if (isLandingPadApron(tx, tz) || reserved.has(tileKey(tx, tz))) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked || !oreFound) continue;

        for (let dir = 0 as CapytorioDirection; dir < 4 && !miner; dir = (dir + 1) as CapytorioDirection) {
          computeMachineFrontEjectTileInto(dx, dz, 3, 3, dir, EJECT_SCRATCH, false);
          const ddx = CAPYTORIO_DIR_DX[dir];
          const ddz = CAPYTORIO_DIR_DZ[dir];
          const beltTiles: GridCoord[] = [];
          let beltsOk = true;
          for (let k = 0; k < 3; k++) {
            const bx = EJECT_SCRATCH.targetGx + ddx * k;
            const bz = EJECT_SCRATCH.targetGz + ddz * k;
            if (!isRectCleanDryOreFree(engine, bx, bz, 1, 1, reserved)) {
              beltsOk = false;
              break;
            }
            beltTiles.push({ gx: bx, gz: bz });
          }
          if (!beltsOk) continue;

          const tempRes = new Set<string>(reserved);
          reserveRect(tempRes, dx, dz, 3, 3);
          for (const bt of beltTiles) {
            tempRes.add(tileKey(bt.gx, bt.gz));
          }

          const rim = findExteriorRimPoint(engine, dx, dz, tempRes);
          if (!rim) continue;
          const rimGx = Math.round(rim.lx / CAPYTORIO_TILE_SIZE);
          const rimGz = Math.round(rim.lz / CAPYTORIO_TILE_SIZE);
          tempRes.add(tileKey(rimGx, rimGz));

          const power = planPowerClusterNear(engine, dx + 1, dz + 1, 2, tempRes);
          if (!power) continue;

          const cand: BioMinerSite = {
            drillGx: dx,
            drillGz: dz,
            drillDir: dir,
            rimLocalX: rim.lx,
            rimLocalZ: rim.lz,
            beltTiles,
            power,
            oreResource: oreFound,
          };
          if (
            doesRectOverlapBehindModuleStrips(
              { gx: dx, gz: dz, width: 3, height: 3 },
              liveZones.behindModuleStrips
            )
          ) {
            if (!minerFallback) minerFallback = cand;
            continue;
          }
          miner = cand;
        }
      }
    }
  }
  if (!miner) miner = minerFallback;

  if (!miner) {
    return {
      ok: false,
      blockedReason:
        'No dry Iron or Copper ore patch with clear Sausage-Dog Belt space found nearby.',
    };
  }

  return { ok: true, plan: { workshop, hive: bestHive, miner } };
}

export function countSpilledOranges(engine: CapytorioFactoryEngine): number {
  let count = 0;
  for (let i = 0; i < engine.spilledItems.length; i++) {
    if (engine.spilledItems[i].item === 'orange') {
      count++;
    }
  }
  return count;
}

export function countOreOnBeltTiles(
  engine: CapytorioFactoryEngine,
  beltTiles: readonly GridCoord[]
): number {
  let total = 0;
  for (let i = 0; i < beltTiles.length; i++) {
    const bt = beltTiles[i];
    const m = engine.getMachineAt(bt.gx, bt.gz);
    if (!m || m.type !== 'belt') continue;
    for (let j = 0; j < m.beltItems.length; j++) {
      const item = m.beltItems[j].item;
      if (item === 'iron_ore' || item === 'copper_ore') {
        total++;
      }
    }
  }
  return total;
}

export function pickRestedBandanaDog(
  engine: CapytorioFactoryEngine,
  heroLx: number,
  heroLz: number
): CapytorioSausageDogState | null {
  const dogs = engine.sausageDogSystem?.getActiveDogs();
  if (!dogs || dogs.length === 0) return null;

  let bestTamed: CapytorioSausageDogState | null = null;
  let bestTamedDist = Infinity;
  let bestWild: CapytorioSausageDogState | null = null;
  let bestWildDist = Infinity;

  for (let i = 0; i < dogs.length; i++) {
    const d = dogs[i];
    if (
      d.state === 'entering_kennel' ||
      d.state === 'underground' ||
      d.state === 'returning_to_nap' ||
      d.state === 'retreating'
    ) {
      continue;
    }
    const dist = Math.hypot(d.lx - heroLx, d.lz - heroLz);
    if (d.isTamed) {
      if (dist < bestTamedDist) {
        bestTamedDist = dist;
        bestTamed = d;
      }
    } else if (dist < bestWildDist) {
      bestWildDist = dist;
      bestWild = d;
    }
  }
  return bestTamed ?? bestWild;
}
