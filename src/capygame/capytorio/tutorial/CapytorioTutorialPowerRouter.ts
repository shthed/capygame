// Pure Deterministic Multi-Tier Electric Pole & Substation Router for Capytorio Tutorials
// Zero Three.js dependencies — shared by Starter Factory & Coal Power autopilot planners.
// Supports Small (7.5 wire / 5x5), Medium (9.0 wire / 7x7), Big (32.0 wire / 4x4), and Substation (18.0 wire / 18x18).

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  RECIPE_BY_ID,
  getCapytorioFootprint,
  type CapytorioItemId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from '../networks/CapytorioElectricNetwork';
import { isSolidOreTile } from './CapytorioTutorialSpatialCore';
import { ObjectMinHeap } from '../core/CapytorioMinHeap';

export type TutorialElectricPoleId =
  | 'small_electric_pole'
  | 'medium_electric_pole'
  | 'big_electric_pole'
  | 'substation';

export interface PlannedPowerNode {
  cx: number;
  cz: number;
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
  wireReach: number;
  isHub: boolean;
  toolId?: TutorialElectricPoleId;
}

export interface PlannedPolePlacement {
  gx: number;
  gz: number;
  toolId: TutorialElectricPoleId;
}

export type TutorialPoleBudget = Record<TutorialElectricPoleId, number>;

export interface ElectricBuildingRect {
  gx: number;
  gz: number;
  w: number;
  h: number;
}

const _boundsScratch: PoleSupplyBounds = {
  minGx: 0,
  maxGx: 0,
  minGz: 0,
  maxGz: 0,
  cx: 0,
  cz: 0,
};

function poleTileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

const POLE_FOOTPRINTS: Record<TutorialElectricPoleId, { width: number; height: number }> = {
  small_electric_pole: getCapytorioFootprint('chest', 'small_electric_pole', 0),
  medium_electric_pole: getCapytorioFootprint('chest', 'medium_electric_pole', 0),
  big_electric_pole: getCapytorioFootprint('chest', 'big_electric_pole', 0),
  substation: getCapytorioFootprint('chest', 'substation', 0),
};

export function getTutorialPoleFootprint(toolId: TutorialElectricPoleId): { width: number; height: number } {
  return POLE_FOOTPRINTS[toolId];
}

export function getTutorialPoleCenter(
  gx: number,
  gz: number,
  toolId: TutorialElectricPoleId
): { cx: number; cz: number } {
  const fp = POLE_FOOTPRINTS[toolId];
  return {
    cx: gx + (fp.width - 1) * 0.5,
    cz: gz + (fp.height - 1) * 0.5,
  };
}

/**
 * Exact copper wire reach rule matching `CapytorioElectricNetwork.rebuild()`:
 * - The UFO Landing Pad hub connects to ANY pole within its `18.0`-tile reach.
 * - Any two poles connect within `Math.min(reachA, reachB)`.
 */
export function getEffectivePoleWireReach(
  aIsHub: boolean,
  aWireReach: number,
  bIsHub: boolean,
  bWireReach: number
): number {
  if (aIsHub) return aWireReach;
  if (bIsHub) return bWireReach;
  return Math.min(aWireReach, bWireReach);
}

/**
 * Computes available pole counts per tier for tutorial planning.
 * - In Free Build Mode, all 4 tiers (`small`, `medium`, `big`, `substation`) are unlimited.
 * - In Normal Mode, `small_electric_pole` is unlimited (wood + copper cable pocket-craftable),
 *   while higher-tier poles use available UFO Landing Pad + pocket stock (plus immediately
 *   pocket-craftable stock if their recipe is already unlocked & materials are on hand).
 */
export function createTutorialPoleBudget(_engine: CapytorioFactoryEngine): TutorialPoleBudget {
  // Tutorials always execute placements in scoped Free Build Mode (`withTutorialFreeBuild`),
  // so they never depend on UFO/pocket pole stock and can always pick clean optimal pole tiers.
  return {
    small_electric_pole: Infinity,
    medium_electric_pole: Infinity,
    big_electric_pole: Infinity,
    substation: Infinity,
  };
}

export function isPoleFootprintPlaceable(
  engine: CapytorioFactoryEngine,
  occupiedKeys: ReadonlySet<string>,
  gx: number,
  gz: number,
  toolId: TutorialElectricPoleId,
  allowSolidOre: boolean = false
): boolean {
  const fp = POLE_FOOTPRINTS[toolId];
  const hasOcc = occupiedKeys.size > 0;
  for (let dx = 0; dx < fp.width; dx++) {
    for (let dz = 0; dz < fp.height; dz++) {
      const tx = gx + dx;
      const tz = gz + dz;
      if (Math.abs(tx - CAPYTORIO_LANDING_PAD_GX) <= 1 && Math.abs(tz - CAPYTORIO_LANDING_PAD_GZ) <= 1) {
        return false;
      }
      if (hasOcc && occupiedKeys.has(poleTileKey(tx, tz))) return false;
      if (!allowSolidOre && isSolidOreTile(tx, tz)) return false;
    }
  }
  return engine.canFootprintFit(gx, gz, fp.width, fp.height, undefined, false, false);
}

export function reservePoleFootprint(
  occupiedKeys: Set<string>,
  gx: number,
  gz: number,
  toolId: TutorialElectricPoleId
): void {
  const fp = getTutorialPoleFootprint(toolId);
  for (let dx = 0; dx < fp.width; dx++) {
    for (let dz = 0; dz < fp.height; dz++) {
      occupiedKeys.add(poleTileKey(gx + dx, gz + dz));
    }
  }
}

export function createPlannedPowerNode(
  gx: number,
  gz: number,
  toolId: TutorialElectricPoleId
): PlannedPowerNode {
  const spec = CAPYTORIO_ELECTRIC_POLE_SPECS[toolId];
  const fp = getTutorialPoleFootprint(toolId);
  computePoleSupplyBounds(gx, gz, fp.width, fp.height, spec.supplyAreaDistance, _boundsScratch);
  return {
    cx: _boundsScratch.cx,
    cz: _boundsScratch.cz,
    minGx: _boundsScratch.minGx,
    maxGx: _boundsScratch.maxGx,
    minGz: _boundsScratch.minGz,
    maxGz: _boundsScratch.maxGz,
    wireReach: spec.maxWireDistance,
    isHub: false,
    toolId,
  };
}

export function findClosestPoweredNodeFor(
  poweredNodes: readonly PlannedPowerNode[],
  destCx: number,
  destCz: number,
  destWireReach: number,
  destIsHub: boolean = false
): { node: PlannedPowerNode; dist: number; effectiveReach: number; excess: number } {
  let best = poweredNodes[0];
  let bestDist = Infinity;
  let bestReach = 7.5;
  let bestExcess = Infinity;
  for (let i = 0; i < poweredNodes.length; i++) {
    const pn = poweredNodes[i];
    const effReach = getEffectivePoleWireReach(pn.isHub, pn.wireReach, destIsHub, destWireReach);
    const dist = Math.hypot(destCx - pn.cx, destCz - pn.cz);
    const excess = dist - effReach;
    if (excess < bestExcess - 1e-6 || (Math.abs(excess - bestExcess) <= 1e-6 && dist < bestDist)) {
      best = pn;
      bestDist = dist;
      bestReach = effReach;
      bestExcess = excess;
    }
  }
  return { node: best, dist: bestDist, effectiveReach: bestReach, excess: bestExcess };
}

interface PoleSearchNode {
  gx: number;
  gz: number;
  cx: number;
  cz: number;
  toolId: TutorialElectricPoleId | 'hub';
  wireReach: number;
  isHub: boolean;
  g: number;
  f: number;
  usedSmall: number;
  usedMedium: number;
  usedBig: number;
  usedSubstation: number;
  parent: PoleSearchNode | null;
}

function findDryTileNear(
  engine: CapytorioFactoryEngine,
  occupiedKeys: ReadonlySet<string>,
  centerX: number,
  centerZ: number,
  fromCx: number,
  fromCz: number,
  maxWireDist: number,
  destCx: number,
  destCz: number,
  toolId: TutorialElectricPoleId,
  maxSearchRad: number,
  softAvoidKeys?: ReadonlySet<string>
): { gx: number; gz: number; cx: number; cz: number } | null {
  const fp = getTutorialPoleFootprint(toolId);
  const halfX = (fp.width - 1) * 0.5;
  const halfZ = (fp.height - 1) * 0.5;
  const baseGx = Math.round(centerX - halfX);
  const baseGz = Math.round(centerZ - halfZ);
  const safeWire = maxWireDist - 0.14;
  const safeWireSq = safeWire * safeWire;
  const hasSoftAvoid = Boolean(softAvoidKeys && softAvoidKeys.size > 0);

  let bestGx = 0;
  let bestGz = 0;
  let bestCx = 0;
  let bestCz = 0;
  let bestScore = Infinity;
  let bestAvoided = true;
  let found = false;

  for (let rad = 0; rad <= maxSearchRad; rad++) {
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (rad > 0 && Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
        const gx = baseGx + dx;
        const gz = baseGz + dz;
        const cx = gx + halfX;
        const cz = gz + halfZ;
        const dFromSq = (cx - fromCx) * (cx - fromCx) + (cz - fromCz) * (cz - fromCz);
        if (dFromSq > safeWireSq || dFromSq < 1.0) continue;
        if (!isPoleFootprintPlaceable(engine, occupiedKeys, gx, gz, toolId, false)) continue;
        let avoided = false;
        if (hasSoftAvoid && softAvoidKeys) {
          for (let fx = 0; fx < fp.width && !avoided; fx++) {
            for (let fz = 0; fz < fp.height; fz++) {
              if (softAvoidKeys.has(poleTileKey(gx + fx, gz + fz))) {
                avoided = true;
                break;
              }
            }
          }
        }
        const score = Math.hypot(destCx - cx, destCz - cz) + (avoided ? 3.5 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestGx = gx;
          bestGz = gz;
          bestCx = cx;
          bestCz = cz;
          bestAvoided = avoided;
          found = true;
        }
      }
    }
    if (found && !bestAvoided) {
      return { gx: bestGx, gz: bestGz, cx: bestCx, cz: bestCz };
    }
  }
  return found ? { gx: bestGx, gz: bestGz, cx: bestCx, cz: bestCz } : null;
}

/**
 * Plans a guaranteed-connected multi-tier power pole bridge from ANY node in `poweredNodes`
 * to a destination center `(destCx, destCz)` with wire reach `destWireReach`.
 *
 * Tier policy:
 * - Uses `big_electric_pole` (32-tile wire reach) for long-distance relays (> 22 tiles) or wide lakes.
 * - Uses `medium_electric_pole` (9.0-tile wire reach) for medium gaps (7.4..8.85 tiles) or tighter spans.
 * - Uses `small_electric_pole` (7.5-tile wire reach) for short local hops or when higher tiers are exhausted.
 * - Uses best-first A* search with angular/fan sampling so relays detour smoothly around lakes and dense hubs
 *   with zero arbitrary 14-hop cap.
 *
 * Returns `[]` if destination is already in wire reach, a verified list of intermediate poles,
 * or `null` if no valid path exists.
 */
export function planMultiTierPoleBridge(
  engine: CapytorioFactoryEngine,
  poweredNodes: readonly PlannedPowerNode[],
  destCx: number,
  destCz: number,
  destWireReach: number,
  occupiedKeys: ReadonlySet<string>,
  budget: TutorialPoleBudget,
  destIsHub: boolean = false,
  softAvoidKeys?: ReadonlySet<string>
): PlannedPolePlacement[] | null {
  if (poweredNodes.length === 0) return null;

  // 1. Check if destination is ALREADY connected to any existing powered node
  const nearest = findClosestPoweredNodeFor(poweredNodes, destCx, destCz, destWireReach, destIsHub);
  if (nearest.dist <= nearest.effectiveReach - 0.12) {
    return [];
  }

  if (
    budget.small_electric_pole <= 0 &&
    budget.medium_electric_pole <= 0 &&
    budget.big_electric_pole <= 0 &&
    budget.substation <= 0
  ) {
    return null;
  }

  const smallReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;
  const mediumReach = CAPYTORIO_ELECTRIC_POLE_SPECS.medium_electric_pole.maxWireDistance;
  const bigReach = CAPYTORIO_ELECTRIC_POLE_SPECS.big_electric_pole.maxWireDistance;
  const substationReach = CAPYTORIO_ELECTRIC_POLE_SPECS.substation.maxWireDistance;

  // Prefer Big electric poles for long-distance outpost/station runs (> 22 tiles)
  const preferBigHighway = nearest.dist > 22 && budget.big_electric_pole > 0;
  // Exact admissible remaining-budget A* heuristic: computes the minimum possible cost
  // to cover `Math.max(0, remDist - destWireReach)` using the node's ACTUAL remaining pole
  // budgets `(remBig, remSub, remMed, remSmall)`. For a Hub seed (`curIsHub`), the first hop
  // reaches `getEffectivePoleWireReach(true, curWireReach, false, poleReach)` regardless of
  // the placed pole's own reach, so finite small/medium budgets are never falsely pruned.
  const estimateRemainingCost = (
    remDist: number,
    remBig: number,
    remSub: number,
    remMed: number,
    remSmall: number,
    curIsHub: boolean = false,
    curWireReach: number = 0
  ): number => {
    if (curIsHub) {
      let best = Infinity;
      if (remBig > 0) {
        const hop = getEffectivePoleWireReach(true, curWireReach, false, bigReach);
        const h = 1.55 + estimateRemainingCost(Math.max(0, remDist - hop), remBig - 1, remSub, remMed, remSmall);
        if (h < best) best = h;
      }
      if (remSub > 0) {
        const hop = getEffectivePoleWireReach(true, curWireReach, false, substationReach);
        const h = 1.7 + estimateRemainingCost(Math.max(0, remDist - hop), remBig, remSub - 1, remMed, remSmall);
        if (h < best) best = h;
      }
      if (remMed > 0) {
        const hop = getEffectivePoleWireReach(true, curWireReach, false, mediumReach);
        const h = 1.15 + estimateRemainingCost(Math.max(0, remDist - hop), remBig, remSub, remMed - 1, remSmall);
        if (h < best) best = h;
      }
      if (remSmall > 0) {
        const hop = getEffectivePoleWireReach(true, curWireReach, false, smallReach);
        const h = 1.0 + estimateRemainingCost(Math.max(0, remDist - hop), remBig, remSub, remMed, remSmall - 1);
        if (h < best) best = h;
      }
      return best;
    }
    let d = remDist - destWireReach;
    if (d <= 0) return 0;
    let cost = 0;
    if (remBig > 0 && d > 0) {
      const use = Math.min(remBig, d / bigReach);
      cost += use * 1.55;
      d -= use * bigReach;
    }
    if (remSub > 0 && d > 0) {
      const use = Math.min(remSub, d / substationReach);
      cost += use * 1.7;
      d -= use * substationReach;
    }
    if (remMed > 0 && d > 0) {
      const use = Math.min(remMed, d / mediumReach);
      cost += use * 1.15;
      d -= use * mediumReach;
    }
    if (remSmall > 0 && d > 0) {
      const use = Math.min(remSmall, d / smallReach);
      cost += use * 1.0;
      d -= use * smallReach;
    }
    return d > 1e-4 ? Infinity : cost;
  };

  const open = new ObjectMinHeap<PoleSearchNode>(128);
  // Seed search from the top 6 closest powered nodes (always including Hub if present)
  const seeded = poweredNodes
    .map((pn) => {
      const dist = Math.hypot(destCx - pn.cx, destCz - pn.cz);
      const effReach = getEffectivePoleWireReach(pn.isHub, pn.wireReach, destIsHub, destWireReach);
      return { pn, dist, excess: dist - effReach };
    })
    .sort((a, b) => a.excess - b.excess);

  const seedLimit = Math.min(seeded.length, 6);
  const includedHub = seeded.slice(0, seedLimit).some((s) => s.pn.isHub);
  const seedList = seeded.slice(0, seedLimit);
  if (!includedHub) {
    const hubEntry = seeded.find((s) => s.pn.isHub);
    if (hubEntry) seedList.push(hubEntry);
  }

  for (let i = 0; i < seedList.length; i++) {
    const { pn, dist } = seedList[i];
    const seedH = estimateRemainingCost(
      dist,
      budget.big_electric_pole,
      budget.substation,
      budget.medium_electric_pole,
      budget.small_electric_pole,
      pn.isHub,
      pn.wireReach
    );
    if (!Number.isFinite(seedH)) continue;
    const seedF = seedH * 1.15;
    open.push(
      {
        gx: Math.floor(pn.cx),
        gz: Math.floor(pn.cz),
        cx: pn.cx,
        cz: pn.cz,
        toolId: pn.isHub ? 'hub' : (pn.toolId ?? 'small_electric_pole'),
        wireReach: pn.wireReach,
        isHub: pn.isHub,
        g: 0,
        f: seedF,
        usedSmall: 0,
        usedMedium: 0,
        usedBig: 0,
        usedSubstation: 0,
        parent: null,
      },
      seedF
    );
  }

  // Quantized visited cell map (3-tile cells per tier) keeps A* fast and prevents revisiting detours
  const bestCellG = new Map<string, number>();
  const ANGLES_PRIMARY = [0, 0.35, -0.35, 0.78, -0.78, 1.3, -1.3, 1.95, -1.95, Math.PI];

  let expansions = 0;
  const maxExpansions = Math.max(900, Math.min(3600, Math.ceil(nearest.dist * 4)));

  while (open.size > 0 && expansions < maxExpansions) {
    const cur = open.pop()!;
    expansions++;

    const distToDest = Math.hypot(destCx - cur.cx, destCz - cur.cz);
    const reachToDest = getEffectivePoleWireReach(cur.isHub, cur.wireReach, destIsHub, destWireReach);
    if (distToDest <= reachToDest - 0.12) {
      // Reconstruct path (excluding root powered node)
      const result: PlannedPolePlacement[] = [];
      let n: PoleSearchNode | null = cur;
      while (n && n.parent !== null) {
        if (n.toolId !== 'hub') {
          result.push({ gx: n.gx, gz: n.gz, toolId: n.toolId });
        }
        n = n.parent;
      }
      result.reverse();
      return result;
    }

    const baseAngle = Math.atan2(destCz - cur.cz, destCx - cur.cx);

    // Build candidate pole tiers to step into from `cur`
    const candidateTiers: TutorialElectricPoleId[] = [];
    const remSmall = budget.small_electric_pole - cur.usedSmall;
    const remBig = budget.big_electric_pole - cur.usedBig;
    const remMed = budget.medium_electric_pole - cur.usedMedium;
    const remSub = budget.substation - cur.usedSubstation;

    // 1. Big electric pole: ideal for long-distance spans (> 18 tiles remaining) OR jumping wide lakes
    if (remBig > 0 && (preferBigHighway || distToDest > 18 || cur.toolId === 'big_electric_pole')) {
      candidateTiers.push('big_electric_pole');
    }
    // 2. Substation bridge fallback (18-tile reach) when Big poles are exhausted over wide gaps
    if (remBig <= 0 && remSub > 0 && (distToDest > 10 || cur.toolId === 'substation')) {
      candidateTiers.push('substation');
    }
    // 3. Medium electric pole: ideal when bridging 7.3..18 tile gaps or connecting into a Big/Medium chain
    if (remMed > 0 && (distToDest <= 26 || cur.toolId === 'medium_electric_pole' || remBig <= 0)) {
      candidateTiers.push('medium_electric_pole');
    }
    // 4. Small electric pole: 1x1 universal fallback (strictly honoring remaining budget)
    if (remSmall > 0) {
      candidateTiers.push('small_electric_pole');
    }
    // 5. Big electric pole emergency water-crossing fallback even on shorter spans if not already included
    if (remBig > 0 && !candidateTiers.includes('big_electric_pole')) {
      candidateTiers.push('big_electric_pole');
    }
    // 6. Substation emergency water-crossing fallback when Big poles are exhausted on shorter spans
    if (remBig <= 0 && remSub > 0 && !candidateTiers.includes('substation')) {
      candidateTiers.push('substation');
    }

    for (let ti = 0; ti < candidateTiers.length; ti++) {
      const nextTier = candidateTiers[ti];
      const nextSpec = CAPYTORIO_ELECTRIC_POLE_SPECS[nextTier];
      const hopReach = getEffectivePoleWireReach(cur.isHub, cur.wireReach, false, nextSpec.maxWireDistance);
      const nextToDestReach = getEffectivePoleWireReach(false, nextSpec.maxWireDistance, destIsHub, destWireReach);

      // Try direct final-hop placement first if within `hopReach + nextToDestReach`
      const tryPoints: Array<{ tx: number; tz: number; searchRad: number }> = [];
      if (distToDest <= hopReach + nextToDestReach - 0.35) {
        // Place at the sweet spot between `cur` and `dest`
        const idealDist = Math.min(hopReach - 0.3, Math.max(1.5, distToDest - (nextToDestReach - 0.5)));
        const ux = (destCx - cur.cx) / Math.max(1e-4, distToDest);
        const uz = (destCz - cur.cz) / Math.max(1e-4, distToDest);
        tryPoints.push({
          tx: cur.cx + ux * idealDist,
          tz: cur.cz + uz * idealDist,
          searchRad: 3,
        });
      }

      // Angular fan of candidate hops around the heading toward `dest`
      const stepDist = Math.min(distToDest, hopReach - 0.35);
      // Use fewer angles for non-primary tiers to keep expansions lean
      const angleCount =
        (preferBigHighway && nextTier === 'big_electric_pole') ||
        (!preferBigHighway && nextTier === 'small_electric_pole') ||
        (remBig <= 0 && nextTier === 'substation') ||
        (remBig <= 0 && remSub <= 0 && (nextTier === 'medium_electric_pole' || nextTier === 'small_electric_pole'))
          ? ANGLES_PRIMARY.length
          : 5;

      for (let ai = 0; ai < angleCount; ai++) {
        const ang = baseAngle + ANGLES_PRIMARY[ai];
        tryPoints.push({
          tx: cur.cx + Math.cos(ang) * stepDist,
          tz: cur.cz + Math.sin(ang) * stepDist,
          searchRad: ai === 0 ? 3 : 2,
        });
      }

      // If big pole or substation jumping over water, also test a shorter 55% step in case the far bank is mid-reach
      if ((nextTier === 'big_electric_pole' || nextTier === 'substation') && stepDist > 12) {
        tryPoints.push({
          tx: cur.cx + Math.cos(baseAngle) * (stepDist * 0.55),
          tz: cur.cz + Math.sin(baseAngle) * (stepDist * 0.55),
          searchRad: 3,
        });
      }

      const seenCand = new Set<string>();
      for (let pi = 0; pi < tryPoints.length; pi++) {
        const tp = tryPoints[pi];
        const placed = findDryTileNear(
          engine,
          occupiedKeys,
          tp.tx,
          tp.tz,
          cur.cx,
          cur.cz,
          hopReach,
          destCx,
          destCz,
          nextTier,
          tp.searchRad,
          softAvoidKeys
        );
        if (!placed) continue;
        const cKey = `${placed.gx},${placed.gz}`;
        if (seenCand.has(cKey)) continue;
        seenCand.add(cKey);

        // Make sure we don't overlap an ancestor pole on this candidate path
        let overlapsAncestor = false;
        const nfp = getTutorialPoleFootprint(nextTier);
        for (let anc: PoleSearchNode | null = cur; anc !== null; anc = anc.parent) {
          if (anc.toolId === 'hub') continue;
          const afp = getTutorialPoleFootprint(anc.toolId);
          if (
            placed.gx < anc.gx + afp.width &&
            placed.gx + nfp.width > anc.gx &&
            placed.gz < anc.gz + afp.height &&
            placed.gz + nfp.height > anc.gz
          ) {
            overlapsAncestor = true;
            break;
          }
        }
        if (overlapsAncestor) continue;

        // Tier step cost: Big pole / Substation are pricier per pole than Small/Medium,
        // so short hops stay Small/Medium while long spans (> 22 tiles) strongly favor Big (4 poles vs 16)!
        const tierStepCost =
          nextTier === 'substation'
            ? 1.7
            : nextTier === 'big_electric_pole'
              ? 1.55
              : nextTier === 'medium_electric_pole'
                ? 1.15
                : 1.0;
        let softAvoidPenalty = 0;
        if (softAvoidKeys && softAvoidKeys.size > 0) {
          for (let fx = 0; fx < nfp.width && softAvoidPenalty === 0; fx++) {
            for (let fz = 0; fz < nfp.height; fz++) {
              if (softAvoidKeys.has(poleTileKey(placed.gx + fx, placed.gz + fz))) {
                softAvoidPenalty = 3.5;
                break;
              }
            }
          }
        }
        const ng = cur.g + tierStepCost + softAvoidPenalty;

        const nextUsedSmall = cur.usedSmall + (nextTier === 'small_electric_pole' ? 1 : 0);
        const nextUsedMedium = cur.usedMedium + (nextTier === 'medium_electric_pole' ? 1 : 0);
        const nextUsedBig = cur.usedBig + (nextTier === 'big_electric_pole' ? 1 : 0);
        const nextUsedSub = cur.usedSubstation + (nextTier === 'substation' ? 1 : 0);

        const rawRemBig = budget.big_electric_pole - nextUsedBig;
        const rawRemSub = budget.substation - nextUsedSub;
        const remBigBucket = rawRemBig > 0 ? Math.min(2, Math.floor(rawRemBig)) : 0;
        const remSubBucket = rawRemSub > 0 ? Math.min(2, Math.floor(rawRemSub)) : 0;

        const cellSize =
          nextTier === 'big_electric_pole' ? 6 : nextTier === 'substation' ? 5 : 3;
        const cellKey = `${nextTier}:${Math.floor(placed.gx / cellSize)},${Math.floor(placed.gz / cellSize)}:${remBigBucket},${remSubBucket}`;
        const prevCellG = bestCellG.get(cellKey);
        const remDist = Math.hypot(destCx - placed.cx, destCz - placed.cz);
        const reachesNow = remDist <= nextToDestReach - 0.12;
        if (!reachesNow && prevCellG !== undefined && ng >= prevCellG - 0.05) {
          continue;
        }

        const h = reachesNow
          ? 0
          : estimateRemainingCost(
              remDist,
              rawRemBig,
              rawRemSub,
              budget.medium_electric_pole - nextUsedMedium,
              budget.small_electric_pole - nextUsedSmall
            );
        if (!Number.isFinite(h)) continue;
        if (prevCellG === undefined || ng < prevCellG) {
          bestCellG.set(cellKey, ng);
        }
        const nf = ng + h * 1.15;
        open.push(
          {
            gx: placed.gx,
            gz: placed.gz,
            cx: placed.cx,
            cz: placed.cz,
            toolId: nextTier,
            wireReach: nextSpec.maxWireDistance,
            isHub: false,
            g: ng,
            f: nf,
            usedSmall: nextUsedSmall,
            usedMedium: nextUsedMedium,
            usedBig: nextUsedBig,
            usedSubstation: nextUsedSub,
            parent: cur,
          },
          nf
        );
      }
    }
  }

  return null;
}

/**
 * Picks the best power distribution pole (`small_electric_pole`, `medium_electric_pole`,
 * `substation`, or fallback `big_electric_pole`) to cover `uncovered[0]` and as many
 * neighboring uncovered electric buildings as possible.
 */
export function pickBestCoveragePole(
  engine: CapytorioFactoryEngine,
  uncovered: readonly ElectricBuildingRect[],
  poweredNodes: readonly PlannedPowerNode[],
  occupiedKeys: ReadonlySet<string>,
  budget: TutorialPoleBudget
): { gx: number; gz: number; toolId: TutorialElectricPoleId; coverCount: number } | null {
  if (uncovered.length === 0) return null;
  const seedB = uncovered[0];
  let seedOnSolidOre = false;
  for (let dx = 0; dx < seedB.w && !seedOnSolidOre; dx++) {
    for (let dz = 0; dz < seedB.h; dz++) {
      if (isSolidOreTile(seedB.gx + dx, seedB.gz + dz)) {
        seedOnSolidOre = true;
        break;
      }
    }
  }

  const evaluateTier = (
    toolId: TutorialElectricPoleId,
    searchPad: number
  ): { gx: number; gz: number; coverCount: number; distNear: number; score: number } | null => {
    if (budget[toolId] <= 0) return null;
    const spec = CAPYTORIO_ELECTRIC_POLE_SPECS[toolId];
    const fp = getTutorialPoleFootprint(toolId);
    const minCandX = seedB.gx - searchPad;
    const maxCandX = seedB.gx + seedB.w - 1 + searchPad;
    const minCandZ = seedB.gz - searchPad;
    const maxCandZ = seedB.gz + seedB.h - 1 + searchPad;
    // Use step 2 for Substation's wide 18x18 search radius to stay fast, step 1 for smaller poles
    const step = toolId === 'substation' ? 2 : 1;

    let bestGx = 0;
    let bestGz = 0;
    let bestCover = 0;
    let bestDistNear = Infinity;
    let bestScore = -Infinity;
    let found = false;

    for (let tx = minCandX; tx <= maxCandX; tx += step) {
      for (let tz = minCandZ; tz <= maxCandZ; tz += step) {
        if (!isPoleFootprintPlaceable(engine, occupiedKeys, tx, tz, toolId, seedOnSolidOre)) continue;
        computePoleSupplyBounds(tx, tz, fp.width, fp.height, spec.supplyAreaDistance, _boundsScratch);
        if (
          !doesFootprintOverlapSupplyBounds(
            seedB.gx,
            seedB.gz,
            seedB.w,
            seedB.h,
            _boundsScratch.minGx,
            _boundsScratch.maxGx,
            _boundsScratch.minGz,
            _boundsScratch.maxGz
          )
        ) {
          continue;
        }
        let coverCount = 0;
        for (let u = 0; u < uncovered.length; u++) {
          const ub = uncovered[u];
          if (
            doesFootprintOverlapSupplyBounds(
              ub.gx,
              ub.gz,
              ub.w,
              ub.h,
              _boundsScratch.minGx,
              _boundsScratch.maxGx,
              _boundsScratch.minGz,
              _boundsScratch.maxGz
            )
          ) {
            coverCount++;
          }
        }
        const near = findClosestPoweredNodeFor(
          poweredNodes,
          _boundsScratch.cx,
          _boundsScratch.cz,
          spec.maxWireDistance
        );
        const connectsDirectlyBonus = near.dist <= near.effectiveReach - 0.12 ? 12 : 0;
        const miningOreBias = seedOnSolidOre && isSolidOreTile(tx, tz) ? -4 : 0;
        const score = coverCount * 100 + connectsDirectlyBonus + miningOreBias - near.dist * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestGx = tx;
          bestGz = tz;
          bestCover = coverCount;
          bestDistNear = near.dist;
          found = true;
        }
      }
    }

    return found
      ? { gx: bestGx, gz: bestGz, coverCount: bestCover, distNear: bestDistNear, score: bestScore }
      : null;
  };

  const smallCand = evaluateTier('small_electric_pole', 2);
  const mediumCand = budget.medium_electric_pole > 0 ? evaluateTier('medium_electric_pole', 3) : null;
  const shouldConsiderSubstation =
    budget.substation > 0 && (uncovered.length >= 5 || (!smallCand && !mediumCand));
  const subCand = shouldConsiderSubstation ? evaluateTier('substation', 8) : null;

  // 1. Upgrade to Substation when it blankets a dense cluster (>= 5 buildings and >= 3 more than Small)
  //    or when neither Small nor Medium can reach a boxed-in building
  if (subCand) {
    const smallCover = smallCand?.coverCount ?? 0;
    const medCover = mediumCand?.coverCount ?? 0;
    if ((!smallCand && !mediumCand) || (subCand.coverCount >= 5 && subCand.coverCount >= Math.max(smallCover + 3, medCover + 2))) {
      return { gx: subCand.gx, gz: subCand.gz, toolId: 'substation', coverCount: subCand.coverCount };
    }
  }

  // 2. Upgrade to Medium electric pole when it covers >= 2 more buildings than Small,
  //    or when Small can't reach a tight spot, or when Medium directly bridges a 7.4..8.85 gap
  if (mediumCand) {
    const smallCover = smallCand?.coverCount ?? 0;
    if (
      !smallCand ||
      mediumCand.coverCount >= smallCover + 2 ||
      (mediumCand.coverCount >= smallCover && mediumCand.distNear > 7.35 && mediumCand.distNear <= 8.85)
    ) {
      return {
        gx: mediumCand.gx,
        gz: mediumCand.gz,
        toolId: 'medium_electric_pole',
        coverCount: mediumCand.coverCount,
      };
    }
  }

  // 3. Default lightweight Small electric pole
  if (smallCand) {
    return {
      gx: smallCand.gx,
      gz: smallCand.gz,
      toolId: 'small_electric_pole',
      coverCount: smallCand.coverCount,
    };
  }

  // 4. Last-resort Big electric pole if it's the only tier with a free 2x2 slot nearby
  const bigCand = budget.big_electric_pole > 0 ? evaluateTier('big_electric_pole', 2) : null;
  if (bigCand) {
    return {
      gx: bigCand.gx,
      gz: bigCand.gz,
      toolId: 'big_electric_pole',
      coverCount: bigCand.coverCount,
    };
  }

  return null;
}

export function formatTutorialPoleDisplayName(toolId: CapytorioItemId): string {
  switch (toolId) {
    case 'medium_electric_pole':
      return 'Medium electric pole';
    case 'big_electric_pole':
      return 'Big electric pole';
    case 'substation':
      return 'Substation';
    default:
      return 'Small electric pole';
  }
}
