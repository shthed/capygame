// 4-Phase Living Bio-World Interactive Autopilot Tutorial Runner (`bio_world`)
//   Phase 0: Starter Companion Bees physically build a Bio Workshop (`enqueuePlayerBioBuild`)
//   Phase 1: Tame, leash & assign a Friendly Kennel bandana Sausage Dog to staff the workshop
//   Phase 2: Blooming Citrus Grove Beehive Beeport pollination -> fallen oranges & Honey Fuel
//   Phase 3: Leash & tether a second bandana dog to an Uncommon Electric Mining Drill -> Sausage-Dog Belt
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
import { isCapytorioSausageDogMinerVariant } from '../../bio/CapytorioBioContracts';
import { computeTreeBloomPhase } from '../../bio/CapytorioBioHoneySystem';
import type { CapytorioSausageDogState } from '../../dogs/CapytorioDogContracts';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../../sim/CapytorioFactoryEngine';
import {
  TutorialHeroNavigator,
  TutorialUndoJournal,
  clearTreesForFootprint,
  computeTutorialActionCooldownDt,
  type CapytorioAutopilotRunner,
  type StarterTutorialBioWorldTelemetry,
  type StarterTutorialHost,
  type StarterTutorialSnapshot,
  type StarterTutorialSpeed,
  type StarterTutorialStatus,
  type StarterTutorialTargetBeacon,
  type StarterTutorialWalkTarget,
} from '../CapytorioTutorialRunnerCore';
import {
  isLandingPadApron,
  reserveRect,
  tileKey,
  withTutorialFreeBuild,
  type GridCoord,
} from '../CapytorioTutorialSpatialCore';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';

const BIO_PHASE_TITLES: readonly string[] = [
  'Starter Bees Build Bio Workshop',
  'Assign Friendly Bandana Dog',
  'Citrus Grove Honey Hive',
  'Tether Sausage-Dog Miner',
];

const BIO_PHASE_SUMMARIES: readonly string[] = [
  'Queue a real Bio Workshop with Starter Companion Bees and watch them physically assemble it.',
  'Walk to the Friendly Meadow Kennel, leash a rested bandana Sausage Dog, and assign it to staff the workshop.',
  'Place a powered Beehive Beeport beside blooming citrus trees so Forager Bees pollinate oranges and brew Honey.',
  'Leash a second bandana dog onto an Uncommon Electric Mining Drill to ripple-deliver ore onto a Sausage-Dog Belt.',
];

interface BioPowerCluster {
  substation: GridCoord;
  solars: GridCoord[];
}

interface BioWorkshopSite {
  gx: number;
  gz: number;
  rimLocalX: number;
  rimLocalZ: number;
  power: BioPowerCluster;
}

interface BioHiveSite {
  gx: number;
  gz: number;
  power: BioPowerCluster;
  nearbyBloomingTrees: number;
}

interface BioMinerSite {
  drillGx: number;
  drillGz: number;
  drillDir: CapytorioDirection;
  rimLocalX: number;
  rimLocalZ: number;
  beltTiles: GridCoord[];
  power: BioPowerCluster;
  oreResource: CapytorioItemId;
}

interface BioTutorialPlan {
  workshop: BioWorkshopSite;
  hive: BioHiveSite;
  miner: BioMinerSite;
}

type BioPlanResult =
  | { ok: true; plan: BioTutorialPlan }
  | { ok: false; blockedReason: string };

type BioPhaseStep =
  | 'p0_build_power'
  | 'p0_enqueue_workshop'
  | 'p0_wait_bees'
  | 'p1_wait_kennel_dog'
  | 'p1_walk_to_dog'
  | 'p1_walk_to_workshop'
  | 'p1_wait_gears'
  | 'p2_build_hive'
  | 'p2_wait_pollination'
  | 'p3_build_miner_and_belts'
  | 'p3_walk_to_dog'
  | 'p3_walk_to_drill'
  | 'p3_wait_ore_on_belt'
  | 'done';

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
  // evaluateActionPrompt checks distance < 4.4 m to ((gx + 1.5) * 2.5, (gz + 1.5) * 2.5).
  // East/South exterior tiles `(gx + 3, gz + 1)`, `(gx + 1, gz + 3)`, `(gx + 2, gz + 3)`, `(gx + 3, gz + 2)`
  // lie strictly outside the 3x3 machine footprint at exactly 3.95 m (< 4.4 m).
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
  // Substation has 2x2 footprint and 9-tile supply radius (18x18 area)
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
        // Keep solar panel center inside substation 9-tile supply range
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
  // Mirror CapytorioBioHoneySystem.findNearestBloomingTree's stride-2 sampling parity
  // around center (beeportGx + 2, beeportGz + 2) with odd dx/dz offsets.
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
      // Exclude trees inside the 4x4 beeport footprint itself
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

const STARTER_FRIENDLY_KENNEL_GX = 12;
const STARTER_FRIENDLY_KENNEL_GZ = 10;
// Matches SAUSAGE_DOG_KENNEL_PROTOTYPE.footprintTiles (4x4) without coupling to `feature-capytorio-dogs`.
const STARTER_FRIENDLY_KENNEL_FOOTPRINT = 4;

function tryPlanFallbackHiveAt(
  engine: CapytorioFactoryEngine,
  bx: number,
  bz: number,
  reserved: ReadonlySet<string>
): BioHiveSite | null {
  if (!isRectCleanDryOreFree(engine, bx, bz, 4, 4, reserved)) return null;
  const counts = countForageableCitrusTreesNear(engine, bx, bz, 28, 0, reserved);
  if (counts.parityTrees < 1) return null;

  const tempRes = new Set<string>(reserved);
  reserveRect(tempRes, bx, bz, 4, 4);
  const power = planPowerClusterNear(engine, bx + 2, bz + 2, 3, tempRes);
  if (!power) return null;

  // Re-verify standing citrus trees remain outside the chosen power-cluster footprints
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
  reserved: ReadonlySet<string>
): BioHiveSite | null {
  let nonBloomingFallback: BioHiveSite | null = null;
  // Use odd offsets around (treeGx - 2, treeGz - 2) so the anchor tree itself satisfies
  // CapytorioBioHoneySystem.findNearestBloomingTree's odd-offset stride-2 parity.
  for (let dist = 3; dist <= 15; dist += 2) {
    for (let oz = -dist; oz <= dist; oz += 2) {
      for (let ox = -dist; ox <= dist; ox += 2) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) !== dist) continue;
        const bx = treeGx - 2 + ox;
        const bz = treeGz - 2 + oz;
        const candidate = tryPlanFallbackHiveAt(engine, bx, bz, reserved);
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

function planBioWorldTutorialSites(engine: CapytorioFactoryEngine): BioPlanResult {
  const reserved = new Set<string>();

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

  // 1. Plan Phase 0 Bio Workshop (3x3 dry, ore-free site near UFO Landing Pad & Friendly Kennel)
  let workshop: BioWorkshopSite | null = null;
  for (let r = 6; r <= 28 && !workshop; r++) {
    for (let dz = -r; dz <= r && !workshop; dz++) {
      for (let dx = -r; dx <= r && !workshop; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        // Prefer SE quadrant near the Starter Friendly Kennel (12, 10) on early radii
        if (r <= 14 && (dx < -2 || dz < -2)) continue;
        if (!isRectCleanDryOreFree(engine, dx, dz, 3, 3, reserved)) continue;
        const rim = findExteriorRimPoint(engine, dx, dz, reserved);
        if (!rim) continue;
        const tempRes = new Set<string>(reserved);
        reserveRect(tempRes, dx, dz, 3, 3);
        // Reserve the rim tile so power buildings never block the Capybara's stand point
        const rimGx = Math.round(rim.lx / CAPYTORIO_TILE_SIZE);
        const rimGz = Math.round(rim.lz / CAPYTORIO_TILE_SIZE);
        tempRes.add(tileKey(rimGx, rimGz));
        const power = planPowerClusterNear(engine, dx + 1, dz + 1, 2, tempRes);
        if (!power) continue;
        reserveRect(reserved, dx, dz, 3, 3);
        reserved.add(tileKey(rimGx, rimGz));
        reserveRect(reserved, power.substation.gx, power.substation.gz, 2, 2);
        for (const s of power.solars) reserveRect(reserved, s.gx, s.gz, 3, 3);
        workshop = { gx: dx, gz: dz, rimLocalX: rim.lx, rimLocalZ: rim.lz, power };
      }
    }
  }
  if (!workshop) {
    return {
      ok: false,
      blockedReason: 'No dry ore-free site near the Landing Pad for the Bio Workshop.',
    };
  }

  // 2. Plan Phase 2 Citrus Grove Beehive Beeport (4x4 dry, ore-free site near >= 4 standing citrus trees)
  let bestHive = null as BioHiveSite | null;
  let bestHiveScore = -Infinity;
  let bestHiveBlooming = 0;
  let anyStandingTreesFound = false;

  for (let r = 8; r <= 48; r += 4) {
    for (let dz = -r; dz <= r; dz += 4) {
      for (let dx = -r; dx <= r; dx += 4) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (!isRectCleanDryOreFree(engine, dx, dz, 4, 4, reserved)) continue;
        const counts = countForageableCitrusTreesNear(engine, dx, dz, 16, 0, reserved);
        if (counts.totalTrees > 0) anyStandingTreesFound = true;
        if (counts.totalTrees < 4 || counts.parityTrees < 2) continue;

        const distFromWorkshop = Math.hypot(dx - workshop.gx, dz - workshop.gz);
        const score =
          counts.bloomingParityTrees * 12 +
          counts.parityTrees * 5 +
          Math.min(counts.totalTrees, 16) * 2 -
          distFromWorkshop * 0.65;
        if (score <= bestHiveScore) continue;

        const tempRes = new Set<string>(reserved);
        reserveRect(tempRes, dx, dz, 4, 4);
        const power = planPowerClusterNear(engine, dx + 2, dz + 2, 3, tempRes);
        if (!power) continue;

        // Re-verify enough standing citrus trees remain outside power footprints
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
      // Relax radius to 28 tiles for sparse nearby forests (`r <= 56`)
      for (let r = 8; r <= 56 && !bestHive; r += 2) {
        for (let dz = -r; dz <= r && !bestHive; dz += 2) {
          for (let dx = -r; dx <= r && !bestHive; dx += 2) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            bestHive = tryPlanFallbackHiveAt(engine, dx, dz, reserved);
          }
        }
      }
    }

    // Fast coarse stride-4 outer citrus-grove scan out to r <= 128 (e.g. wide desert/plains starts)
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
            bestHive = tryPlanFallbackHiveNearTree(engine, hitTreeX, hitTreeZ, reserved);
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
  for (let r = 6; r <= 104 && !miner; r += r > 32 ? 2 : 1) {
    const stride = r > 32 ? 2 : 1;
    for (let dz = -r; dz <= r && !miner; dz += stride) {
      for (let dx = -r; dx <= r && !miner; dx += stride) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        // Fast pre-filter: check center or corner ore before full 3x3 footprint validation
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

        let oreFound: CapytorioItemId | null = quickCorner.resource;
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

        // Try all 4 eject directions for 3 consecutive dry, ore-free Sausage-Dog Belt tiles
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

          miner = {
            drillGx: dx,
            drillGz: dz,
            drillDir: dir,
            rimLocalX: rim.lx,
            rimLocalZ: rim.lz,
            beltTiles,
            power,
            oreResource: oreFound,
          };
        }
      }
    }
  }

  if (!miner) {
    return {
      ok: false,
      blockedReason:
        'No dry Iron or Copper ore patch with clear Sausage-Dog Belt space found nearby.',
    };
  }

  return { ok: true, plan: { workshop, hive: bestHive, miner } };
}

function countSpilledOranges(engine: CapytorioFactoryEngine): number {
  let count = 0;
  for (let i = 0; i < engine.spilledItems.length; i++) {
    if (engine.spilledItems[i].item === 'orange') {
      count++;
    }
  }
  return count;
}

function countOreOnBeltTiles(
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

function pickRestedBandanaDog(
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

export class CapytorioBioWorldTutorialRunner implements CapytorioAutopilotRunner {
  private readonly engine: CapytorioFactoryEngine;
  private readonly host: StarterTutorialHost;
  private readonly navigator: TutorialHeroNavigator;
  private readonly undoJournal: TutorialUndoJournal;

  private readonly heroPosScratch = { x: 0, z: 0 };
  private readonly directWalkTargetScratch: StarterTutorialWalkTarget = {
    localX: 0,
    localZ: 0,
    arriveRadius: 1.5,
    remainingMeters: 0,
  };
  private hasDirectWalkTarget = false;

  private status: StarterTutorialStatus = 'idle';
  private speed: StarterTutorialSpeed = 1;
  private phaseIndex = 0;
  private step: BioPhaseStep = 'p0_build_power';
  private actionCooldownSec = 0;
  private phaseWaitElapsedSec = 0;
  private actionDetail = '';
  private actionThought = '';
  private blockedReason: string | null = null;
  private targetBeacon: StarterTutorialTargetBeacon | null = null;
  private machinesPlaced = 0;

  private plan: BioTutorialPlan | null = null;
  private savedPeacefulSausageDogs: boolean | null = null;

  private beeJobsCompleted = 0;
  private workshopId: number | null = null;
  private beeportId: number | null = null;
  private drillId: number | null = null;
  private targetDogId: number | null = null;
  private baselineHoney = 35;
  private baselineOranges = 0;
  private peakPollinatedOranges = 0;
  private peakBeltOreCount = 0;

  constructor(engine: CapytorioFactoryEngine, host: StarterTutorialHost) {
    this.engine = engine;
    this.host = host;
    this.navigator = new TutorialHeroNavigator(engine, host);
    this.undoJournal = new TutorialUndoJournal(engine);
  }

  public start(): StarterTutorialSnapshot {
    this.navigator.reset();
    this.undoJournal.reset();
    this.releaseHeroLeashSafely();
    this.hasDirectWalkTarget = false;
    this.phaseIndex = 0;
    this.step = 'p0_build_power';
    this.actionCooldownSec = 0;
    this.phaseWaitElapsedSec = 0;
    this.blockedReason = null;
    this.targetBeacon = null;
    this.machinesPlaced = 0;
    this.beeJobsCompleted = 0;
    this.workshopId = null;
    this.beeportId = null;
    this.drillId = null;
    this.targetDogId = null;
    this.baselineHoney = 35;
    this.baselineOranges = 0;
    this.peakPollinatedOranges = 0;
    this.peakBeltOreCount = 0;
    this.plan = null;

    if (this.engine.surfaceId !== 'capys_world') {
      this.status = 'blocked';
      this.blockedReason =
        'Living Bio-World Tutorial runs on Capys World — return to Capys World and retry.';
      this.actionDetail = this.blockedReason;
      this.actionThought =
        'Starter Companion Bees, Friendly Meadow Kennels, and blooming citrus groves are native to Capys World.';
      this.engine.bioTutorialActive = false;
      this.restorePeacefulMode(true);
      this.emitSnapshot();
      return this.getSnapshot();
    }

    if (!this.engine.sausageDogSystem) {
      this.status = 'blocked';
      this.blockedReason =
        'Living Bio-World Tutorial requires the Meadow Sausage Dog system to be attached.';
      this.actionDetail = this.blockedReason;
      this.actionThought =
        'Friendly Kennel bandana dogs staff Bio Workshops and tether onto Uncommon drills.';
      this.engine.bioTutorialActive = false;
      this.restorePeacefulMode(true);
      this.emitSnapshot();
      return this.getSnapshot();
    }

    const planned = planBioWorldTutorialSites(this.engine);
    if (!planned.ok) {
      this.status = 'blocked';
      this.blockedReason = planned.blockedReason;
      this.actionDetail = planned.blockedReason;
      this.actionThought =
        'Every Bio-World tutorial site avoids water, cliffs, the Landing Pad apron, and solid ore patches.';
      this.engine.bioTutorialActive = false;
      this.restorePeacefulMode(true);
      this.emitSnapshot();
      return this.getSnapshot();
    }
    this.plan = planned.plan;

    // Preserve peaceful mode state once so double start() never clobbers the player's setting
    if (this.savedPeacefulSausageDogs === null) {
      this.savedPeacefulSausageDogs = this.engine.peacefulSausageDogs;
    }
    if (this.savedPeacefulSausageDogs) {
      this.engine.setPeacefulSausageDogs(false);
    }

    // Activate Living Bio-World features and opt-in bioTutorialActiveFlag (keeps dogs/bees awake!)
    this.engine.applyBioWorldSettings({
      visualTheme: 'bio',
      beeConstruction: true,
      dogWorkShifts: true,
      honeyFuel: true,
      dogLeashMining: true,
      rippleOrePhysics: true,
      deepDigQuality: true,
    });
    this.engine.tutorialSausageDogPause = false;
    this.engine.bioTutorialActive = true;

    this.status = 'running';
    this.actionDetail = 'Place Heliotrope Sunflowers & Mushroom Substation for the Bio Workshop';
    this.actionThought =
      'Powering the Bio Workshop first lets Starter Companion Bees assemble it ready for a bandana dog shift.';
    this.targetBeacon = {
      gx: this.plan.workshop.gx,
      gz: this.plan.workshop.gz,
      kind: 'build',
    };
    this.host.onPhaseAdvanced?.(0, BIO_PHASE_TITLES[0]);
    this.emitSnapshot();
    return this.getSnapshot();
  }

  public tick(dtSeconds: number): StarterTutorialSnapshot {
    if (this.status !== 'running' || !this.plan) {
      return this.getSnapshot();
    }
    const safeDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.25) : 0.05;
    this.actionCooldownSec = Math.max(
      0,
      this.actionCooldownSec - computeTutorialActionCooldownDt(safeDt, this.speed)
    );
    if (this.actionCooldownSec > 0) {
      return this.getSnapshot();
    }

    switch (this.step) {
      case 'p0_build_power':
        this.stepPhase0BuildPower();
        break;
      case 'p0_enqueue_workshop':
        this.stepPhase0EnqueueWorkshop();
        break;
      case 'p0_wait_bees':
        this.stepPhase0WaitBees(safeDt);
        break;
      case 'p1_wait_kennel_dog':
        this.stepPhase1WaitKennelDog(safeDt);
        break;
      case 'p1_walk_to_dog':
        this.stepWalkAndLeashDog('p1_walk_to_workshop', 1, safeDt);
        break;
      case 'p1_walk_to_workshop':
        this.stepPhase1WalkAndAssignWorkshop();
        break;
      case 'p1_wait_gears':
        this.stepPhase1WaitGears(safeDt);
        break;
      case 'p2_build_hive':
        this.stepPhase2BuildHive();
        break;
      case 'p2_wait_pollination':
        this.stepPhase2WaitPollination(safeDt);
        break;
      case 'p3_build_miner_and_belts':
        this.stepPhase3BuildMinerAndBelts();
        break;
      case 'p3_walk_to_dog':
        this.stepWalkAndLeashDog('p3_walk_to_drill', 3, safeDt);
        break;
      case 'p3_walk_to_drill':
        this.stepPhase3WalkAndTetherDrill();
        break;
      case 'p3_wait_ore_on_belt':
        this.stepPhase3WaitOreOnBelt(safeDt);
        break;
      case 'done':
        break;
    }

    this.emitSnapshot();
    return this.getSnapshot();
  }

  private setDirectWalkTarget(localX: number, localZ: number, arriveRadius: number): void {
    this.host.getHeroLocalPos(this.heroPosScratch);
    const rem = Math.hypot(localX - this.heroPosScratch.x, localZ - this.heroPosScratch.z);
    this.directWalkTargetScratch.localX = localX;
    this.directWalkTargetScratch.localZ = localZ;
    this.directWalkTargetScratch.arriveRadius = arriveRadius;
    this.directWalkTargetScratch.remainingMeters = rem;
    this.hasDirectWalkTarget = true;
    this.navigator.reset();
  }

  private clearDirectWalkTarget(): void {
    this.hasDirectWalkTarget = false;
  }

  private restorePeacefulMode(clearSaved: boolean): void {
    if (this.savedPeacefulSausageDogs !== null) {
      if (this.savedPeacefulSausageDogs) {
        this.engine.setPeacefulSausageDogs(true);
      }
      if (clearSaved) {
        this.savedPeacefulSausageDogs = null;
      }
    }
  }

  private failBlocked(reason: string): void {
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.releaseHeroLeashSafely();
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(false);
    this.status = 'blocked';
    this.blockedReason = reason;
    this.actionDetail = reason;
  }

  private placePowerCluster(cluster: BioPowerCluster, label: string, phaseIdx: number): void {
    let anyMissing = !this.engine.getMachineAt(cluster.substation.gx, cluster.substation.gz);
    if (!anyMissing) {
      for (const s of cluster.solars) {
        if (!this.engine.getMachineAt(s.gx, s.gz)) {
          anyMissing = true;
          break;
        }
      }
    }
    if (!anyMissing) return;

    this.undoJournal.beginActionBatch();
    withTutorialFreeBuild(this.engine, () => {
      clearTreesForFootprint(this.engine, cluster.substation.gx, cluster.substation.gz, 2, 2);
      const subRes = this.engine.placeMachine(
        'substation',
        cluster.substation.gx,
        cluster.substation.gz,
        0
      );
      if (subRes.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(
          cluster.substation.gx,
          cluster.substation.gz,
          subRes.machine?.type ?? 'generator'
        );
      }
      for (const s of cluster.solars) {
        clearTreesForFootprint(this.engine, s.gx, s.gz, 3, 3);
        const solRes = this.engine.placeMachine('solar_panel', s.gx, s.gz, 0);
        if (solRes.ok) {
          this.machinesPlaced++;
          this.host.onMachinePlaced?.(s.gx, s.gz, 'generator');
        }
      }
    });
    this.undoJournal.commitCompletedStep(phaseIdx, phaseIdx * 10, label);
  }

  private stepPhase0BuildPower(): void {
    const ws = this.plan!.workshop;
    this.targetBeacon = { gx: ws.power.substation.gx, gz: ws.power.substation.gz, kind: 'build' };
    if (this.speed < 4) {
      if (!this.navigator.ensureHeroNear(ws.power.substation.gx, ws.power.substation.gz, 10)) {
        return;
      }
    }
    this.placePowerCluster(ws.power, 'Place Workshop Solar & Substation', 0);
    this.step = 'p0_enqueue_workshop';
    this.actionDetail = 'Queue Bio Workshop for 4 Starter Companion Bees';
    this.actionThought =
      'Starter Companion Bees physically carry timber and assemble queued Bio buildings around your Capybara.';
    this.targetBeacon = { gx: ws.gx, gz: ws.gz, kind: 'build' };
    this.actionCooldownSec = this.speed >= 4 ? 0 : 0.08;
  }

  private stepPhase0EnqueueWorkshop(): void {
    const ws = this.plan!.workshop;
    this.targetBeacon = { gx: ws.gx, gz: ws.gz, kind: 'build' };
    if (this.speed < 4) {
      if (
        !this.navigator.ensureHeroNear(ws.gx, ws.gz, 6, undefined, {
          gx: ws.gx,
          gz: ws.gz,
          w: 3,
          h: 3,
          isSolid: true,
        })
      ) {
        return;
      }
    }
    clearTreesForFootprint(this.engine, ws.gx, ws.gz, 3, 3);
    this.undoJournal.beginActionBatch();
    const res = withTutorialFreeBuild(this.engine, () =>
      this.engine.enqueuePlayerBioBuild('assembling_machine_1', ws.gx, ws.gz, 0, 'iron_gear_wheel')
    );
    if (!res.ok) {
      this.failBlocked(res.reason ?? 'Could not enqueue Bio Workshop for Starter Bees.');
      return;
    }
    this.undoJournal.commitCompletedStep(0, 1, 'Enqueue Bio Workshop');
    this.phaseWaitElapsedSec = 0;
    this.step = 'p0_wait_bees';
    this.actionDetail = 'Starter Companion Bees assembling Bio Workshop...';
    this.actionThought =
      'Watch the 4 companion bees swarm the blueprint site — no manual instant-plop required!';
  }

  private stepPhase0WaitBees(safeDt: number): void {
    const ws = this.plan!.workshop;
    this.phaseWaitElapsedSec += safeDt;
    const built = this.engine.getMachineAt(ws.gx, ws.gz);
    const activeJob = this.engine.bioBeeConstructionSystem.findJobAtTile(ws.gx, ws.gz);
    if (built && built.variantItemId === 'assembling_machine_1' && activeJob === null) {
      this.beeJobsCompleted++;
      this.machinesPlaced++;
      this.workshopId = built.id;
      this.host.onMachinePlaced?.(ws.gx, ws.gz, 'assembler');
      // Seed iron_plate so the Bio Workshop crafts immediately once a bandana dog staffs it
      built.inputBuffer.iron_plate = Math.max(built.inputBuffer.iron_plate ?? 0, 12);
      built._simAwake = true;

      this.phaseIndex = 1;
      this.phaseWaitElapsedSec = 0;
      this.step = 'p1_wait_kennel_dog';
      this.actionDetail = 'Locate a rested Friendly Kennel bandana dog';
      this.actionThought =
        'Bio Workshops run via symbiotic Sausage Dog work shifts — walk near a Friendly Kennel dog to leash it.';
      this.host.onPhaseAdvanced?.(1, BIO_PHASE_TITLES[1]);
      return;
    }
    if (this.phaseWaitElapsedSec > 20) {
      this.failBlocked('Starter Companion Bees could not finish the Bio Workshop in time.');
    }
  }

  private ensureFriendlyKennelDogAvailable(): CapytorioSausageDogState | null {
    this.host.getHeroLocalPos(this.heroPosScratch);
    let dog = pickRestedBandanaDog(this.engine, this.heroPosScratch.x, this.heroPosScratch.z);
    if (dog) return dog;

    // Fallback if starterKennelSpawned was already set on a cleared save or all 5 dogs are busy
    const kennels = this.engine.sausageDogSystem?.getKennels() ?? [];
    const hasFriendly = kennels.some((k) => k.isFriendlyShiftKennel);
    if (!hasFriendly || this.phaseWaitElapsedSec > 0.4) {
      this.engine.sausageDogSystem?.spawnStarterFriendlyKennel?.(
        STARTER_FRIENDLY_KENNEL_GX,
        STARTER_FRIENDLY_KENNEL_GZ,
        5
      );
      dog = pickRestedBandanaDog(this.engine, this.heroPosScratch.x, this.heroPosScratch.z);
    }
    return dog;
  }

  private stepPhase1WaitKennelDog(safeDt: number): void {
    this.phaseWaitElapsedSec += safeDt;
    const dog = this.ensureFriendlyKennelDogAvailable();
    if (!dog) {
      if (this.phaseWaitElapsedSec > 10) {
        this.failBlocked('No Friendly Kennel bandana Sausage Dogs spawned nearby.');
      }
      return;
    }
    this.targetDogId = dog.id;
    this.phaseWaitElapsedSec = 0;
    this.step = 'p1_walk_to_dog';
    this.actionDetail = 'Walk to a Friendly Kennel bandana dog and leash it';
    this.actionThought =
      'Friendly Meadow Kennel dogs wear bright bandanas and love working Bio Workshop shifts.';
    this.targetBeacon = {
      gx: Math.round(dog.lx / CAPYTORIO_TILE_SIZE),
      gz: Math.round(dog.lz / CAPYTORIO_TILE_SIZE),
      kind: 'build',
    };
  }

  private stepWalkAndLeashDog(nextStep: BioPhaseStep, phaseIdx: number, safeDt: number): void {
    if (this.engine.bioDogMinerSystem.heroLeashedDog) {
      this.clearDirectWalkTarget();
      this.step = nextStep;
      this.phaseWaitElapsedSec = 0;
      return;
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    const activeDogs = this.engine.sausageDogSystem?.getActiveDogs() ?? [];
    let dog: CapytorioSausageDogState | null = null;
    if (this.targetDogId !== null) {
      for (let i = 0; i < activeDogs.length; i++) {
        const d = activeDogs[i];
        if (
          d.id === this.targetDogId &&
          d.state !== 'entering_kennel' &&
          d.state !== 'underground' &&
          d.state !== 'returning_to_nap' &&
          d.state !== 'retreating'
        ) {
          dog = d;
          break;
        }
      }
    }
    if (!dog) {
      this.phaseWaitElapsedSec += safeDt;
      dog = this.ensureFriendlyKennelDogAvailable();
      this.targetDogId = dog ? dog.id : null;
    }
    if (!dog) {
      if (this.phaseWaitElapsedSec > 10) {
        this.failBlocked('No Friendly Kennel bandana Sausage Dogs spawned nearby.');
      }
      return;
    }
    this.phaseWaitElapsedSec = 0;

    const dist = Math.hypot(dog.lx - this.heroPosScratch.x, dog.lz - this.heroPosScratch.z);
    this.targetBeacon = {
      gx: Math.round(dog.lx / CAPYTORIO_TILE_SIZE),
      gz: Math.round(dog.lz / CAPYTORIO_TILE_SIZE),
      kind: 'build',
    };

    if (dist > 2.6) {
      this.setDirectWalkTarget(dog.lx, dog.lz, 1.8);
      return;
    }

    // Hero is well inside evaluateActionPrompt's 3.8 m leash radius!
    this.clearDirectWalkTarget();
    this.engine.sausageDogSystem?.tameDogById?.(dog.id);
    this.engine.setHeroRuntimeState(this.heroPosScratch.x, this.heroPosScratch.z);
    const res = this.engine.executeActiveBioAction();
    if (res.ok && res.actionKind === 'leash_dog' && this.engine.bioDogMinerSystem.heroLeashedDog) {
      this.step = nextStep;
      this.phaseWaitElapsedSec = 0;
      if (phaseIdx === 1) {
        const ws = this.plan!.workshop;
        this.actionDetail = 'Lead bandana dog to Bio Workshop and assign work shift';
        this.actionThought =
          'Walking up to a vacant Bio Workshop with a leashed dog lets you assign it with [E].';
        this.targetBeacon = { gx: ws.gx + 1, gz: ws.gz + 1, kind: 'build' };
      } else {
        const mn = this.plan!.miner;
        this.actionDetail = 'Lead bandana dog to Uncommon Drill and tether Sausage-Dog Miner';
        this.actionThought =
          'Quality (Uncommon+) mining drills unlock tethered Sausage-Dog Miners that ripple ore up their backs onto belts.';
        this.targetBeacon = { gx: mn.drillGx + 1, gz: mn.drillGz + 1, kind: 'build' };
      }
    }
  }

  private stepPhase1WalkAndAssignWorkshop(): void {
    const ws = this.plan!.workshop;
    const workshop = this.getWorkshopMachine();
    if (!workshop) {
      this.failBlocked('Bio Workshop was removed before dog assignment completed.');
      return;
    }

    // If a Friendly Kennel dog already auto-staffed this workshop, release leash cleanly and advance!
    if (this.engine.bioDogMinerSystem.getAssignment(workshop.id)) {
      this.clearDirectWalkTarget();
      this.releaseHeroLeashSafely();
      workshop.inputBuffer.iron_plate = Math.max(workshop.inputBuffer.iron_plate ?? 0, 12);
      workshop._simAwake = true;
      this.step = 'p1_wait_gears';
      this.phaseWaitElapsedSec = 0;
      this.actionDetail = 'Bandana dog crafting Iron Gears at the Bio Workshop...';
      return;
    }

    if (!this.engine.bioDogMinerSystem.heroLeashedDog) {
      this.step = 'p1_walk_to_dog';
      return;
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    const centerX = (ws.gx + 1.5) * CAPYTORIO_TILE_SIZE;
    const centerZ = (ws.gz + 1.5) * CAPYTORIO_TILE_SIZE;
    const distToCenter = Math.hypot(
      centerX - this.heroPosScratch.x,
      centerZ - this.heroPosScratch.z
    );
    this.targetBeacon = { gx: ws.gx + 1, gz: ws.gz + 1, kind: 'build' };

    if (distToCenter >= 4.15) {
      this.setDirectWalkTarget(ws.rimLocalX, ws.rimLocalZ, 0.75);
      return;
    }

    this.clearDirectWalkTarget();
    this.engine.setHeroRuntimeState(this.heroPosScratch.x, this.heroPosScratch.z);
    const res = this.engine.executeActiveBioAction();
    if (res.ok && res.actionKind === 'assign_dog') {
      workshop.inputBuffer.iron_plate = Math.max(workshop.inputBuffer.iron_plate ?? 0, 12);
      workshop._simAwake = true;
      this.step = 'p1_wait_gears';
      this.phaseWaitElapsedSec = 0;
      this.actionDetail = 'Bandana dog crafting Iron Gears at the Bio Workshop...';
      this.actionThought =
        'With a bandana dog on shift and power supplied, the Bio Workshop physically produces Iron Gears.';
    }
  }

  private stepPhase1WaitGears(safeDt: number): void {
    this.phaseWaitElapsedSec += safeDt;
    const workshop = this.getWorkshopMachine();
    if (!workshop) {
      this.failBlocked('Bio Workshop was removed during gear verification.');
      return;
    }
    const assignment = this.engine.bioDogMinerSystem.getAssignment(workshop.id);
    if (!assignment) {
      this.step = 'p1_wait_kennel_dog';
      this.phaseWaitElapsedSec = 0;
      return;
    }
    const gears = Math.floor(workshop.outputBuffer.iron_gear_wheel ?? 0);
    if (gears >= 2) {
      this.phaseIndex = 2;
      this.phaseWaitElapsedSec = 0;
      this.step = 'p2_build_hive';
      this.actionDetail = 'Build Beehive Beeport beside blooming citrus trees';
      this.actionThought =
        'Idle Forager Bees fly out to blooming citrus groves, pollinate fallen oranges, and return nectar to brew Honey Fuel.';
      this.targetBeacon = { gx: this.plan!.hive.gx, gz: this.plan!.hive.gz, kind: 'build' };
      this.host.onPhaseAdvanced?.(2, BIO_PHASE_TITLES[2]);
      return;
    }
    if (this.phaseWaitElapsedSec > 25) {
      this.failBlocked('Staffed Bio Workshop did not produce Iron Gears in time.');
    }
  }

  private stepPhase2BuildHive(): void {
    const hive = this.plan!.hive;
    this.targetBeacon = { gx: hive.gx, gz: hive.gz, kind: 'build' };
    if (this.speed < 4) {
      if (
        !this.navigator.ensureHeroNear(hive.gx, hive.gz, 10, undefined, {
          gx: hive.gx,
          gz: hive.gz,
          w: 4,
          h: 4,
          isSolid: true,
        })
      ) {
        return;
      }
    }

    this.placePowerCluster(hive.power, 'Place Beeport Solar & Substation', 2);

    this.undoJournal.beginActionBatch();
    clearTreesForFootprint(this.engine, hive.gx, hive.gz, 4, 4);
    const placeRes = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine('beeport', hive.gx, hive.gz, 0)
    );
    if (!placeRes.ok) {
      this.failBlocked(placeRes.reason ?? 'Could not place Beehive Beeport beside citrus grove.');
      return;
    }
    const bp = placeRes.machine ?? this.engine.getMachineAt(hive.gx, hive.gz);
    if (!bp) {
      this.failBlocked('Beehive Beeport missing after placement.');
      return;
    }
    this.machinesPlaced++;
    this.beeportId = bp.id;
    this.host.onMachinePlaced?.(hive.gx, hive.gz, bp.type);

    withTutorialFreeBuild(this.engine, () => {
      this.engine.depositPocketItemToChest(bp.gx, bp.gz, 'forager_bee', 6);
    });
    bp._simAwake = true;
    this.undoJournal.commitCompletedStep(2, 21, 'Place Beehive Beeport & Forager Bees');

    const hiveState = this.engine.bioHoneySystem.getOrCreateHiveState(bp.id, bp.quality);
    this.baselineHoney = hiveState.honeyLevel;
    this.baselineOranges = countSpilledOranges(this.engine);
    this.peakPollinatedOranges = 0;

    this.phaseWaitElapsedSec = 0;
    this.step = 'p2_wait_pollination';
    this.actionDetail = 'Forager Bees pollinating citrus blossoms & brewing Honey...';
    this.actionThought =
      'Every 2 pollination visits drop a ripe orange while nectar converts into golden Honey inside the Beeport.';
  }

  private stepPhase2WaitPollination(safeDt: number): void {
    this.phaseWaitElapsedSec += safeDt;
    const bp = this.getBeeportMachine();
    if (!bp) {
      this.failBlocked('Beehive Beeport was removed during pollination verification.');
      return;
    }

    const hiveState = this.engine.bioHoneySystem.getOrCreateHiveState(bp.id, bp.quality);
    const currentOranges = countSpilledOranges(this.engine);
    const newOranges = Math.max(0, currentOranges - this.baselineOranges);
    if (newOranges > this.peakPollinatedOranges) {
      this.peakPollinatedOranges = newOranges;
    }

    if (hiveState.honeyLevel >= this.baselineHoney + 2.0 && currentOranges > this.baselineOranges) {
      this.phaseIndex = 3;
      this.phaseWaitElapsedSec = 0;
      this.step = 'p3_build_miner_and_belts';
      this.actionDetail = 'Place Uncommon Electric Mining Drill & Sausage-Dog Belt on ore';
      this.actionThought =
        'Uncommon (or higher quality) drills let you tether a Sausage-Dog Miner whose dorsal ripple carries ore onto the belt.';
      this.targetBeacon = {
        gx: this.plan!.miner.drillGx,
        gz: this.plan!.miner.drillGz,
        kind: 'build',
      };
      this.host.onPhaseAdvanced?.(3, BIO_PHASE_TITLES[3]);
      return;
    }

    if (this.phaseWaitElapsedSec > 45) {
      this.failBlocked('Forager Bees did not complete citrus pollination and Honey brewing in time.');
    }
  }

  private stepPhase3BuildMinerAndBelts(): void {
    const mn = this.plan!.miner;
    this.targetBeacon = { gx: mn.drillGx, gz: mn.drillGz, kind: 'build' };
    if (this.speed < 4) {
      if (
        !this.navigator.ensureHeroNear(mn.drillGx, mn.drillGz, 10, undefined, {
          gx: mn.drillGx,
          gz: mn.drillGz,
          w: 3,
          h: 3,
          isSolid: true,
        })
      ) {
        return;
      }
    }

    this.placePowerCluster(mn.power, 'Place Miner Solar & Substation', 3);

    this.undoJournal.beginActionBatch();
    clearTreesForFootprint(this.engine, mn.drillGx, mn.drillGz, 3, 3);
    const drillRes = withTutorialFreeBuild(this.engine, () =>
      this.engine.placeMachine(
        'electric_mining_drill',
        mn.drillGx,
        mn.drillGz,
        mn.drillDir,
        undefined,
        false,
        'uncommon'
      )
    );
    if (!drillRes.ok) {
      this.failBlocked(drillRes.reason ?? 'Could not place Uncommon Electric Mining Drill.');
      return;
    }
    const drill = drillRes.machine ?? this.engine.getMachineAt(mn.drillGx, mn.drillGz);
    if (!drill || !isCapytorioSausageDogMinerVariant(drill.variantItemId, drill.quality)) {
      this.failBlocked('Placed drill is not a valid Sausage-Dog Miner variant.');
      return;
    }
    this.machinesPlaced++;
    this.drillId = drill.id;
    this.host.onMachinePlaced?.(mn.drillGx, mn.drillGz, 'drill');

    for (const bt of mn.beltTiles) {
      clearTreesForFootprint(this.engine, bt.gx, bt.gz, 1, 1);
      const beltRes = withTutorialFreeBuild(this.engine, () =>
        this.engine.placeMachine('transport_belt', bt.gx, bt.gz, mn.drillDir)
      );
      if (beltRes.ok) {
        this.machinesPlaced++;
        this.host.onMachinePlaced?.(bt.gx, bt.gz, 'belt');
      }
    }
    this.undoJournal.commitCompletedStep(3, 31, 'Place Uncommon Drill & Sausage-Dog Belt');

    this.targetDogId = null;
    this.phaseWaitElapsedSec = 0;
    this.step = 'p3_walk_to_dog';
    this.actionDetail = 'Walk to a second Friendly Kennel bandana dog and leash it';
    this.actionThought =
      'Each vacant Bio Workshop or Uncommon Drill pairs with its own rested bandana Sausage Dog.';
  }

  private stepPhase3WalkAndTetherDrill(): void {
    const mn = this.plan!.miner;
    const drill = this.getDrillMachine();
    if (!drill) {
      this.failBlocked('Uncommon Electric Mining Drill was removed before tethering.');
      return;
    }

    const existingAssign = this.engine.bioDogMinerSystem.getAssignment(drill.id);
    if (existingAssign && existingAssign.isMiner) {
      this.clearDirectWalkTarget();
      this.releaseHeroLeashSafely();
      drill._simAwake = true;
      this.step = 'p3_wait_ore_on_belt';
      this.phaseWaitElapsedSec = 0;
      this.actionDetail = 'Tethered Sausage-Dog Miner excavating ore onto Sausage-Dog Belt...';
      return;
    }

    if (!this.engine.bioDogMinerSystem.heroLeashedDog) {
      this.step = 'p3_walk_to_dog';
      return;
    }

    this.host.getHeroLocalPos(this.heroPosScratch);
    const centerX = (mn.drillGx + 1.5) * CAPYTORIO_TILE_SIZE;
    const centerZ = (mn.drillGz + 1.5) * CAPYTORIO_TILE_SIZE;
    const distToCenter = Math.hypot(
      centerX - this.heroPosScratch.x,
      centerZ - this.heroPosScratch.z
    );
    this.targetBeacon = { gx: mn.drillGx + 1, gz: mn.drillGz + 1, kind: 'build' };

    if (distToCenter >= 4.15) {
      this.setDirectWalkTarget(mn.rimLocalX, mn.rimLocalZ, 0.75);
      return;
    }

    this.clearDirectWalkTarget();
    this.engine.setHeroRuntimeState(this.heroPosScratch.x, this.heroPosScratch.z);
    const res = this.engine.executeActiveBioAction();
    if (res.ok && res.actionKind === 'tether_miner') {
      drill._simAwake = true;
      this.step = 'p3_wait_ore_on_belt';
      this.phaseWaitElapsedSec = 0;
      this.actionDetail = 'Tethered Sausage-Dog Miner excavating ore onto Sausage-Dog Belt...';
      this.actionThought =
        'As your tethered dog digs deeper, ore chunks ripple along its back and land directly on the Sausage-Dog Belt.';
    }
  }

  private stepPhase3WaitOreOnBelt(safeDt: number): void {
    this.phaseWaitElapsedSec += safeDt;
    const drill = this.getDrillMachine();
    if (!drill) {
      this.failBlocked('Uncommon Electric Mining Drill was removed during extraction verification.');
      return;
    }
    const assignment = this.engine.bioDogMinerSystem.getAssignment(drill.id);
    if (!assignment || !assignment.isMiner) {
      this.step = 'p3_walk_to_dog';
      this.phaseWaitElapsedSec = 0;
      return;
    }

    const beltOre = countOreOnBeltTiles(this.engine, this.plan!.miner.beltTiles);
    if (beltOre > this.peakBeltOreCount) {
      this.peakBeltOreCount = beltOre;
    }

    if (assignment.excavationDepth01 > 0 && beltOre >= 2) {
      this.step = 'done';
      this.status = 'completed';
      this.targetBeacon = null;
      this.clearDirectWalkTarget();
      this.navigator.reset();
      this.releaseHeroLeashSafely();
      this.engine.bioTutorialActive = false;
      this.restorePeacefulMode(false);
      this.actionDetail =
        'Living Bio-World Online — Bees, Bandana Workshop, Honey Hive & Sausage-Dog Miner all running live!';
      this.actionThought =
        'Your living factory keeps running seamlessly — feed dogs oranges or honey treats to extend their shifts.';
      const snap = this.getSnapshot();
      this.host.onSnapshotChanged?.(snap);
      this.host.onCompleted?.(snap);
      return;
    }

    if (this.phaseWaitElapsedSec > 35) {
      this.failBlocked('Tethered Sausage-Dog Miner did not deliver ore onto the Sausage-Dog Belt in time.');
    }
  }

  private getWorkshopMachine(): CapytorioMachine | null {
    if (!this.plan) return null;
    const m = this.engine.getMachineAt(this.plan.workshop.gx, this.plan.workshop.gz);
    return m && m.variantItemId === 'assembling_machine_1' ? m : null;
  }

  private getBeeportMachine(): CapytorioMachine | null {
    if (!this.plan) return null;
    const m = this.engine.getMachineAt(this.plan.hive.gx, this.plan.hive.gz);
    return m && m.variantItemId === 'beeport' ? m : null;
  }

  private getDrillMachine(): CapytorioMachine | null {
    if (!this.plan) return null;
    const m = this.engine.getMachineAt(this.plan.miner.drillGx, this.plan.miner.drillGz);
    return m && m.variantItemId === 'electric_mining_drill' ? m : null;
  }

  private releaseHeroLeashSafely(): void {
    const leashed = this.engine.bioDogMinerSystem.releaseHeroLeash();
    if (leashed && this.engine.sausageDogSystem) {
      this.engine.sausageDogSystem.releaseTiredWorkerDog?.({
        dogId: leashed.dogId,
        kennelId: leashed.homeKennelId,
        tier: leashed.tier,
        bodySegments: leashed.bodySegments,
        dogQuality: leashed.dogQuality,
        bandanaColorHex: leashed.bandanaColorHex,
        exitLx: leashed.lx,
        exitLz: leashed.lz,
      });
    }
  }

  public pause(): void {
    if (this.status !== 'running') return;
    this.status = 'paused';
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(false);
    this.emitSnapshot();
  }

  public pauseByManualInput(): void {
    if (this.status !== 'running') return;
    this.status = 'paused_by_input';
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(false);
    this.emitSnapshot();
  }

  public pauseByDistance(): void {
    if (this.status !== 'running') return;
    this.status = 'paused_by_distance';
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(false);
    this.emitSnapshot();
  }

  public resume(): void {
    if (
      this.status !== 'paused' &&
      this.status !== 'paused_by_input' &&
      this.status !== 'paused_by_distance'
    ) {
      return;
    }
    this.status = 'running';
    if (this.savedPeacefulSausageDogs === true) {
      this.engine.setPeacefulSausageDogs(false);
    }
    this.engine.tutorialSausageDogPause = false;
    this.engine.bioTutorialActive = true;
    this.emitSnapshot();
  }

  public setSpeed(speed: StarterTutorialSpeed): void {
    this.speed = speed;
    this.emitSnapshot();
  }

  public stop(): void {
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.releaseHeroLeashSafely();
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(true);
    this.status = 'idle';
    this.targetBeacon = null;
    this.emitSnapshot();
  }

  public takeOver(): void {
    this.stop();
  }

  public getStatus(): StarterTutorialStatus {
    return this.status;
  }

  public isRunning(): boolean {
    return this.status === 'running';
  }

  public getSpeed(): StarterTutorialSpeed {
    return this.speed;
  }

  public getTargetBeacon(): StarterTutorialTargetBeacon | null {
    return this.targetBeacon;
  }

  public getWalkTarget(): StarterTutorialWalkTarget | null {
    if (this.status !== 'running') return null;
    if (this.hasDirectWalkTarget) {
      return this.directWalkTargetScratch;
    }
    return this.navigator.getWalkTarget(true);
  }

  public canUndoStep(): boolean {
    return this.undoJournal.canUndoStep();
  }

  public getNextUndoStepLabel(): string | null {
    return this.undoJournal.getNextUndoStepLabel(this.actionDetail);
  }

  public undoLastStep(): { ok: boolean; label: string; changedCount: number } {
    const res = this.undoJournal.undoLastStep(this.phaseIndex, 0, this.actionDetail);
    if (!res.ok) {
      return { ok: false, label: '', changedCount: 0 };
    }
    this.releaseHeroLeashSafely();
    this.clearDirectWalkTarget();
    this.navigator.reset();
    this.phaseWaitElapsedSec = 0;
    this.blockedReason = null;
    this.status = 'paused';
    this.engine.bioTutorialActive = false;
    this.restorePeacefulMode(false);
    this.phaseIndex = Math.max(0, Math.min(BIO_PHASE_TITLES.length - 1, res.restorePhaseIndex));
    if (this.plan && (this.phaseIndex === 0 || res.label === 'Enqueue Bio Workshop')) {
      this.engine.bioBeeConstructionSystem.cancelJobAtTile(
        this.plan.workshop.gx,
        this.plan.workshop.gz
      );
    }
    if (this.phaseIndex === 0) {
      const workshopPowerPlaced =
        this.plan !== null &&
        Boolean(
          this.engine.getMachineAt(
            this.plan.workshop.power.substation.gx,
            this.plan.workshop.power.substation.gz
          )
        );
      this.step =
        res.label === 'Enqueue Bio Workshop' && workshopPowerPlaced
          ? 'p0_enqueue_workshop'
          : 'p0_build_power';
    } else if (this.phaseIndex === 1) {
      this.step = 'p1_wait_kennel_dog';
    } else if (this.phaseIndex === 2) {
      this.step = 'p2_build_hive';
    } else {
      this.step = 'p3_build_miner_and_belts';
    }
    this.actionDetail = `Undid ${res.label} — press Resume to rebuild or Take Over.`;
    this.emitSnapshot();
    return { ok: true, label: res.label, changedCount: res.changedCount };
  }

  private computeBioWorldTelemetry(): StarterTutorialBioWorldTelemetry {
    const workshop = this.getWorkshopMachine();
    const workshopAssigned = workshop
      ? Boolean(this.engine.bioDogMinerSystem.getAssignment(workshop.id))
      : false;
    const workshopGears = workshop ? Math.floor(workshop.outputBuffer.iron_gear_wheel ?? 0) : 0;

    const bp = this.getBeeportMachine();
    const hiveState = bp ? this.engine.bioHoneySystem.getHiveState(bp.id) : undefined;
    const honeyLevel = hiveState ? hiveState.honeyLevel : 0;

    const currentOranges = countSpilledOranges(this.engine);
    const pollinatedFruitCount =
      this.beeportId !== null
        ? Math.max(this.peakPollinatedOranges, Math.max(0, currentOranges - this.baselineOranges))
        : 0;

    const drill = this.getDrillMachine();
    const drillAssign = drill ? this.engine.bioDogMinerSystem.getAssignment(drill.id) : undefined;
    const tetheredMiners = drillAssign && drillAssign.isMiner ? 1 : 0;

    const liveBeltOre = this.plan
      ? countOreOnBeltTiles(this.engine, this.plan.miner.beltTiles)
      : 0;
    const beltOreDelivered = Math.max(this.peakBeltOreCount, liveBeltOre);

    return {
      beeJobsCompleted: this.beeJobsCompleted,
      staffedWorkshops: workshopAssigned ? 1 : 0,
      workshopProducedGears: workshopGears,
      hiveHoneyLevel: honeyLevel,
      pollinatedFruitCount,
      tetheredMiners,
      beltOreDelivered,
    };
  }

  private computeProgress01(): number {
    if (this.status === 'completed') return 1;
    if (this.status === 'idle' || this.status === 'blocked') return 0;
    const stepOrder: Record<BioPhaseStep, number> = {
      p0_build_power: 0.05,
      p0_enqueue_workshop: 0.12,
      p0_wait_bees: 0.2,
      p1_wait_kennel_dog: 0.28,
      p1_walk_to_dog: 0.34,
      p1_walk_to_workshop: 0.42,
      p1_wait_gears: 0.48,
      p2_build_hive: 0.56,
      p2_wait_pollination: 0.68,
      p3_build_miner_and_belts: 0.76,
      p3_walk_to_dog: 0.82,
      p3_walk_to_drill: 0.88,
      p3_wait_ore_on_belt: 0.94,
      done: 1.0,
    };
    return stepOrder[this.step] ?? 0;
  }

  public getSnapshot(): StarterTutorialSnapshot {
    const bioWorld = this.computeBioWorldTelemetry();
    return {
      tutorialId: 'bio_world',
      status: this.status,
      speed: this.speed,
      phaseIndex: this.phaseIndex,
      phaseCount: BIO_PHASE_TITLES.length,
      phaseTitle: BIO_PHASE_TITLES[this.phaseIndex] ?? BIO_PHASE_TITLES[0],
      phaseSummary: BIO_PHASE_SUMMARIES[this.phaseIndex] ?? '',
      phaseTitles: [...BIO_PHASE_TITLES],
      actionDetail: this.actionDetail,
      actionThought: this.actionThought,
      progress01: this.computeProgress01(),
      targetBeacon: this.targetBeacon ? { ...this.targetBeacon } : null,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: this.machinesPlaced,
      oreHandMined: 0,
      production: {
        ironGear: bioWorld.workshopProducedGears,
        transportBelt: 0,
        inserter: 0,
        stoneBrick: 0,
      },
      bioWorld,
      blockedReason: this.blockedReason,
      canUndoStep: this.canUndoStep(),
      nextUndoStepLabel: this.getNextUndoStepLabel(),
    };
  }

  private emitSnapshot(): void {
    this.host.onSnapshotChanged?.(this.getSnapshot());
  }
}
