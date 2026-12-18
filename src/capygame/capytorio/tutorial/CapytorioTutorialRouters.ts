// Unified Deterministic Spatial Routers for Capytorio Autopilot Tutorials
// Consolidates Belt (+ Underground Belt), Fluid Pipe (+ Pipe to ground), Heat Pipe,
// Hero Octile Walk (+ LOS string-pulling), and Multi-Tier Power Pole Relay routers.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  getCapytorioInserterReach,
  isCapytorioElectricPoleVariant,
  type CapytorioDirection,
  type CapytorioFluidId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import type { BehindModuleExclusionStrip } from './CapytorioTutorialZonePlanner';
import { isCapytorioMachineSolid } from '../../engine/SurfaceCollisionMath';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from '../networks/CapytorioElectricNetwork';
import {
  getMachineFluidBoxTemplates,
  oppositeFluidDir,
  resolveOffshorePumpAutoDir,
} from '../networks/CapytorioFluidNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { ObjectMinHeap } from '../core/CapytorioMinHeap';
import { isCapytorioWaterTerrain, sampleCapytorioTerrain } from '../mapgen/CapytorioTerrainGen';
import {
  createPlannedPowerNode,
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
import {
  canPlaceDryRect,
  getMachineVariant,
  isDryTile,
  isLandingPadApron,
  isLandingPadCenter,
  isRectAvailable,
  isSolidOreTile,
  isTileAvailable,
  isWaterTile,
  manhattan,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type PlannedTunnelPair,
  type TutorialLandfillOptions,
} from './CapytorioTutorialSpatialCore';

export interface BeltRouteWithTunnelsResult {
  path: GridCoord[];
  tunnels: PlannedTunnelPair[];
  landfillTiles?: GridCoord[];
}

export interface PipeRouteWithUndergroundsResult {
  path: GridCoord[];
  tunnels: PlannedTunnelPair[];
  landfillTiles?: GridCoord[];
}

export interface HeatPipeRouteResult {
  path: GridCoord[];
}

interface AStarNode {
  gx: number;
  gz: number;
  dir: number; // -1 at start, 0..3 otherwise
  g: number;
  f: number;
  parent: AStarNode | null;
  prevTunnel?: AStarNode | null;
  tunnelFrom?: PlannedTunnelPair;
  landfillUsed?: number;
  usedLandfillHere?: boolean;
}

// ---------------------------------------------------------------------------
// 1. Orthogonal Belt + Underground Belt Router
// ---------------------------------------------------------------------------

function isTileOnAncestorChain(node: AStarNode | null, gx: number, gz: number): boolean {
  let cur: AStarNode | null = node;
  while (cur) {
    if (cur.gx === gx && cur.gz === gz) return true;
    const tf = cur.tunnelFrom;
    if (tf && tf.exit.gx === gx && tf.exit.gz === gz) return true;
    cur = cur.parent;
  }
  return false;
}

function hasSameDirAncestorTunnelHood(
  node: AStarNode | null,
  gx: number,
  gz: number,
  dir: number
): boolean {
  let cur: AStarNode | null = node ? (node.tunnelFrom ? node : (node.prevTunnel ?? null)) : null;
  while (cur) {
    const tf = cur.tunnelFrom;
    if (
      tf &&
      tf.dir === dir &&
      ((tf.entry.gx === gx && tf.entry.gz === gz) ||
        (tf.exit.gx === gx && tf.exit.gz === gz))
    ) {
      return true;
    }
    cur = cur.prevTunnel ?? null;
  }
  return false;
}

// Reusable generation-stamped scratch buffers for `routeBeltWithTunnels` so repeated
// planner candidate evaluations incur zero ~1 MB Float64Array allocations or `.fill(Infinity)` sweeps.
let _beltPoolCells = 0;
let _beltBestG = new Float64Array(0);
let _beltBestGStamp = new Uint32Array(0);
let _beltClearVal = new Int8Array(0);
let _beltClearStamp = new Uint32Array(0);
let _beltVisitedStamp = new Uint32Array(0);
let _beltAvoidStamp = new Uint32Array(0);
let _beltTdMask = new Uint8Array(0);
let _beltTdStamp = new Uint32Array(0);
let _beltLiveTileMask = new Uint8Array(0);
let _beltLiveTileStamp = new Uint32Array(0);
let _beltLiveInterleaveMask = new Uint8Array(0);
let _beltLiveInterleaveStamp = new Uint32Array(0);
let _beltOreAllowStamp = new Uint32Array(0);
let _beltOreSolidVal = new Int8Array(0);
let _beltOreSolidStamp = new Uint32Array(0);
let _beltHardBlockedStamp = new Uint32Array(0);
let _beltWaterProtStamp = new Uint32Array(0);
let _beltWaterFillVal = new Int8Array(0);
let _beltWaterFillStamp = new Uint32Array(0);
let _beltPoolStamp = 0;

function acquireBeltAStarPool(totalCells: number): number {
  if (totalCells > _beltPoolCells) {
    const cap = Math.max(totalCells, 32768);
    _beltPoolCells = cap;
    _beltBestG = new Float64Array(cap * 5);
    _beltBestGStamp = new Uint32Array(cap * 5);
    _beltClearVal = new Int8Array(cap);
    _beltClearStamp = new Uint32Array(cap);
    _beltVisitedStamp = new Uint32Array(cap);
    _beltAvoidStamp = new Uint32Array(cap);
    _beltTdMask = new Uint8Array(cap);
    _beltTdStamp = new Uint32Array(cap);
    _beltLiveTileMask = new Uint8Array(cap);
    _beltLiveTileStamp = new Uint32Array(cap);
    _beltLiveInterleaveMask = new Uint8Array(cap);
    _beltLiveInterleaveStamp = new Uint32Array(cap);
    _beltOreAllowStamp = new Uint32Array(cap);
    _beltOreSolidVal = new Int8Array(cap);
    _beltOreSolidStamp = new Uint32Array(cap);
    _beltHardBlockedStamp = new Uint32Array(cap);
    _beltWaterProtStamp = new Uint32Array(cap);
    _beltWaterFillVal = new Int8Array(cap);
    _beltWaterFillStamp = new Uint32Array(cap);
    _beltPoolStamp = 0;
  }
  _beltPoolStamp = (_beltPoolStamp + 1) >>> 0;
  if (_beltPoolStamp === 0) {
    _beltBestGStamp.fill(0);
    _beltClearStamp.fill(0);
    _beltVisitedStamp.fill(0);
    _beltAvoidStamp.fill(0);
    _beltTdStamp.fill(0);
    _beltLiveTileStamp.fill(0);
    _beltLiveInterleaveStamp.fill(0);
    _beltOreAllowStamp.fill(0);
    _beltOreSolidStamp.fill(0);
    _beltHardBlockedStamp.fill(0);
    _beltWaterProtStamp.fill(0);
    _beltWaterFillStamp.fill(0);
    _beltPoolStamp = 1;
  }
  return _beltPoolStamp;
}

/**
 * Returns true if any live perpendicular neighbor (`(tunnelDir + 1) & 3` or `(tunnelDir + 3) & 3`)
 * holds a surface-outputting `belt`, `splitter`, or `output`-role `tunnel` pointing directly into
 * `(gx, gz)`, which would sideload an underground belt hood placed at `(gx, gz)` facing `tunnelDir`
 * and block one belt lane. Diving `input`-role tunnels pass underground and do not feed the surface tile ahead.
 */
export function hasPerpBeltFeederInto(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  tunnelDir: CapytorioDirection
): boolean {
  const leftDir = ((tunnelDir + 3) & 3) as CapytorioDirection;
  const rightDir = ((tunnelDir + 1) & 3) as CapytorioDirection;
  // Neighbor on the left side points right (`rightDir`) into (gx, gz)
  const lx = gx + CAPYTORIO_DIR_DX[leftDir];
  const lz = gz + CAPYTORIO_DIR_DZ[leftDir];
  const lm = engine.getMachineAt(lx, lz);
  if (
    lm &&
    lm.dir === rightDir &&
    (lm.type === 'belt' ||
      lm.type === 'splitter' ||
      (lm.type === 'tunnel' && engine.getTunnelRole(lm) === 'output'))
  ) {
    return true;
  }
  // Neighbor on the right side points left (`leftDir`) into (gx, gz)
  const rx = gx + CAPYTORIO_DIR_DX[rightDir];
  const rz = gz + CAPYTORIO_DIR_DZ[rightDir];
  const rm = engine.getMachineAt(rx, rz);
  if (
    rm &&
    rm.dir === leftDir &&
    (rm.type === 'belt' ||
      rm.type === 'splitter' ||
      (rm.type === 'tunnel' && engine.getTunnelRole(rm) === 'output'))
  ) {
    return true;
  }
  return false;
}

/**
 * Deterministic binary-heap A* orthogonal belt router with Underground belt (`underground_belt`) support.
 * - Strictly forbids routing surface belts OR underground spans over solid ore tiles unless explicitly
 *   whitelisted in `allowedOreTiles` (for a mining module's own shortest straight ore-exit strip).
 * - Automatically weaves Underground belt pairs (spanning 1..4 skipped tiles by default) cleanly under
 *   narrow water channels or existing perpendicular belts whenever a clean surface path is blocked or longer.
 * - Enforces straight inline tunnel entry (`d === cur.dir`) and rejects perpendicular side-feeders into
 *   underground hoods unless `allowIntentionalTunnelSideload` is explicitly enabled.
 * - Optionally supports conditional landfill (`landfillOptions`) across non-protected water when constrained.
 */
export function routeBeltWithTunnels(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blocked: ReadonlySet<string>,
  allowTunnels: boolean = true,
  maxExpansions: number = 44000,
  maxTunnelGap: number = 4,
  softAvoidSet?: ReadonlySet<string>,
  softAvoidPenalty: number = 14,
  allowedOreTiles?: ReadonlySet<string>,
  landfillOptions?: TutorialLandfillOptions,
  goalTunnelExitDir?: CapytorioDirection,
  longitudinalAvoidDir?: CapytorioDirection,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  behindModuleMode: 'hard' | 'graded_soft' = 'hard',
  allowIntentionalTunnelSideload: boolean = false
): BeltRouteWithTunnelsResult | null {
  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [{ gx: start.gx, gz: start.gz }], tunnels: [] };
  }

  const hasRawBehindStrips = Boolean(behindModuleStrips && behindModuleStrips.length > 0);
  const spanHint = Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz);
  const basePad = spanHint > 200 ? 64 : 48;
  const pad = hasRawBehindStrips
    ? Math.max(basePad, behindModuleMode === 'hard' ? 96 : 64)
    : basePad;
  const hWeight = spanHint > 180 ? 1.08 : 1.0;
  const minGx = Math.min(start.gx, goal.gx) - pad;
  const maxGx = Math.max(start.gx, goal.gx) + pad;
  const minGz = Math.min(start.gz, goal.gz) - pad;
  const maxGz = Math.max(start.gz, goal.gz) + pad;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  const activeBehindStrips: BehindModuleExclusionStrip[] = [];
  if (behindModuleStrips && behindModuleStrips.length > 0) {
    for (let i = 0; i < behindModuleStrips.length; i++) {
      const s = behindModuleStrips[i];
      const r = s.rect;
      if (r.gx + r.width - 1 < minGx || r.gx > maxGx || r.gz + r.height - 1 < minGz || r.gz > maxGz) {
        continue;
      }
      activeBehindStrips.push(s);
    }
  }
  const hasBehindStrips = activeBehindStrips.length > 0;
  const hardBehindMode = hasBehindStrips && behindModuleMode === 'hard';
  const softBehindMode = hasBehindStrips && behindModuleMode === 'graded_soft';

  const getBehindModuleDist = (gx: number, gz: number): number => {
    if (!hasBehindStrips) return -1;
    if (
      Math.abs(gx - start.gx) + Math.abs(gz - start.gz) <= 2 ||
      Math.abs(gx - goal.gx) + Math.abs(gz - goal.gz) <= 2
    ) {
      return -1;
    }
    let minD = -1;
    for (let i = 0; i < activeBehindStrips.length; i++) {
      const s = activeBehindStrips[i];
      const r = s.rect;
      if (gx >= r.gx && gx < r.gx + r.width && gz >= r.gz && gz < r.gz + r.height) {
        const d = Math.max(0, gx * s.outwardDx + gz * s.outwardDz - s.originOutwardCoord);
        if (minD < 0 || d < minD) minD = d;
      }
    }
    return minD;
  };

  const stamp = acquireBeltAStarPool(totalCells);
  const bestG = _beltBestG;
  const bestGStamp = _beltBestGStamp;
  const clearVal = _beltClearVal;
  const clearStamp = _beltClearStamp;
  const visitedStamp = _beltVisitedStamp;
  const avoidStamp = _beltAvoidStamp;
  const tdMask = _beltTdMask;
  const tdStamp = _beltTdStamp;
  const liveTileMask = _beltLiveTileMask;
  const liveTileStamp = _beltLiveTileStamp;
  const liveInterleaveMask = _beltLiveInterleaveMask;
  const liveInterleaveStamp = _beltLiveInterleaveStamp;
  const oreAllowStamp = _beltOreAllowStamp;
  const oreSolidVal = _beltOreSolidVal;
  const oreSolidStamp = _beltOreSolidStamp;
  const hardBlockedStamp = _beltHardBlockedStamp;
  const waterProtStamp = _beltWaterProtStamp;
  const waterFillVal = _beltWaterFillVal;
  const waterFillStamp = _beltWaterFillStamp;

  const hasSoftAvoid = Boolean(softAvoidSet && softAvoidSet.size > 0 && softAvoidPenalty > 0);
  const allowLandfill = Boolean(landfillOptions?.enabled);
  const landfillTileCost = landfillOptions?.tileCost ?? 18;
  const landfillMaxTiles = landfillOptions?.maxTiles ?? 48;
  let hasAnyTdBlocked = false;
  let hasLiveTunnels = false;
  let hasLiveInterleave = false;

  const startIdx = (start.gz - minGz) * spanX + (start.gx - minGx);
  const goalIdx = (goal.gz - minGz) * spanX + (goal.gx - minGx);

  // Pre-index `blocked` (`gx,gz` and `gx,gz|td<d>`) into stamped flat arrays once so the
  // A* inner loop performs zero template-string allocations and zero Set lookups.
  if (blocked.size > 0) {
    for (const key of blocked) {
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const pipe = key.indexOf('|', comma + 1);
      const gx = Number(key.slice(0, comma));
      const gz = Number(pipe === -1 ? key.slice(comma + 1) : key.slice(comma + 1, pipe));
      if (gx < minGx || gx > maxGx || gz < minGz || gz > maxGz) continue;
      const idx = (gz - minGz) * spanX + (gx - minGx);
      if (pipe === -1) {
        clearStamp[idx] = stamp;
        clearVal[idx] = 2;
        hardBlockedStamp[idx] = stamp;
      } else if (
        pipe + 3 < key.length &&
        key.charCodeAt(pipe + 1) === 116 && // 't'
        key.charCodeAt(pipe + 2) === 100 // 'd'
      ) {
        const d = key.charCodeAt(pipe + 3) - 48;
        if (d >= 0 && d < 4) {
          if (tdStamp[idx] !== stamp) {
            tdStamp[idx] = stamp;
            tdMask[idx] = 1 << d;
          } else {
            tdMask[idx] |= 1 << d;
          }
          hasAnyTdBlocked = true;
        }
      }
    }
  }

  if (allowedOreTiles && allowedOreTiles.size > 0) {
    for (const key of allowedOreTiles) {
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const gx = Number(key.slice(0, comma));
      const gz = Number(key.slice(comma + 1));
      if (gx < minGx || gx > maxGx || gz < minGz || gz > maxGz) continue;
      oreAllowStamp[(gz - minGz) * spanX + (gx - minGx)] = stamp;
    }
  }

  if (allowLandfill && landfillOptions?.protectedWaterTiles && landfillOptions.protectedWaterTiles.size > 0) {
    for (const key of landfillOptions.protectedWaterTiles) {
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const gx = Number(key.slice(0, comma));
      const gz = Number(key.slice(comma + 1));
      if (gx < minGx || gx > maxGx || gz < minGz || gz > maxGz) continue;
      waterProtStamp[(gz - minGz) * spanX + (gx - minGx)] = stamp;
    }
  }

  if (hasSoftAvoid && softAvoidSet) {
    for (const key of softAvoidSet) {
      const comma = key.indexOf(',');
      if (comma <= 0) continue;
      const gx = Number(key.slice(0, comma));
      const gz = Number(key.slice(comma + 1));
      if (gx < minGx || gx > maxGx || gz < minGz || gz > maxGz) continue;
      avoidStamp[(gz - minGz) * spanX + (gx - minGx)] = stamp;
    }
  }

  // Prevent newly routed surface belts from stepping onto an empty tile that an existing live
  // dead-end belt, tunnel exit, splitter output, or inserter drop points directly into (which
  // would side-load foreign items and permanently contaminate the routed line). Tunnels can
  // still jump cleanly over such tiles because underground spans bypass `clearVal`.
  const markForeignEjectorTile = (fx: number, fz: number): void => {
    if (fx < minGx || fx > maxGx || fz < minGz || fz > maxGz) return;
    const fIdx = (fz - minGz) * spanX + (fx - minGx);
    if (fIdx === startIdx || fIdx === goalIdx) return;
    if (!engine.getMachineAt(fx, fz)) {
      clearStamp[fIdx] = stamp;
      clearVal[fIdx] = 2;
      hardBlockedStamp[fIdx] = stamp;
    }
  };

  const maxCheckSpan = maxTunnelGap + 1;
  if (engine.machines.size > 0) {
    const cullMinGx = minGx - 12;
    const cullMaxGx = maxGx + 12;
    const cullMinGz = minGz - 12;
    const cullMaxGz = maxGz + 12;
    for (const m of engine.machines.values()) {
      if (m.gx < cullMinGx || m.gx > cullMaxGx || m.gz < cullMinGz || m.gz > cullMaxGz) {
        continue;
      }
      if (m.type === 'belt') {
        markForeignEjectorTile(
          m.gx + CAPYTORIO_DIR_DX[m.dir],
          m.gz + CAPYTORIO_DIR_DZ[m.dir]
        );
      } else if (m.type === 'tunnel') {
        const dx = CAPYTORIO_DIR_DX[m.dir];
        const dz = CAPYTORIO_DIR_DZ[m.dir];
        const dBit = 1 << m.dir;
        if (m.gx >= minGx && m.gx <= maxGx && m.gz >= minGz && m.gz <= maxGz) {
          const tIdx = (m.gz - minGz) * spanX + (m.gx - minGx);
          if (liveTileStamp[tIdx] !== stamp) {
            liveTileStamp[tIdx] = stamp;
            liveTileMask[tIdx] = dBit;
          } else {
            liveTileMask[tIdx] |= dBit;
          }
          hasLiveTunnels = true;
        }
        // Pre-mark all intermediate tiles between this tunnel and any downstream same-dir live tunnel
        // within `maxCheckSpan` so the A* inner loop checks live interleaving in O(1).
        if (allowTunnels) {
          for (let dist = 2; dist <= maxCheckSpan; dist++) {
            const tx = m.gx + dx * dist;
            const tz = m.gz + dz * dist;
            const tm = engine.getMachineAt(tx, tz);
            if (tm && tm.type === 'tunnel' && tm.dir === m.dir) {
              for (let s = 1; s < dist; s++) {
                const ix = m.gx + dx * s;
                const iz = m.gz + dz * s;
                if (ix >= minGx && ix <= maxGx && iz >= minGz && iz <= maxGz) {
                  const iIdx = (iz - minGz) * spanX + (ix - minGx);
                  if (liveInterleaveStamp[iIdx] !== stamp) {
                    liveInterleaveStamp[iIdx] = stamp;
                    liveInterleaveMask[iIdx] = dBit;
                  } else {
                    liveInterleaveMask[iIdx] |= dBit;
                  }
                  hasLiveInterleave = true;
                }
              }
            }
          }
        }
        // Only underground tunnel EXIT hoods discharge onto the surface tile ahead; paired ENTRY
        // hoods dive underground and leave the surface tile ahead completely safe to cross!
        const variant = m.variantItemId ?? 'underground_belt';
        const maxSpan =
          variant === 'express_underground_belt' || variant === 'turbo_underground_belt'
            ? 9
            : variant === 'fast_underground_belt'
              ? 7
              : 5;
        let upstreamCount = 0;
        let curGx = m.gx;
        let curGz = m.gz;
        for (let hop = 0; hop < 16; hop++) {
          let foundPrev = false;
          for (let dist = 1; dist <= maxSpan; dist++) {
            const prevM = engine.getMachineAt(curGx - dx * dist, curGz - dz * dist);
            if (
              prevM &&
              prevM.type === 'tunnel' &&
              prevM.dir === m.dir &&
              (prevM.variantItemId ?? 'underground_belt') === variant
            ) {
              upstreamCount++;
              curGx = prevM.gx;
              curGz = prevM.gz;
              foundPrev = true;
              break;
            }
          }
          if (!foundPrev) break;
        }
        let isPairedEntry = false;
        if ((upstreamCount & 1) === 0) {
          for (let dist = 1; dist <= maxSpan; dist++) {
            const nextM = engine.getMachineAt(m.gx + dx * dist, m.gz + dz * dist);
            if (
              nextM &&
              nextM.type === 'tunnel' &&
              nextM.dir === m.dir &&
              (nextM.variantItemId ?? 'underground_belt') === variant
            ) {
              isPairedEntry = true;
              break;
            }
          }
        }
        if (!isPairedEntry) {
          markForeignEjectorTile(m.gx + dx, m.gz + dz);
        }
      } else if (m.type === 'splitter') {
        const dx = CAPYTORIO_DIR_DX[m.dir];
        const dz = CAPYTORIO_DIR_DZ[m.dir];
        markForeignEjectorTile(m.gx + dx, m.gz + dz);
        if (m.dir === 0 || m.dir === 2) {
          markForeignEjectorTile(m.gx + 1 + dx, m.gz + dz);
        } else {
          markForeignEjectorTile(m.gx + dx, m.gz + 1 + dz);
        }
      } else if (m.type === 'inserter') {
        const reach = getCapytorioInserterReach(m.variantItemId);
        markForeignEjectorTile(
          m.gx + CAPYTORIO_DIR_DX[m.dir] * reach,
          m.gz + CAPYTORIO_DIR_DZ[m.dir] * reach
        );
      }
    }
  }

  const isSolidOreBlockedCached = (gx: number, gz: number, idx: number): boolean => {
    if (oreAllowStamp[idx] === stamp) return false;
    if (oreSolidStamp[idx] === stamp) return oreSolidVal[idx] === 1;
    const solid = isSolidOreTile(gx, gz);
    oreSolidStamp[idx] = stamp;
    oreSolidVal[idx] = solid ? 1 : 2;
    return solid;
  };

  // `blocked` in-bounds coordinates are already pre-marked in `clearVal` as 2,
  // so cache misses only need the cheap apron + solid-ore + behind-module + footprint check (zero string keys).
  const isClearCached = (gx: number, gz: number, idx: number): boolean => {
    if (clearStamp[idx] === stamp) return clearVal[idx] === 1;
    const ok =
      !(hardBehindMode && getBehindModuleDist(gx, gz) >= 0) &&
      !isLandingPadApron(gx, gz) &&
      !isSolidOreBlockedCached(gx, gz, idx) &&
      engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false);
    clearStamp[idx] = stamp;
    clearVal[idx] = ok ? 1 : 2;
    return ok;
  };

  const canFillWaterCached = (gx: number, gz: number, idx: number): boolean => {
    if (!allowLandfill) return false;
    if (waterFillStamp[idx] === stamp) return waterFillVal[idx] === 1;
    const ok =
      hardBlockedStamp[idx] !== stamp &&
      waterProtStamp[idx] !== stamp &&
      !(hardBehindMode && getBehindModuleDist(gx, gz) >= 0) &&
      !isLandingPadApron(gx, gz) &&
      !isSolidOreBlockedCached(gx, gz, idx) &&
      isWaterTile(gx, gz) &&
      engine.canFootprintFit(gx, gz, 1, 1, undefined, true, false);
    waterFillStamp[idx] = stamp;
    waterFillVal[idx] = ok ? 1 : 2;
    return ok;
  };

  // Exact O(1) reachability guard: every valid path must step orthogonally out of `start`
  // (tunnels require cur.parent !== null) AND enter `goal` either from an orthogonal clear/start tile
  // or via a direct-goal underground belt exit along `goalTunnelExitDir`.
  let startHasExit = false;
  let goalHasEntry = false;
  for (let d = 0; d < 4; d++) {
    const sx = start.gx + CAPYTORIO_DIR_DX[d];
    const sz = start.gz + CAPYTORIO_DIR_DZ[d];
    if (sx >= minGx && sx <= maxGx && sz >= minGz && sz <= maxGz) {
      const sIdx = (sz - minGz) * spanX + (sx - minGx);
      if (sIdx === goalIdx || isClearCached(sx, sz, sIdx) || canFillWaterCached(sx, sz, sIdx)) {
        startHasExit = true;
        break;
      }
    }
  }
  if (!startHasExit) return null;

  for (let d = 0; d < 4; d++) {
    const gx = goal.gx + CAPYTORIO_DIR_DX[d];
    const gz = goal.gz + CAPYTORIO_DIR_DZ[d];
    if (gx >= minGx && gx <= maxGx && gz >= minGz && gz <= maxGz) {
      const gIdx = (gz - minGz) * spanX + (gx - minGx);
      if (gIdx === startIdx || isClearCached(gx, gz, gIdx) || canFillWaterCached(gx, gz, gIdx)) {
        goalHasEntry = true;
        break;
      }
    }
  }
  if (!goalHasEntry && allowTunnels && goalTunnelExitDir !== undefined) {
    const edx = CAPYTORIO_DIR_DX[goalTunnelExitDir];
    const edz = CAPYTORIO_DIR_DZ[goalTunnelExitDir];
    for (let gap = 1; gap <= maxTunnelGap; gap++) {
      const ex = goal.gx - edx * (gap + 1);
      const ez = goal.gz - edz * (gap + 1);
      if (ex >= minGx && ex <= maxGx && ez >= minGz && ez <= maxGz) {
        const eIdx = (ez - minGz) * spanX + (ex - minGx);
        if (isClearCached(ex, ez, eIdx)) {
          goalHasEntry = true;
          break;
        }
      }
    }
  }
  if (!goalHasEntry) return null;

  const open = new ObjectMinHeap<AStarNode>(256);
  const startF = Math.abs(goal.gx - start.gx) + Math.abs(goal.gz - start.gz);
  open.push(
    {
      gx: start.gx,
      gz: start.gz,
      dir: -1,
      g: 0,
      f: startF,
      parent: null,
      prevTunnel: null,
      landfillUsed: 0,
    },
    startF
  );
  const startState = startIdx * 5;
  bestGStamp[startState] = stamp;
  bestG[startState] = 0;
  visitedStamp[startIdx] = stamp;

  let expansions = 0;
  while (open.size > 0 && expansions < maxExpansions) {
    const cur = open.pop()!;
    const curIdx = (cur.gz - minGz) * spanX + (cur.gx - minGx);
    const curState = curIdx * 5 + (cur.dir + 1);
    if (bestGStamp[curState] === stamp && cur.g > bestG[curState] + 1e-6) continue;
    expansions++;

    if (curIdx === goalIdx) {
      const reversedNodes: AStarNode[] = [];
      let n: AStarNode | null = cur;
      while (n) {
        reversedNodes.push(n);
        n = n.parent;
      }
      reversedNodes.reverse();

      const path: GridCoord[] = [];
      const tunnels: PlannedTunnelPair[] = [];
      const landfillTiles: GridCoord[] = [];
      for (let i = 0; i < reversedNodes.length; i++) {
        const node = reversedNodes[i];
        if (node.tunnelFrom) {
          // Verify tunnel span genuinely crosses at least one real obstacle/blocked tile
          // (never leave an unnecessary underground jump over completely clear empty grass).
          const tf = node.tunnelFrom;
          const tdx = CAPYTORIO_DIR_DX[tf.dir];
          const tdz = CAPYTORIO_DIR_DZ[tf.dir];
          const spanLen =
            Math.abs(tf.exit.gx - tf.entry.gx) + Math.abs(tf.exit.gz - tf.entry.gz);
          let needsTunnel = false;
          for (let step = 1; step < spanLen; step++) {
            const sx = tf.entry.gx + tdx * step;
            const sz = tf.entry.gz + tdz * step;
            const sIdx = (sz - minGz) * spanX + (sx - minGx);
            if (!isClearCached(sx, sz, sIdx) || (hasSoftAvoid && avoidStamp[sIdx] === stamp)) {
              needsTunnel = true;
              break;
            }
          }
          if (needsTunnel) {
            tunnels.push(tf);
            if (tf.exit.gx !== node.gx || tf.exit.gz !== node.gz) {
              path.push({ gx: tf.exit.gx, gz: tf.exit.gz });
            }
          } else {
            for (let step = 1; step <= spanLen; step++) {
              const sx = tf.entry.gx + tdx * step;
              const sz = tf.entry.gz + tdz * step;
              if (sx !== node.gx || sz !== node.gz) {
                path.push({ gx: sx, gz: sz });
              }
            }
          }
        }
        path.push({ gx: node.gx, gz: node.gz });
        if (node.usedLandfillHere) {
          landfillTiles.push({ gx: node.gx, gz: node.gz });
        }
      }
      return landfillTiles.length > 0 ? { path, tunnels, landfillTiles } : { path, tunnels };
    }

    const curPrevTunnel = cur.tunnelFrom ? cur : (cur.prevTunnel ?? null);
    const curLandfillUsed = cur.landfillUsed ?? 0;
    const canTryTunnelFromCur =
      allowTunnels &&
      cur.parent !== null &&
      !cur.tunnelFrom &&
      !isSolidOreBlockedCached(cur.gx, cur.gz, curIdx);

    for (let d = 0; d < 4; d++) {
      // Never allow a 180-degree U-turn back onto the predecessor tile
      if (cur.dir !== -1 && d === ((cur.dir + 2) & 3)) continue;

      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;
      const nIdx = (nz - minGz) * spanX + (nx - minGx);

      // 1. Standard surface step (dry tile, or optional high-cost conditional landfill over water)
      const canSurfaceDry = nIdx === goalIdx || isClearCached(nx, nz, nIdx);
      const canSurfaceLandfill =
        !canSurfaceDry &&
        allowLandfill &&
        curLandfillUsed < landfillMaxTiles &&
        canFillWaterCached(nx, nz, nIdx);

      // Never allow stepping perpendicularly into an existing live tunnel at `goal` unless intentional
      const blockedByGoalTunnelSide =
        !allowIntentionalTunnelSideload &&
        nIdx === goalIdx &&
        (() => {
          const gm = engine.getMachineAt(nx, nz);
          return Boolean(gm && gm.type === 'tunnel' && gm.dir !== d);
        })();

      if ((canSurfaceDry || canSurfaceLandfill) && !blockedByGoalTunnelSide) {
        let turnCost = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;
        // Discourage tight 1-3 tile hairpin U-turns when a straighter path exists
        if (turnCost > 0 && cur.parent) {
          const revDir = (d + 2) & 3;
          let anc: AStarNode | null = cur.parent;
          for (let back = 0; back < 3 && anc; back++) {
            if (anc.dir === revDir) {
              turnCost += 2.2;
              break;
            }
            if (anc.dir !== cur.dir) break;
            anc = anc.parent;
          }
        }
        const isLongitudinalStep =
          longitudinalAvoidDir !== undefined &&
          (d === longitudinalAvoidDir || d === ((longitudinalAvoidDir + 2) & 3));
        const touchesSoftAvoid =
          hasSoftAvoid &&
          ((nIdx !== goalIdx && avoidStamp[nIdx] === stamp) ||
            (isLongitudinalStep && avoidStamp[curIdx] === stamp));
        let avoidCost = touchesSoftAvoid
          ? longitudinalAvoidDir !== undefined
            ? isLongitudinalStep
              ? Math.max(120, softAvoidPenalty)
              : 0.25
            : softAvoidPenalty
          : 0;
        if (softBehindMode && nIdx !== goalIdx) {
          const bmDist = getBehindModuleDist(nx, nz);
          if (bmDist >= 0) {
            avoidCost += Math.max(40, 420 - bmDist * 3);
          }
        }
        const fillCost = canSurfaceLandfill ? landfillTileCost : 0;
        const ng = cur.g + 1 + turnCost + avoidCost + fillCost;
        const nState = nIdx * 5 + (d + 1);
        if (bestGStamp[nState] !== stamp || ng < bestG[nState] - 1e-6) {
          if (visitedStamp[nIdx] !== stamp || !isTileOnAncestorChain(cur, nx, nz)) {
            bestGStamp[nState] = stamp;
            bestG[nState] = ng;
            visitedStamp[nIdx] = stamp;
            const h = Math.abs(goal.gx - nx) + Math.abs(goal.gz - nz);
            const nf = ng + h * hWeight;
            open.push(
              {
                gx: nx,
                gz: nz,
                dir: d,
                g: ng,
                f: nf,
                parent: cur,
                prevTunnel: curPrevTunnel,
                landfillUsed: canSurfaceLandfill ? curLandfillUsed + 1 : curLandfillUsed,
                usedLandfillHere: canSurfaceLandfill,
              },
              nf
            );
          }
        }
      }

      // 2. Underground belt jump over 1..maxTunnelGap blocked/water tiles (NEVER over solid ore or hard behind-module runways!)
      // Strictly enforce inline approach (`d === cur.dir`) so a turning belt NEVER enters the side
      // of an underground entrance hood and blocks half the belt unless explicitly opted in.
      if (
        canTryTunnelFromCur &&
        !canSurfaceDry &&
        (allowIntentionalTunnelSideload || d === cur.dir)
      ) {
        const dBit = 1 << d;
        // Entry checks independent of gap: reject collinear interleaving or live perpendicular side-feeders at cur
        if (
          (hasAnyTdBlocked && tdStamp[curIdx] === stamp && (tdMask[curIdx] & dBit) !== 0) ||
          (hasLiveInterleave &&
            liveInterleaveStamp[curIdx] === stamp &&
            (liveInterleaveMask[curIdx] & dBit) !== 0) ||
          (!allowIntentionalTunnelSideload &&
            hasPerpBeltFeederInto(engine, cur.gx, cur.gz, d as CapytorioDirection))
        ) {
          continue;
        }
        const turnCost = cur.dir !== -1 && cur.dir !== d ? 0.5 : 0;
        for (let gap = 1; gap <= maxTunnelGap; gap++) {
          const exitGx = cur.gx + dx * (gap + 1);
          const exitGz = cur.gz + dz * (gap + 1);
          if (exitGx < minGx || exitGx > maxGx || exitGz < minGz || exitGz > maxGz) {
            break;
          }

          const exitIdx = (exitGz - minGz) * spanX + (exitGx - minGx);
          const isDirectGoalExit =
            exitIdx === goalIdx && goalTunnelExitDir !== undefined && d === goalTunnelExitDir;

          if (!isDirectGoalExit) {
            const afterGx = exitGx + dx;
            const afterGz = exitGz + dz;
            if (afterGx < minGx || afterGx > maxGx || afterGz < minGz || afterGz > maxGz) {
              break;
            }
            const afterIdx = (afterGz - minGz) * spanX + (afterGx - minGx);
            const ng = cur.g + gap + 2 + 4.5 + turnCost;
            const afterState = afterIdx * 5 + (d + 1);
            if (bestGStamp[afterState] === stamp && ng >= bestG[afterState] - 1e-6) continue;

            if (exitIdx === goalIdx || !isClearCached(exitGx, exitGz, exitIdx)) continue;
            if (afterIdx !== goalIdx && !isClearCached(afterGx, afterGz, afterIdx)) continue;
            if (!allowIntentionalTunnelSideload && afterIdx === goalIdx) {
              const gm = engine.getMachineAt(afterGx, afterGz);
              if (gm && gm.type === 'tunnel' && gm.dir !== d) continue;
            }

            if (
              (hasAnyTdBlocked && tdStamp[exitIdx] === stamp && (tdMask[exitIdx] & dBit) !== 0) ||
              (hasLiveInterleave &&
                liveInterleaveStamp[exitIdx] === stamp &&
                (liveInterleaveMask[exitIdx] & dBit) !== 0) ||
              (!allowIntentionalTunnelSideload &&
                hasPerpBeltFeederInto(engine, exitGx, exitGz, d as CapytorioDirection))
            ) {
              continue;
            }

            let spanValid = true;
            let hasObstacle = false;
            for (let step = 1; step <= gap; step++) {
              const sx = cur.gx + dx * step;
              const sz = cur.gz + dz * step;
              if ((sx === goal.gx && sz === goal.gz) || isLandingPadCenter(sx, sz)) {
                spanValid = false;
                break;
              }
              if (hardBehindMode && getBehindModuleDist(sx, sz) >= 0) {
                spanValid = false;
                break;
              }
              const sIdx = (sz - minGz) * spanX + (sx - minGx);
              // Strictly forbid underground belt spans crossing solid ore patches!
              if (isSolidOreBlockedCached(sx, sz, sIdx)) {
                spanValid = false;
                break;
              }
              if (
                (hasLiveTunnels && liveTileStamp[sIdx] === stamp && (liveTileMask[sIdx] & dBit) !== 0) ||
                (hasAnyTdBlocked && tdStamp[sIdx] === stamp && (tdMask[sIdx] & dBit) !== 0) ||
                (curPrevTunnel !== null && hasSameDirAncestorTunnelHood(curPrevTunnel, sx, sz, d))
              ) {
                spanValid = false;
                break;
              }
              if (!isClearCached(sx, sz, sIdx)) {
                hasObstacle = true;
              }
            }
            if (!spanValid || !hasObstacle) continue;

            if (
              (visitedStamp[exitIdx] === stamp && isTileOnAncestorChain(cur, exitGx, exitGz)) ||
              (visitedStamp[afterIdx] === stamp && isTileOnAncestorChain(cur, afterGx, afterGz))
            ) {
              continue;
            }

            bestGStamp[afterState] = stamp;
            bestG[afterState] = ng;
            visitedStamp[exitIdx] = stamp;
            visitedStamp[afterIdx] = stamp;

            const h = Math.abs(goal.gx - afterGx) + Math.abs(goal.gz - afterGz);
            const nf = ng + h * hWeight;
            open.push(
              {
                gx: afterGx,
                gz: afterGz,
                dir: d,
                g: ng,
                f: nf,
                parent: cur,
                prevTunnel: curPrevTunnel,
                landfillUsed: curLandfillUsed,
                tunnelFrom: {
                  entry: { gx: cur.gx, gz: cur.gz },
                  exit: { gx: exitGx, gz: exitGz },
                  dir: d as CapytorioDirection,
                },
              },
              nf
            );
          } else {
            // Direct tunnel exit onto `goal` facing `goalTunnelExitDir` (discharging directly into a port)
            const ng = cur.g + gap + 1 + 4.5 + turnCost;
            const exitState = exitIdx * 5 + (d + 1);
            if (bestGStamp[exitState] === stamp && ng >= bestG[exitState] - 1e-6) continue;
            if (!isClearCached(exitGx, exitGz, exitIdx)) continue;
            if (
              (hasAnyTdBlocked && tdStamp[exitIdx] === stamp && (tdMask[exitIdx] & dBit) !== 0) ||
              (hasLiveInterleave &&
                liveInterleaveStamp[exitIdx] === stamp &&
                (liveInterleaveMask[exitIdx] & dBit) !== 0) ||
              (!allowIntentionalTunnelSideload &&
                hasPerpBeltFeederInto(engine, exitGx, exitGz, d as CapytorioDirection))
            ) {
              continue;
            }

            let spanValid = true;
            let hasObstacle = false;
            for (let step = 1; step <= gap; step++) {
              const sx = cur.gx + dx * step;
              const sz = cur.gz + dz * step;
              if ((sx === goal.gx && sz === goal.gz) || isLandingPadCenter(sx, sz)) {
                spanValid = false;
                break;
              }
              const sIdx = (sz - minGz) * spanX + (sx - minGx);
              if (isSolidOreBlockedCached(sx, sz, sIdx)) {
                spanValid = false;
                break;
              }
              if (
                (hasLiveTunnels && liveTileStamp[sIdx] === stamp && (liveTileMask[sIdx] & dBit) !== 0) ||
                (hasAnyTdBlocked && tdStamp[sIdx] === stamp && (tdMask[sIdx] & dBit) !== 0) ||
                (curPrevTunnel !== null && hasSameDirAncestorTunnelHood(curPrevTunnel, sx, sz, d))
              ) {
                spanValid = false;
                break;
              }
              if (!isClearCached(sx, sz, sIdx)) {
                hasObstacle = true;
              }
            }
            if (!spanValid || !hasObstacle) continue;
            if (visitedStamp[exitIdx] === stamp && isTileOnAncestorChain(cur, exitGx, exitGz)) {
              continue;
            }

            bestGStamp[exitState] = stamp;
            bestG[exitState] = ng;
            visitedStamp[exitIdx] = stamp;
            open.push(
              {
                gx: exitGx,
                gz: exitGz,
                dir: d,
                g: ng,
                f: ng,
                parent: cur,
                prevTunnel: curPrevTunnel,
                landfillUsed: curLandfillUsed,
                tunnelFrom: {
                  entry: { gx: cur.gx, gz: cur.gz },
                  exit: { gx: exitGx, gz: exitGz },
                  dir: d as CapytorioDirection,
                },
              },
              ng
            );
          }
        }
      }
    }
  }

  return null;
}

/**
 * Reserves directional underground-span markers (`${gx},${gz}|td${dir}`) for every tile along
 * `[entry..exit]` of `tunnels` inside `reserved`. This prevents subsequent `routeBeltWithTunnels`
 * calls in the same multi-belt plan from interleaving a collinear same-direction underground belt
 * while still allowing perpendicular belts and tunnels to cross freely.
 */
export function reserveBeltTunnelSpans(
  reserved: Set<string>,
  tunnels: readonly PlannedTunnelPair[]
): void {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    const dx = CAPYTORIO_DIR_DX[t.dir];
    const dz = CAPYTORIO_DIR_DZ[t.dir];
    const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
    for (let s = 0; s <= span; s++) {
      reserved.add(`${t.entry.gx + dx * s},${t.entry.gz + dz * s}|td${t.dir}`);
    }
  }
}

/**
 * Post-pass optimizer for long straight surface belt runs (`>= minStraightRun` collinear tiles):
 * collapses interior 6-tile straight spans (`entry` + 4 skipped underground tiles + `exit`, separated
 * by 5 surface belts so `entry2 - exit1 = 6 > maxSpan = 5` and every pair stays 100% isolated from
 * collinear chain-parity coupling) into paired `underground_belt` hops.
 */
export function compactStraightBeltRunWithUndergrounds(
  engine: CapytorioFactoryEngine,
  route: BeltRouteWithTunnelsResult,
  blocked: ReadonlySet<string>,
  minStraightRun: number = 14
): BeltRouteWithTunnelsResult {
  const path = route.path;
  if (path.length < minStraightRun) return route;

  const existingTunnelTiles = new Set<string>();
  for (let i = 0; i < route.tunnels.length; i++) {
    const t = route.tunnels[i];
    existingTunnelTiles.add(tileKey(t.entry.gx, t.entry.gz));
    existingTunnelTiles.add(tileKey(t.exit.gx, t.exit.gz));
  }

  const dirForStep = (a: GridCoord, b: GridCoord): CapytorioDirection | null => {
    const dx = b.gx - a.gx;
    const dz = b.gz - a.gz;
    if (Math.abs(dx) + Math.abs(dz) !== 1) return null;
    if (dx === 1) return 1;
    if (dx === -1) return 3;
    if (dz === 1) return 2;
    return 0;
  };

  const canPlaceCompactHop = (entry: GridCoord, exit: GridCoord, d: CapytorioDirection): boolean => {
    const dx = CAPYTORIO_DIR_DX[d];
    const dz = CAPYTORIO_DIR_DZ[d];
    // Reject if any planned same-direction tunnel tag or existing tunnel sits within 6 tiles (> maxSpan=5)
    for (let s = -6; s <= 11; s++) {
      const gx = entry.gx + dx * s;
      const gz = entry.gz + dz * s;
      if (blocked.has(`${gx},${gz}|td${d}`)) return false;
      if (existingTunnelTiles.has(tileKey(gx, gz))) return false;
    }
    // Check live engine same-direction tunnels within 6 tiles of entry or exit to prevent chain coupling,
    // and never place a tunnel hood where a live perpendicular belt/splitter feeds into its side.
    for (const pt of [entry, exit]) {
      if (hasPerpBeltFeederInto(engine, pt.gx, pt.gz, d)) return false;
      for (let s = -6; s <= 6; s++) {
        if (s === 0) continue;
        const m = engine.getMachineAt(pt.gx + dx * s, pt.gz + dz * s);
        if (m && m.type === 'tunnel' && m.dir === d) return false;
      }
    }
    return true;
  };

  const newPath: GridCoord[] = [];
  const newTunnels: PlannedTunnelPair[] = [...route.tunnels];
  let idx = 0;

  while (idx < path.length) {
    // Check if a straight surface run begins at idx
    if (
      idx + minStraightRun - 1 < path.length &&
      !existingTunnelTiles.has(tileKey(path[idx].gx, path[idx].gz))
    ) {
      const d = dirForStep(path[idx], path[idx + 1]);
      if (d !== null) {
        let end = idx + 1;
        while (
          end + 1 < path.length &&
          !existingTunnelTiles.has(tileKey(path[end].gx, path[end].gz)) &&
          !existingTunnelTiles.has(tileKey(path[end + 1].gx, path[end + 1].gz)) &&
          dirForStep(path[end], path[end + 1]) === d
        ) {
          end++;
        }
        const runLen = end - idx + 1;
        if (runLen >= minStraightRun) {
          // Keep leading 2 tiles as surface belts so turns/ports stay clean
          newPath.push(path[idx], path[idx + 1]);
          let cur = idx + 2;
          // Leave at least 2 trailing surface belts before `end`
          while (cur + 5 <= end - 2) {
            const entry = path[cur];
            const exit = path[cur + 5];
            if (canPlaceCompactHop(entry, exit, d)) {
              newPath.push(entry, exit);
              newTunnels.push({ entry, exit, dir: d });
              existingTunnelTiles.add(tileKey(entry.gx, entry.gz));
              existingTunnelTiles.add(tileKey(exit.gx, exit.gz));
              // Emit 5 surface belts after `exit` so next `entry` is 6 tiles away (> maxSpan=5),
              // guaranteeing 100% isolated tunnel pairs with zero chain parity coupling.
              cur += 6;
              for (let pad = 0; pad < 5 && cur <= end - 2; pad++) {
                newPath.push(path[cur]);
                cur += 1;
              }
            } else {
              newPath.push(path[cur]);
              cur += 1;
            }
          }
          while (cur <= end) {
            newPath.push(path[cur]);
            cur += 1;
          }
          idx = end + 1;
          continue;
        }
      }
    }
    newPath.push(path[idx]);
    idx += 1;
  }

  return {
    path: newPath,
    tunnels: newTunnels,
  };
}

/**
 * Backwards-compatible surface-only orthogonal belt router.
 */
export function routeOrthogonalBeltPath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blocked: ReadonlySet<string>,
  maxExpansions: number = 44000
): GridCoord[] | null {
  const res = routeBeltWithTunnels(engine, start, goal, blocked, false, maxExpansions);
  return res ? res.path : null;
}

// ---------------------------------------------------------------------------
// 2. Fluid Pipe + Pipe-to-Ground Router
// ---------------------------------------------------------------------------

interface PipeAStarNode {
  gx: number;
  gz: number;
  dir: number; // -1 for start, 0..3 for arrival dir
  g: number;
  f: number;
  parent: PipeAStarNode | null;
  tunnelFrom: GridCoord | null;
  tunnelDir: CapytorioDirection | null;
  landfillUsed?: number;
  usedLandfillHere?: boolean;
}

/**
 * Deterministic post-pass optimizer for straight fluid pipelines:
 * Compacts every maximal straight interior surface run (`>= minStraightRun` tiles, default 5)
 * into tightly chained back-to-back `pipe_to_ground` pairs (max span `maxUndergroundSpan` = 10,
 * zero surface pipes between consecutive pairs, and even-split tails for lengths 12..15 so
 * 100% of interior straight tiles become clean underground pairs).
 * Keeps start/goal endpoints, 90-degree corners, and existing obstacle-jump tunnels intact.
 */
export function compactStraightPipeRunWithUndergrounds(
  engine: CapytorioFactoryEngine,
  route: PipeRouteWithUndergroundsResult,
  blockedTiles: ReadonlySet<string>,
  maxUndergroundSpan: number = CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  expectedFluidId?: CapytorioFluidId | null,
  minStraightRun: number = 5,
  allowedOreTiles?: ReadonlySet<string>
): PipeRouteWithUndergroundsResult {
  const path = route.path;
  if (path.length < minStraightRun + 2) return route;

  const existingTunnelKeys = new Set<string>();
  for (let i = 0; i < route.tunnels.length; i++) {
    const t = route.tunnels[i];
    existingTunnelKeys.add(tileKey(t.entry.gx, t.entry.gz));
    existingTunnelKeys.add(tileKey(t.exit.gx, t.exit.gz));
  }

  const stepDir = (a: GridCoord, b: GridCoord): CapytorioDirection | null => {
    const dx = b.gx - a.gx;
    const dz = b.gz - a.gz;
    if (Math.abs(dx) + Math.abs(dz) !== 1) return null;
    if (dx === 1) return 1;
    if (dx === -1) return 3;
    if (dz === 1) return 2;
    return 0;
  };

  const canPlaceCompactPipePair = (
    entry: GridCoord,
    exit: GridCoord,
    d: CapytorioDirection,
    span: number
  ): boolean => {
    const dx = CAPYTORIO_DIR_DX[d];
    const dz = CAPYTORIO_DIR_DZ[d];
    const axisTag = d & 1;

    const entryMix = engine.fluidNetwork.checkFluidMixingForPlacement(
      'chest',
      'pipe_to_ground',
      entry.gx,
      entry.gz,
      d,
      undefined,
      undefined,
      expectedFluidId
    );
    if (!entryMix.ok) return false;

    const exitDir = oppositeFluidDir(d);
    const exitMix = engine.fluidNetwork.checkFluidMixingForPlacement(
      'chest',
      'pipe_to_ground',
      exit.gx,
      exit.gz,
      exitDir,
      undefined,
      undefined,
      expectedFluidId
    );
    if (!exitMix.ok) return false;

    for (let s = 0; s <= span; s++) {
      const mx = entry.gx + dx * s;
      const mz = entry.gz + dz * s;
      const mk = tileKey(mx, mz);
      if (isSolidOreTile(mx, mz) && !allowedOreTiles?.has(mk)) {
        return false;
      }
      if (s > 0 && s < span) {
        if (blockedTiles.has(`${mx},${mz}|ptd${axisTag}`)) return false;
        const existing = engine.getMachineAt(mx, mz);
        if (existing && getMachineVariant(existing) === 'pipe_to_ground') return false;
      }
    }
    return true;
  };

  // Identify indices `i` in `1 .. path.length - 2` that are pure collinear interior surface tiles
  // (neither start, goal, an existing tunnel endpoint, nor a 90-degree corner).
  const isStraightInteriorSurface = (idx: number): CapytorioDirection | null => {
    if (idx <= 0 || idx >= path.length - 1) return null;
    const pt = path[idx];
    if (existingTunnelKeys.has(tileKey(pt.gx, pt.gz))) return null;
    const inDir = stepDir(path[idx - 1], pt);
    const outDir = stepDir(pt, path[idx + 1]);
    if (inDir === null || outDir === null || inDir !== outDir) return null;
    return inDir;
  };

  const newPath: GridCoord[] = [];
  const newTunnels: PlannedTunnelPair[] = [...route.tunnels];
  const minPairTiles = Math.max(4, minStraightRun);
  const maxPairTiles = Math.max(minPairTiles, maxUndergroundSpan + 1);
  let idx = 0;

  while (idx < path.length) {
    const runDir = isStraightInteriorSurface(idx);
    if (runDir !== null) {
      let end = idx;
      while (end + 1 < path.length - 1 && isStraightInteriorSurface(end + 1) === runDir) {
        end++;
      }
      const runLen = end - idx + 1;
      if (runLen >= minPairTiles) {
        let cur = idx;
        while (cur <= end) {
          const rem = end - cur + 1;
          if (rem < minPairTiles) {
            newPath.push(path[cur]);
            cur++;
            continue;
          }
          // Pick ideal tile count for this pair so 100% of any run >= 5 packs with zero leftover surface pipes:
          // - 5..11 tiles -> 1 pair (span = rem - 1)
          // - 12..15 tiles -> even split into 2 pairs (e.g. 6+6, 7+6, 7+7, 8+7)
          // - >= 16 tiles -> full max-span pair (11 tiles, leaving >= 5 tiles)
          const idealTiles =
            rem <= maxPairTiles
              ? rem
              : rem - maxPairTiles < minPairTiles
                ? Math.ceil(rem / 2)
                : maxPairTiles;

          let placed = false;
          for (let tiles = idealTiles; tiles >= minPairTiles; tiles--) {
            const span = tiles - 1;
            const entry = path[cur];
            const exit = path[cur + span];
            if (canPlaceCompactPipePair(entry, exit, runDir, span)) {
              newPath.push(entry, exit);
              newTunnels.push({ entry, exit, dir: runDir });
              cur += tiles;
              placed = true;
              break;
            }
          }
          if (!placed) {
            newPath.push(path[cur]);
            cur++;
          }
        }
        idx = end + 1;
        continue;
      }
    }
    newPath.push(path[idx]);
    idx++;
  }

  let filteredLandfill = route.landfillTiles;
  if (filteredLandfill && filteredLandfill.length > 0) {
    const keptKeys = new Set<string>();
    for (let i = 0; i < newPath.length; i++) {
      keptKeys.add(tileKey(newPath[i].gx, newPath[i].gz));
    }
    filteredLandfill = filteredLandfill.filter((pt) => keptKeys.has(tileKey(pt.gx, pt.gz)));
  }

  return filteredLandfill && filteredLandfill.length > 0
    ? { path: newPath, tunnels: newTunnels, landfillTiles: filteredLandfill }
    : { path: newPath, tunnels: newTunnels };
}

/**
 * Deterministic A* pipe router supporting surface `Pipe` segments AND `Pipe to ground` underground
 * jumps (span 2..10 tiles center-to-center) over belts, machines, water inlets, or reserved areas.
 * - Strictly forbids routing surface pipes OR underground spans over solid ore tiles unless
 *   explicitly whitelisted in `allowedOreTiles`.
 * - Automatically rejects tiles that would cause fluid mixing with incompatible fluid entities.
 * - Defaults `preferUnderground = true` and compacts every straight interior run (`>= 5` tiles)
 *   into cleanly chained back-to-back `pipe_to_ground` pairs with zero intermediate surface pipes.
 */
export function routePipeWithUndergrounds(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blockedTiles: ReadonlySet<string>,
  maxSteps: number = 9000,
  maxUndergroundSpan: number = CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
  softAvoidSet?: ReadonlySet<string>,
  softAvoidPenalty: number = 14,
  preferUnderground: boolean = true,
  expectedFluidId?: CapytorioFluidId | null,
  allowedOreTiles?: ReadonlySet<string>,
  landfillOptions?: TutorialLandfillOptions
): PipeRouteWithUndergroundsResult | null {
  engine.ensureFluidNetworkSynced();
  const pipeSpanHint = Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz);
  const pipePad = pipeSpanHint > 80 ? 40 : 24;
  const minGx = Math.min(start.gx, goal.gx) - pipePad;
  const maxGx = Math.max(start.gx, goal.gx) + pipePad;
  const minGz = Math.min(start.gz, goal.gz) - pipePad;
  const maxGz = Math.max(start.gz, goal.gz) + pipePad;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  // Flat typed-array cache for surface pipe passability: 0 = uncomputed, 1 = ok, 2 = blocked
  const surfaceOk = new Int8Array(totalCells);
  const hasSoftAvoid = Boolean(softAvoidSet && softAvoidSet.size > 0 && softAvoidPenalty > 0);
  const allowLandfill = Boolean(landfillOptions?.enabled);
  const landfillTileCost = landfillOptions?.tileCost ?? 18;
  const landfillMaxTiles = landfillOptions?.maxTiles ?? 48;
  const protectedWater = landfillOptions?.protectedWaterTiles;
  const pipeAvoidCache = hasSoftAvoid ? new Int8Array(totalCells) : null;
  const getPipeSoftAvoidCost = (gx: number, gz: number): number => {
    if (!pipeAvoidCache || !softAvoidSet) return 0;
    const cellIdx = (gz - minGz) * spanX + (gx - minGx);
    if (cellIdx < 0 || cellIdx >= totalCells) return 0;
    const cached = pipeAvoidCache[cellIdx];
    if (cached !== 0) return cached === 2 ? softAvoidPenalty : 0;
    const hit = softAvoidSet.has(tileKey(gx, gz));
    pipeAvoidCache[cellIdx] = hit ? 2 : 1;
    return hit ? softAvoidPenalty : 0;
  };

  const isOreBlocked = (gx: number, gz: number): boolean => {
    if (!isSolidOreTile(gx, gz)) return false;
    return !(allowedOreTiles && allowedOreTiles.has(tileKey(gx, gz)));
  };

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
    if (isLandingPadCenter(gx, gz)) {
      ok = false;
    } else if (!isEndpoint && blockedTiles.has(tileKey(gx, gz))) {
      ok = false;
    } else if (!isEndpoint && isOreBlocked(gx, gz)) {
      ok = false;
    } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
      ok = false;
    } else if (
      !engine.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe',
        gx,
        gz,
        0,
        undefined,
        undefined,
        expectedFluidId
      ).ok
    ) {
      ok = false;
    }

    if (cellIdx >= 0) {
      surfaceOk[cellIdx] = ok ? 1 : 2;
    }
    return ok;
  };

  const canFillWaterForPipe = (gx: number, gz: number): boolean => {
    if (!allowLandfill) return false;
    const k = tileKey(gx, gz);
    if (isLandingPadCenter(gx, gz)) return false;
    if (blockedTiles.has(k)) return false;
    if (protectedWater && protectedWater.has(k)) return false;
    if (isOreBlocked(gx, gz)) return false;
    if (!isWaterTile(gx, gz)) return false;
    if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, true, false)) return false;
    return engine.fluidNetwork.checkFluidMixingForPlacement(
      'chest',
      'pipe',
      gx,
      gz,
      0,
      undefined,
      undefined,
      expectedFluidId
    ).ok;
  };

  if (!canPlaceSurfacePipe(start.gx, start.gz) || !canPlaceSurfacePipe(goal.gx, goal.gz)) {
    return null;
  }

  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [start], tunnels: [] };
  }

  // Flat typed-array bestG indexed by cellIdx * 10 + (dir + 1) * 2 + (isTunnelExit ? 1 : 0)
  // Separating tunnel-exit states from surface-pipe states prevents A* state-space aliasing
  // when stepping out of an underground exit into the next back-to-back underground entry.
  const bestG = new Float32Array(totalCells * 10);
  bestG.fill(Infinity);

  const startCellIdx = (start.gz - minGz) * spanX + (start.gx - minGx);
  bestG[startCellIdx * 10] = 0;

  const open = new ObjectMinHeap<PipeAStarNode>(256);
  const startF = Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz);
  open.push(
    {
      gx: start.gx,
      gz: start.gz,
      dir: -1,
      g: 0,
      f: startF,
      parent: null,
      tunnelFrom: null,
      tunnelDir: null,
      landfillUsed: 0,
    },
    startF
  );

  let expanded = 0;
  let goalNode: PipeAStarNode | null = null;

  while (open.size > 0 && expanded < maxSteps) {
    const cur = open.pop()!;
    expanded++;

    if (cur.gx === goal.gx && cur.gz === goal.gz) {
      goalNode = cur;
      break;
    }

    const curExitBit = cur.tunnelFrom !== null ? 1 : 0;
    const curStateIdx =
      ((cur.gz - minGz) * spanX + (cur.gx - minGx)) * 10 + (cur.dir + 1) * 2 + curExitBit;
    if (cur.g > bestG[curStateIdx] + 1e-4) continue;

    const curLandfillUsed = cur.landfillUsed ?? 0;

    for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
      if (cur.dir !== -1 && d === oppositeFluidDir(cur.dir as CapytorioDirection)) continue;
      // An underground exit pipe_to_ground only opens on the surface along cur.dir; never turn 90 deg off an exit.
      if (cur.tunnelFrom !== null && d !== cur.dir) continue;
      const dx = CAPYTORIO_DIR_DX[d];
      const dz = CAPYTORIO_DIR_DZ[d];
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const turnPenalty = cur.dir !== -1 && cur.dir !== d ? 0.35 : 0;

      // 1. Standard adjacent surface pipe step (dry tile, or optional high-cost conditional landfill)
      const surfaceStepDry = canPlaceSurfacePipe(nx, nz);
      const surfaceStepLandfill =
        !surfaceStepDry &&
        allowLandfill &&
        curLandfillUsed < landfillMaxTiles &&
        canFillWaterForPipe(nx, nz);

      if (surfaceStepDry || surfaceStepLandfill) {
        const isGoal = nx === goal.gx && nz === goal.gz;
        const avoidCost = isGoal ? 0 : getPipeSoftAvoidCost(nx, nz);
        const fillCost = surfaceStepLandfill ? landfillTileCost : 0;
        const ng = cur.g + 1 + turnPenalty + avoidCost + fillCost;
        const nStateIdx = ((nz - minGz) * spanX + (nx - minGx)) * 10 + (d + 1) * 2;
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          const nf = ng + (Math.abs(nx - goal.gx) + Math.abs(nz - goal.gz));
          open.push(
            {
              gx: nx,
              gz: nz,
              dir: d,
              g: ng,
              f: nf,
              parent: cur,
              tunnelFrom: null,
              tunnelDir: null,
              landfillUsed: surfaceStepLandfill ? curLandfillUsed + 1 : curLandfillUsed,
              usedLandfillHere: surfaceStepLandfill,
            },
            nf
          );
        }
        // Only jump underground during A* when the next dry tile is blocked or penalized by softAvoid;
        // clean open straight runs are deterministically packed into back-to-back pairs post-A*.
        if (surfaceStepDry && !(hasSoftAvoid && getPipeSoftAvoidCost(nx, nz) > 0)) continue;
      }

      // 2. Underground Pipe-to-ground jump over obstacle(s), water, or soft-avoid runways (span 2..maxUndergroundSpan).
      // Entry pipe_to_ground only connects on the surface to oppositeFluidDir(d), so require straight
      // arrival (cur.dir === d), which also guarantees start (cur.dir === -1) stays a 4-way surface pipe.
      if (cur.tunnelFrom !== null || cur.dir !== d) continue;
      if (isOreBlocked(cur.gx, cur.gz)) continue;
      const entryMix = engine.fluidNetwork.checkFluidMixingForPlacement(
        'chest',
        'pipe_to_ground',
        cur.gx,
        cur.gz,
        d,
        undefined,
        undefined,
        expectedFluidId
      );
      if (!entryMix.ok) continue;

      const trySpan = (span: number): boolean => {
        const ex = cur.gx + dx * span;
        const ez = cur.gz + dz * span;
        if (ex < minGx || ex > maxGx || ez < minGz || ez > maxGz) return false;
        // Keep goal as a 4-way surface pipe so any orthogonal machine port connects reliably.
        if (ex === goal.gx && ez === goal.gz) return false;
        if (!canPlaceSurfacePipe(ex, ez)) return false;

        const exitDir = oppositeFluidDir(d);
        const exitMix = engine.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe_to_ground',
          ex,
          ez,
          exitDir,
          undefined,
          undefined,
          expectedFluidId
        );
        if (!exitMix.ok) return false;

        const axisTag = d & 1;
        for (let s = 1; s < span; s++) {
          const mx = cur.gx + dx * s;
          const mz = cur.gz + dz * s;
          if (isOreBlocked(mx, mz)) {
            return false;
          }
          if (blockedTiles.has(`${mx},${mz}|ptd${axisTag}`)) {
            return false;
          }
          const existing = engine.getMachineAt(mx, mz);
          if (existing && getMachineVariant(existing) === 'pipe_to_ground') {
            return false;
          }
        }

        const tunnelStepCost = span + 1.2;
        const ng = cur.g + tunnelStepCost + turnPenalty + getPipeSoftAvoidCost(ex, ez);
        const nStateIdx = ((ez - minGz) * spanX + (ex - minGx)) * 10 + (d + 1) * 2 + 1;
        if (ng < bestG[nStateIdx]) {
          bestG[nStateIdx] = ng;
          const nf = ng + (Math.abs(ex - goal.gx) + Math.abs(ez - goal.gz));
          open.push(
            {
              gx: ex,
              gz: ez,
              dir: d,
              g: ng,
              f: nf,
              parent: cur,
              tunnelFrom: { gx: cur.gx, gz: cur.gz },
              tunnelDir: d,
              landfillUsed: curLandfillUsed,
            },
            nf
          );
        }
        return true;
      };

      // Jumping an obstacle/water/soft-avoid zone: pick the shortest clean landing span
      for (let span = 2; span <= maxUndergroundSpan; span++) {
        const mx = cur.gx + dx * (span - 1);
        const mz = cur.gz + dz * (span - 1);
        const existingMid = span > 2 ? engine.getMachineAt(mx, mz) : null;
        if (existingMid && getMachineVariant(existingMid) === 'pipe_to_ground') break;
        if (trySpan(span)) break;
      }
    }
  }

  if (!goalNode) return null;

  const revPath: GridCoord[] = [];
  const revTunnels: PlannedTunnelPair[] = [];
  const revLandfill: GridCoord[] = [];
  let cursor: PipeAStarNode | null = goalNode;
  while (cursor) {
    revPath.push({ gx: cursor.gx, gz: cursor.gz });
    if (cursor.usedLandfillHere) {
      revLandfill.push({ gx: cursor.gx, gz: cursor.gz });
    }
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
  revLandfill.reverse();
  const baseResult: PipeRouteWithUndergroundsResult =
    revLandfill.length > 0
      ? { path: revPath, tunnels: revTunnels, landfillTiles: revLandfill }
      : { path: revPath, tunnels: revTunnels };

  if (preferUnderground) {
    return compactStraightPipeRunWithUndergrounds(
      engine,
      baseResult,
      blockedTiles,
      maxUndergroundSpan,
      expectedFluidId,
      5,
      allowedOreTiles
    );
  }
  return baseResult;
}

/**
 * Reserves collinear underground pipe span tiles along each tunnel's axis (`0` = N/S, `1` = E/W)
 * so subsequently planned pipelines (e.g., Water vs. Crude Oil) can cross perpendicularly without
 * ever interleaving collinearly underground.
 */
export function reservePipeTunnelSpans(
  reserved: Set<string>,
  tunnels: readonly PlannedTunnelPair[]
): void {
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    const axisTag = t.dir & 1;
    const dx = CAPYTORIO_DIR_DX[t.dir];
    const dz = CAPYTORIO_DIR_DZ[t.dir];
    const span =
      Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
    for (let s = 0; s <= span; s++) {
      reserved.add(`${t.entry.gx + dx * s},${t.entry.gz + dz * s}|ptd${axisTag}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Thermal Heat Pipe Router (Nuclear Power & Penguin World Heating Grids)
// ---------------------------------------------------------------------------

/**
 * Deterministic A* orthogonal router for ground-level copper `heat_pipe` conduits.
 * Heat pipes cannot jump underground, so this minimizes length and turns (minimizing
 * thermal gradient drop) across dry clear tiles, reusing existing `heat_pipe` tiles for free.
 */
export function routeHeatPipePath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  blockedTiles: ReadonlySet<string>,
  maxSteps: number = 9000
): HeatPipeRouteResult | null {
  const minGx = Math.min(start.gx, goal.gx) - 24;
  const maxGx = Math.max(start.gx, goal.gx) + 24;
  const minGz = Math.min(start.gz, goal.gz) - 24;
  const maxGz = Math.max(start.gz, goal.gz) + 24;
  const spanX = maxGx - minGx + 1;
  const spanZ = maxGz - minGz + 1;
  const totalCells = spanX * spanZ;

  // 0 = unknown, 1 = placeable empty tile, 2 = existing heat_pipe (reusable), 3 = blocked
  const cellState = new Int8Array(totalCells);

  const inspectHeatTile = (gx: number, gz: number): 1 | 2 | 3 => {
    const idx = (gz - minGz) * spanX + (gx - minGx);
    const cached = cellState[idx];
    if (cached !== 0) return cached as 1 | 2 | 3;

    let status: 1 | 2 | 3 = 1;
    const isEndpoint =
      (gx === start.gx && gz === start.gz) || (gx === goal.gx && gz === goal.gz);
    const existing = engine.getMachineAt(gx, gz);
    if (existing && getMachineVariant(existing) === 'heat_pipe') {
      status = 2;
    } else if (isLandingPadCenter(gx, gz)) {
      status = 3;
    } else if (!isEndpoint && blockedTiles.has(tileKey(gx, gz))) {
      status = 3;
    } else if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) {
      status = 3;
    }
    cellState[idx] = status;
    return status;
  };

  if (inspectHeatTile(start.gx, start.gz) === 3 || inspectHeatTile(goal.gx, goal.gz) === 3) {
    return null;
  }
  if (start.gx === goal.gx && start.gz === goal.gz) {
    return { path: [{ gx: start.gx, gz: start.gz }] };
  }

  const bestG = new Float32Array(totalCells * 5);
  bestG.fill(Infinity);
  const startCellIdx = (start.gz - minGz) * spanX + (start.gx - minGx);
  bestG[startCellIdx * 5] = 0;

  const open = new ObjectMinHeap<AStarNode>(128);
  const startF = Math.abs(start.gx - goal.gx) + Math.abs(start.gz - goal.gz);
  open.push(
    {
      gx: start.gx,
      gz: start.gz,
      dir: -1,
      g: 0,
      f: startF,
      parent: null,
    },
    startF
  );

  let expanded = 0;
  let goalNode: AStarNode | null = null;

  while (open.size > 0 && expanded < maxSteps) {
    const cur = open.pop()!;
    expanded++;

    if (cur.gx === goal.gx && cur.gz === goal.gz) {
      goalNode = cur;
      break;
    }

    const curStateIdx = ((cur.gz - minGz) * spanX + (cur.gx - minGx)) * 5 + (cur.dir + 1);
    if (cur.g > bestG[curStateIdx] + 1e-4) continue;

    for (let d = 0; d < 4; d++) {
      if (cur.dir !== -1 && d === ((cur.dir + 2) & 3)) continue;
      const nx = cur.gx + CAPYTORIO_DIR_DX[d];
      const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const tileStatus = inspectHeatTile(nx, nz);
      if (tileStatus === 3) continue;

      // Prefer reusing existing heat pipes slightly to build clean manifolds
      const stepCost = tileStatus === 2 ? 0.65 : 1.0;
      const turnPenalty = cur.dir !== -1 && cur.dir !== d ? 0.25 : 0;
      const ng = cur.g + stepCost + turnPenalty;
      const nStateIdx = ((nz - minGz) * spanX + (nx - minGx)) * 5 + (d + 1);
      if (ng < bestG[nStateIdx]) {
        bestG[nStateIdx] = ng;
        const nf = ng + Math.abs(nx - goal.gx) + Math.abs(nz - goal.gz);
        open.push(
          {
            gx: nx,
            gz: nz,
            dir: d,
            g: ng,
            f: nf,
            parent: cur,
          },
          nf
        );
      }
    }
  }

  if (!goalNode) return null;

  const path: GridCoord[] = [];
  let cursor: AStarNode | null = goalNode;
  while (cursor) {
    path.push({ gx: cursor.gx, gz: cursor.gz });
    cursor = cursor.parent;
  }
  path.reverse();
  return { path };
}

// ---------------------------------------------------------------------------
// 4. Hero Octile Walk Router & Line-of-Sight String Pulling
// ---------------------------------------------------------------------------

const HERO_DIR_DX = [0, 1, 0, -1, 1, 1, -1, -1] as const;
const HERO_DIR_DZ = [-1, 0, 1, 0, -1, 1, 1, -1] as const;
const HERO_DIR_COST = [
  1,
  1,
  1,
  1,
  Math.SQRT2,
  Math.SQRT2,
  Math.SQRT2,
  Math.SQRT2,
] as const;

export function isHeroWalkTileSolid(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number
): boolean {
  if (!isDryTile(gx, gz) && !engine.canFootprintFit(gx, gz, 1, 1, undefined, false, true)) {
    return true;
  }
  if (engine.hasCliffAt(gx, gz)) {
    return true;
  }
  if (isLandingPadCenter(gx, gz)) {
    return true;
  }
  const m = engine.getMachineAt(gx, gz);
  if (!m) return false;
  return isCapytorioMachineSolid(m.type, m.variantItemId) && !engine.isGateOpen(m);
}

/**
 * Checks whether a straight line-of-sight corridor between two grid coordinates
 * stays clear of water, solid factory machinery, and the parked UFO hull with
 * lateral and diagonal body clearance matching the Capybara's physical collision radius.
 */
export function hasClearHeroLineOfSight(
  engine: CapytorioFactoryEngine,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  clearanceTiles: number = 0.44
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return true;

  const nx = -dz / dist;
  const nz = dx / dist;
  const steps = Math.max(2, Math.ceil(dist * 5));
  const checkRails = clearanceTiles > 0.05;
  let prevGx = Math.round(x0);
  let prevGz = Math.round(z0);

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + dx * t;
    const pz = z0 + dz * t;
    const cgx = Math.round(px);
    const cgz = Math.round(pz);
    if (isHeroWalkTileSolid(engine, cgx, cgz)) {
      return false;
    }
    if (cgx !== prevGx && cgz !== prevGz) {
      if (isHeroWalkTileSolid(engine, cgx, prevGz) || isHeroWalkTileSolid(engine, prevGx, cgz)) {
        return false;
      }
    }
    if (checkRails) {
      const lx = Math.round(px + nx * clearanceTiles);
      const lz = Math.round(pz + nz * clearanceTiles);
      if ((lx !== cgx || lz !== cgz) && isHeroWalkTileSolid(engine, lx, lz)) {
        return false;
      }
      const rx = Math.round(px - nx * clearanceTiles);
      const rz = Math.round(pz - nz * clearanceTiles);
      if ((rx !== cgx || rz !== cgz) && isHeroWalkTileSolid(engine, rx, rz)) {
        return false;
      }
      // Check axis-aligned & diagonal corner offsets to match hero rounded-AABB squeeze
      const gxMin = Math.round(px - clearanceTiles);
      const gxMax = Math.round(px + clearanceTiles);
      const gzMin = Math.round(pz - clearanceTiles);
      const gzMax = Math.round(pz + clearanceTiles);
      if (
        ((gxMin !== cgx || gzMin !== cgz) && isHeroWalkTileSolid(engine, gxMin, gzMin)) ||
        ((gxMin !== cgx || gzMax !== cgz) && isHeroWalkTileSolid(engine, gxMin, gzMax)) ||
        ((gxMax !== cgx || gzMin !== cgz) && isHeroWalkTileSolid(engine, gxMax, gzMin)) ||
        ((gxMax !== cgx || gzMax !== cgz) && isHeroWalkTileSolid(engine, gxMax, gzMax))
      ) {
        return false;
      }
    }
    prevGx = cgx;
    prevGz = cgz;
  }
  return true;
}

/**
 * Returns `true` if the hero's continuous grid position `(heroFloatGx, heroFloatGz)` lies inside
 * a footprint `(fpGx..fpGx+fpW-1, fpGz..fpGz+fpH-1)` expanded by `marginTiles` (or inside an
 * upcoming planned solid tile).
 */
export function isHeroInFootprintOrPlannedSolid(
  heroFloatGx: number,
  heroFloatGz: number,
  fpGx: number,
  fpGz: number,
  fpW: number,
  fpH: number,
  marginTiles: number = 0.75,
  upcomingSolidKeys?: ReadonlySet<string>
): boolean {
  const minX = fpGx - 0.5 - marginTiles;
  const maxX = fpGx + fpW - 0.5 + marginTiles;
  const minZ = fpGz - 0.5 - marginTiles;
  const maxZ = fpGz + fpH - 0.5 + marginTiles;
  if (heroFloatGx >= minX && heroFloatGx <= maxX && heroFloatGz >= minZ && heroFloatGz <= maxZ) {
    return true;
  }
  if (upcomingSolidKeys && upcomingSolidKeys.size > 0) {
    const hgx = Math.round(heroFloatGx);
    const hgz = Math.round(heroFloatGz);
    if (upcomingSolidKeys.has(tileKey(hgx, hgz))) {
      return true;
    }
  }
  return false;
}

/**
 * Finds an exterior, non-trapping stand tile within `reachTiles` of a target building footprint
 * so the Capybara stays out of the way of both the building currently being placed and upcoming
 * planned solid buildings, never boxing itself into an enclosed courtyard.
 */
export function findSafeTutorialStandTile(
  engine: CapytorioFactoryEngine,
  fpGx: number,
  fpGz: number,
  fpW: number,
  fpH: number,
  heroFloatGx: number,
  heroFloatGz: number,
  reachTiles: number,
  upcomingSolidKeys?: ReadonlySet<string>,
  isCurrentSolid: boolean = true
): GridCoord | null {
  const cx = fpGx + (fpW - 1) * 0.5;
  const cz = fpGz + (fpH - 1) * 0.5;
  const maxR = Math.max(2, Math.min(10, Math.floor(reachTiles - 0.35)));
  const minPad = isCurrentSolid ? 1 : 0;
  const excMinX = fpGx - minPad;
  const excMaxX = fpGx + fpW - 1 + minPad;
  const excMinZ = fpGz - minPad;
  const excMaxZ = fpGz + fpH - 1 + minPad;

  let best: GridCoord | null = null;
  let bestScore = Infinity;

  const scanMinX = Math.floor(cx - maxR);
  const scanMaxX = Math.ceil(cx + maxR);
  const scanMinZ = Math.floor(cz - maxR);
  const scanMaxZ = Math.ceil(cz + maxR);

  for (let gz = scanMinZ; gz <= scanMaxZ; gz++) {
    for (let gx = scanMinX; gx <= scanMaxX; gx++) {
      const distToTarget = Math.hypot(gx - cx, gz - cz);
      if (distToTarget > reachTiles - 0.4) continue;
      if (gx >= excMinX && gx <= excMaxX && gz >= excMinZ && gz <= excMaxZ) continue;
      if (isHeroWalkTileSolid(engine, gx, gz)) continue;

      const k = tileKey(gx, gz);
      const inUpcoming = Boolean(upcomingSolidKeys && upcomingSolidKeys.has(k));

      let openNeighbors = 0;
      let upcomingNeighbors = 0;
      for (let d = 0; d < 4; d++) {
        const nx = gx + CAPYTORIO_DIR_DX[d];
        const nz = gz + CAPYTORIO_DIR_DZ[d];
        const inCurFp = nx >= fpGx && nx <= fpGx + fpW - 1 && nz >= fpGz && nz <= fpGz + fpH - 1;
        const inUpc = Boolean(upcomingSolidKeys && upcomingSolidKeys.has(tileKey(nx, nz)));
        if (inUpc) upcomingNeighbors++;
        if (!inCurFp && !inUpc && !isHeroWalkTileSolid(engine, nx, nz)) {
          openNeighbors++;
        }
      }

      const distFromHero = Math.hypot(gx - heroFloatGx, gz - heroFloatGz);
      const upcomingPenalty = inUpcoming ? 40 : 0;
      const trapPenalty = openNeighbors === 0 ? 60 : openNeighbors === 1 ? 16 : 0;
      const crowdPenalty = upcomingNeighbors * 2.2;
      const edgeGapPenalty = distToTarget < Math.max(fpW, fpH) * 0.5 + 1.1 ? 3.5 : 0;
      const score = distFromHero + upcomingPenalty + trapPenalty + crowdPenalty + edgeGapPenalty;

      if (score < bestScore) {
        bestScore = score;
        best = { gx, gz };
      }
    }
  }

  return best;
}

/**
 * Finds the nearest dry, non-solid tile around `(originGx, originGz)`, preferring tiles
 * with open neighboring clearance so a wedged hero can cleanly step out of tight corners.
 */
export function findNearestWalkableHeroTile(
  engine: CapytorioFactoryEngine,
  originGx: number,
  originGz: number,
  preferredDx: number = 0,
  preferredDz: number = 0,
  maxRadius: number = 4
): GridCoord | null {
  let best: GridCoord | null = null;
  let bestScore = Infinity;
  const prefLen = Math.hypot(preferredDx, preferredDz);
  const pnx = prefLen > 1e-4 ? preferredDx / prefLen : 0;
  const pnz = prefLen > 1e-4 ? preferredDz / prefLen : 0;

  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = originGx + dx;
        const gz = originGz + dz;
        if (isHeroWalkTileSolid(engine, gx, gz)) continue;
        let solidNeighbors = 0;
        for (let d = 0; d < 4; d++) {
          if (isHeroWalkTileSolid(engine, gx + CAPYTORIO_DIR_DX[d], gz + CAPYTORIO_DIR_DZ[d])) {
            solidNeighbors++;
          }
        }
        const dist = Math.hypot(dx, dz);
        const alignBonus =
          prefLen > 1e-4 ? -0.45 * ((dx / dist) * pnx + (dz / dist) * pnz) : 0;
        const score = dist + solidNeighbors * 0.4 + alignBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { gx, gz };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function countStandingTreesOnSegment(
  engine: CapytorioFactoryEngine,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  limit: number = 3
): number {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return 0;
  const steps = Math.max(2, Math.ceil(dist * 3));
  let prevGx = Math.round(x0);
  let prevGz = Math.round(z0);
  let trees = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const gx = Math.round(x0 + dx * t);
    const gz = Math.round(z0 + dz * t);
    if (gx === prevGx && gz === prevGz) continue;
    prevGx = gx;
    prevGz = gz;
    if (engine.hasTreeAt(gx, gz)) {
      trees++;
      if (trees >= limit) return trees;
    }
  }
  return trees;
}

/**
 * Computes an any-angle, obstacle-avoiding waypoint path for the autopilot Capybara using
 * 8-directional Octile A* (no corner-cutting, wall-clearance preference, and soft dense-tree
 * avoidance) followed by thick-ray line-of-sight string-pulling so it walks directly toward
 * destinations and curves cleanly around water, the parked UFO hull, thick tree clusters, and
 * placed solid buildings without getting stuck.
 */
export function routeWalkableHeroPath(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  arriveTileRadius: number = 1,
  maxExpansions: number = 6500,
  startFloat?: { x: number; z: number }
): GridCoord[] {
  const sFx = startFloat ? startFloat.x : start.gx;
  const sFz = startFloat ? startFloat.z : start.gz;
  let effectiveStart: GridCoord = start;
  let startWasSolid = false;

  // If the hero is squeezed tightly against a solid building (±0.46 tiles from building center),
  // Math.round can land inside the building's solid tile; snap immediately to the open neighbor
  // on the hero's actual side so A* begins cleanly in open space.
  if (isHeroWalkTileSolid(engine, start.gx, start.gz)) {
    startWasSolid = true;
    const snapped = findNearestWalkableHeroTile(
      engine,
      start.gx,
      start.gz,
      sFx - start.gx,
      sFz - start.gz,
      4
    );
    if (snapped) {
      effectiveStart = snapped;
    }
  }

  const startEuclid = Math.hypot(goal.gx - effectiveStart.gx, goal.gz - effectiveStart.gz);
  const goalIsSolid = isHeroWalkTileSolid(engine, goal.gx, goal.gz);

  if (
    !startWasSolid &&
    startEuclid <= arriveTileRadius &&
    (!goalIsSolid || arriveTileRadius > 0)
  ) {
    return goalIsSolid
      ? [{ gx: effectiveStart.gx, gz: effectiveStart.gz }]
      : [{ gx: goal.gx, gz: goal.gz }];
  }

  if (
    !startWasSolid &&
    !goalIsSolid &&
    hasClearHeroLineOfSight(engine, sFx, sFz, goal.gx, goal.gz, 0.44) &&
    countStandingTreesOnSegment(engine, sFx, sFz, goal.gx, goal.gz, 2) < 2
  ) {
    return [{ gx: goal.gx, gz: goal.gz }];
  }

  const minGx = Math.min(effectiveStart.gx, goal.gx) - 36;
  const maxGx = Math.max(effectiveStart.gx, goal.gx) + 36;
  const minGz = Math.min(effectiveStart.gz, goal.gz) - 36;
  const maxGz = Math.max(effectiveStart.gz, goal.gz) + 36;

  const open = new ObjectMinHeap<AStarNode>(256);
  const startNode: AStarNode = {
    gx: effectiveStart.gx,
    gz: effectiveStart.gz,
    dir: -1,
    g: 0,
    f: startEuclid,
    parent: null,
  };
  open.push(startNode, startEuclid);
  const bestG = new Map<string, number>();
  bestG.set(tileKey(effectiveStart.gx, effectiveStart.gz), 0);

  let bestReached: AStarNode = startNode;
  let bestReachedDist = startEuclid;
  let expansions = 0;
  const stopRadius = Math.max(0.5, arriveTileRadius);

  while (open.size > 0 && expansions < maxExpansions) {
    const cur = open.pop()!;
    expansions++;

    const distToGoal = Math.hypot(goal.gx - cur.gx, goal.gz - cur.gz);
    const curIsStart = cur.gx === effectiveStart.gx && cur.gz === effectiveStart.gz;
    if (
      (!curIsStart || !isHeroWalkTileSolid(engine, cur.gx, cur.gz)) &&
      distToGoal < bestReachedDist
    ) {
      bestReachedDist = distToGoal;
      bestReached = cur;
    }
    if (
      !curIsStart &&
      distToGoal <= stopRadius &&
      (!isHeroWalkTileSolid(engine, cur.gx, cur.gz) ||
        (cur.gx === goal.gx && cur.gz === goal.gz))
    ) {
      bestReached = cur;
      break;
    }

    for (let d = 0; d < 8; d++) {
      const stepDx = HERO_DIR_DX[d];
      const stepDz = HERO_DIR_DZ[d];
      const nx = cur.gx + stepDx;
      const nz = cur.gz + stepDz;
      if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;

      const isExactGoal = nx === goal.gx && nz === goal.gz;
      const targetSolid = isHeroWalkTileSolid(engine, nx, nz);
      if (targetSolid && !(isExactGoal && arriveTileRadius === 0 && !goalIsSolid)) continue;

      if (d >= 4) {
        if (
          isHeroWalkTileSolid(engine, cur.gx + stepDx, cur.gz) ||
          isHeroWalkTileSolid(engine, cur.gx, cur.gz + stepDz)
        ) {
          continue;
        }
      }

      let clearancePenalty = 0;
      if (!isExactGoal) {
        for (let c = 0; c < 4; c++) {
          if (
            isHeroWalkTileSolid(engine, nx + CAPYTORIO_DIR_DX[c], nz + CAPYTORIO_DIR_DZ[c])
          ) {
            clearancePenalty = 0.22;
            break;
          }
        }
        // Standing trees are always physically weavable/squeezable, so never block them —
        // apply a modest soft cost so hero pathfinding prefers open clearings around thick
        // groves when a clean detour is nearby, while still weaving straight through dense
        // forests when that is the shortest or only route.
        if (engine.hasTreeAt(nx, nz)) {
          clearancePenalty += 0.68;
        }
      }

      const ng = cur.g + HERO_DIR_COST[d] + clearancePenalty;
      const nKey = tileKey(nx, nz);
      const prevBest = bestG.get(nKey);
      if (prevBest !== undefined && ng >= prevBest - 1e-6) continue;
      bestG.set(nKey, ng);

      const adx = Math.abs(goal.gx - nx);
      const adz = Math.abs(goal.gz - nz);
      const h = Math.max(adx, adz) + (Math.SQRT2 - 1) * Math.min(adx, adz);
      const nf = ng + h;
      open.push({ gx: nx, gz: nz, dir: d, g: ng, f: nf, parent: cur }, nf);
    }
  }

  const raw: GridCoord[] = [];
  let n: AStarNode | null = bestReached;
  while (n) {
    raw.push({ gx: n.gx, gz: n.gz });
    n = n.parent;
  }
  raw.reverse();
  if (raw.length <= 1) {
    if (startWasSolid) {
      return [effectiveStart];
    }
    if (goalIsSolid) {
      const safe = findNearestWalkableHeroTile(
        engine,
        effectiveStart.gx,
        effectiveStart.gz,
        goal.gx - effectiveStart.gx,
        goal.gz - effectiveStart.gz,
        4
      );
      return safe ? [safe] : [{ gx: goal.gx, gz: goal.gz }];
    }
    return [{ gx: goal.gx, gz: goal.gz }];
  }

  // Thick-ray line-of-sight string-pulling (avoid pulling an open clearing route back through a dense tree grove)
  const smoothed: GridCoord[] = [];
  let anchorIdx = 0;
  while (anchorIdx < raw.length - 1) {
    let nextIdx = anchorIdx + 1;
    const anchor = raw[anchorIdx];
    for (let j = raw.length - 1; j > anchorIdx + 1; j--) {
      if (
        hasClearHeroLineOfSight(engine, anchor.gx, anchor.gz, raw[j].gx, raw[j].gz, 0.44) &&
        countStandingTreesOnSegment(engine, anchor.gx, anchor.gz, raw[j].gx, raw[j].gz, 2) < 2
      ) {
        nextIdx = j;
        break;
      }
    }
    smoothed.push(raw[nextIdx]);
    anchorIdx = nextIdx;
  }

  if (smoothed.length > 0) {
    const first = smoothed[0];
    const needStartPivot =
      (startWasSolid || !hasClearHeroLineOfSight(engine, sFx, sFz, first.gx, first.gz, 0.44)) &&
      Math.hypot(effectiveStart.gx - sFx, effectiveStart.gz - sFz) > 0.15;
    if (needStartPivot) {
      smoothed.unshift(effectiveStart);
    }
    return smoothed;
  }

  return [raw[raw.length - 1]];
}

// ---------------------------------------------------------------------------
// 5. Electric Pole Coverage & Multi-Tier Relay Helpers
// ---------------------------------------------------------------------------

const SMALL_POLE_SUPPLY_RADIUS =
  CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.supplyAreaDistance;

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
      computePoleSupplyBounds(px, pz, 1, 1, SMALL_POLE_SUPPLY_RADIUS, boundsScratch);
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

export function getMainGridNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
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

export function formatPoleRelayLabel(
  poles: readonly PlannedPolePlacement[],
  fallbackPrefix: string
): string {
  if (poles.length === 0) return fallbackPrefix;
  const firstTier = poles[0].toolId;
  const allSame = poles.every((p) => p.toolId === firstTier);
  const tierName = allSame ? formatTutorialPoleDisplayName(firstTier) : 'power pole';
  return `${fallbackPrefix} (${poles.length} ${tierName}${poles.length === 1 ? '' : 's'})`;
}

export interface SharedShorelinePumpSite {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  outTile: GridCoord;
  distToTarget: number;
}

/**
 * Shared shoreline scanner finding valid `offshore_pump` placements near `target` without
 * pulling in the Coal Power chunk.
 */
export function findShorelineOffshorePumpSites(
  engine: CapytorioFactoryEngine,
  target: GridCoord,
  reserved: ReadonlySet<string>,
  maxRadius: number = 140,
  maxResults: number = 16
): SharedShorelinePumpSite[] {
  const isWaterFn = (gx: number, gz: number): boolean =>
    isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz));
  const seenCells = new Set<string>();
  const results: SharedShorelinePumpSite[] = [];

  const check = (gx: number, gz: number): void => {
    const cellKey = `${Math.floor(gx / 8)},${Math.floor(gz / 8)}`;
    if (seenCells.has(cellKey)) return;
    if (isWaterFn(gx, gz)) return;
    if (isLandingPadApron(gx, gz)) return;
    if (reserved.has(tileKey(gx, gz))) return;
    if (!engine.canFootprintFit(gx, gz, 1, 1, undefined, false, false)) return;
    const dir = resolveOffshorePumpAutoDir(gx, gz, 0, isWaterFn);
    if (dir === null) return;
    const outGx = gx + CAPYTORIO_DIR_DX[dir];
    const outGz = gz + CAPYTORIO_DIR_DZ[dir];
    if (isWaterFn(outGx, outGz)) return;
    if (reserved.has(tileKey(outGx, outGz))) return;
    if (!engine.canFootprintFit(outGx, outGz, 1, 1, undefined, false, false)) return;
    seenCells.add(cellKey);
    results.push({
      gx,
      gz,
      dir,
      outTile: { gx: outGx, gz: outGz },
      distToTarget: Math.abs(outGx - target.gx) + Math.abs(outGz - target.gz),
    });
  };

  for (let r = 2; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      check(target.gx + dx, target.gz - r);
      check(target.gx + dx, target.gz + r);
    }
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      check(target.gx - r, target.gz + dz);
      check(target.gx + r, target.gz + dz);
    }
    if (results.length >= maxResults && r >= 36) break;
  }

  results.sort((a, b) => a.distToTarget - b.distToTarget);
  return results.slice(0, maxResults);
}

/**
 * Finds empty dry tiles adjacent to existing `offshore_pump`-fed water pipes/tanks near `target`
 * so Oil Refineries & Chemical Plants can tap existing Coal Power water networks cleanly.
 */
export function findExistingWaterPipeTaps(
  engine: CapytorioFactoryEngine,
  target: GridCoord,
  reserved: ReadonlySet<string>,
  maxRadius: number = 140
): GridCoord[] {
  engine.ensureFluidNetworkSynced();
  const waterSegments = new Set<number>();
  for (const m of engine.machines.values()) {
    if (getMachineVariant(m) === 'offshore_pump') {
      const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
      if (seg) waterSegments.add(seg.segmentId);
    }
  }
  if (waterSegments.size === 0) return [];

  const seen = new Set<string>();
  const taps: Array<{ tile: GridCoord; dist: number }> = [];
  for (const m of engine.machines.values()) {
    const v = getMachineVariant(m);
    if (v !== 'pipe' && v !== 'pipe_to_ground' && v !== 'storage_tank' && v !== 'offshore_pump') {
      continue;
    }
    const seg = engine.fluidNetwork.getMachineBoxSegment(m.id, 0);
    if (!seg || !waterSegments.has(seg.segmentId)) continue;
    if (Math.abs(m.gx - target.gx) + Math.abs(m.gz - target.gz) > maxRadius) continue;

    const templates = getMachineFluidBoxTemplates(m.type, v, m.gx, m.gz, m.dir, m.recipeId);
    const box0 = templates[0];
    if (!box0) continue;
    for (let pi = 0; pi < box0.ports.length; pi++) {
      const port = box0.ports[pi];
      const nx = port.gx + CAPYTORIO_DIR_DX[port.outDir];
      const nz = port.gz + CAPYTORIO_DIR_DZ[port.outDir];
      const k = tileKey(nx, nz);
      if (seen.has(k) || reserved.has(k)) continue;
      if (!isDryTile(nx, nz)) continue;
      if (!engine.canFootprintFit(nx, nz, 1, 1, undefined, false, false)) continue;
      if (
        !engine.fluidNetwork.checkFluidMixingForPlacement(
          'chest',
          'pipe',
          nx,
          nz,
          0,
          undefined,
          undefined,
          'water'
        ).ok
      ) {
        continue;
      }
      seen.add(k);
      taps.push({
        tile: { gx: nx, gz: nz },
        dist: Math.abs(nx - target.gx) + Math.abs(nz - target.gz),
      });
    }
  }
  taps.sort((a, b) => a.dist - b.dist);
  return taps.slice(0, 12).map((t) => t.tile);
}

const MAX_SAFE_SINGLE_SEGMENT_PIPE_AXIS = 220;

function formatFluidDisplayName(fluidId?: CapytorioFluidId | null): string {
  switch (fluidId) {
    case 'water':
      return 'Water';
    case 'crude_oil':
      return 'Crude Oil';
    case 'heavy_oil':
      return 'Heavy Oil';
    case 'light_oil':
      return 'Light Oil';
    case 'petroleum_gas':
      return 'Petroleum Gas';
    case 'lubricant':
      return 'Lubricant';
    case 'sulfuric_acid':
      return 'Sulfuric Acid';
    case 'steam':
      return 'Steam';
    default:
      return 'Fluid';
  }
}

function isTilePoweredByNodes(
  powerNodes: readonly PlannedPowerNode[],
  gx: number,
  gz: number
): boolean {
  for (let i = 0; i < powerNodes.length; i++) {
    const n = powerNodes[i];
    if (doesFootprintOverlapSupplyBounds(gx, gz, 1, 1, n.minGx, n.maxGx, n.minGz, n.maxGz)) {
      return true;
    }
  }
  return false;
}

function planRouterPowerLink(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  target: GridCoord,
  reserved: Set<string>,
  labelPrefix: string,
  poleBudget?: TutorialPoleBudget
): PlannedMachineBuild[] {
  if (isTilePoweredByNodes(powerNodes, target.gx, target.gz)) {
    return [];
  }
  const smallReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;
  const effectiveBudget = poleBudget ?? createTutorialPoleBudget(engine);
  const bridge = planMultiTierPoleBridge(
    engine,
    powerNodes,
    target.gx,
    target.gz,
    smallReach,
    reserved,
    effectiveBudget
  );
  if (!bridge || bridge.length === 0) return [];
  const actions: PlannedMachineBuild[] = [];
  for (let i = 0; i < bridge.length; i++) {
    const p = bridge[i];
    reservePoleFootprint(reserved, p.gx, p.gz, p.toolId);
    powerNodes.push(createPlannedPowerNode(p.gx, p.gz, p.toolId));
    actions.push({
      kind: 'place_machine',
      label: `${labelPrefix} (${formatTutorialPoleDisplayName(p.toolId)})`,
      machineType: 'chest',
      toolId: p.toolId,
      gx: p.gx,
      gz: p.gz,
      dir: 0,
    });
  }
  return actions;
}

export function computeInlinePumpPorts(
  gx: number,
  gz: number,
  dir: CapytorioDirection
): { width: number; height: number; inPipe: GridCoord; outPipe: GridCoord } {
  if (dir === 0) {
    return { width: 1, height: 2, inPipe: { gx, gz: gz + 2 }, outPipe: { gx, gz: gz - 1 } };
  }
  if (dir === 1) {
    return { width: 2, height: 1, inPipe: { gx: gx - 1, gz }, outPipe: { gx: gx + 2, gz } };
  }
  if (dir === 2) {
    return { width: 1, height: 2, inPipe: { gx, gz: gz - 1 }, outPipe: { gx, gz: gz + 2 } };
  }
  return { width: 2, height: 1, inPipe: { gx: gx + 2, gz }, outPipe: { gx: gx - 1, gz } };
}

function buildSinglePipeDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  label: string,
  thought: string,
  softAvoidRunways?: ReadonlySet<string>,
  expectedFluidId?: CapytorioFluidId | null
): PlannedPipeDrag | null {
  const dist = manhattan(start, goal);
  const maxSteps = dist > 180 ? 180000 : dist > 100 ? 110000 : dist > 50 ? 56000 : 24000;
  const blocked = new Set(reserved);
  blocked.delete(tileKey(start.gx, start.gz));
  blocked.delete(tileKey(goal.gx, goal.gz));

  let routed = routePipeWithUndergrounds(
    engine,
    start,
    goal,
    blocked,
    maxSteps,
    CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
    softAvoidRunways,
    14,
    true,
    expectedFluidId
  );
  if (!routed && softAvoidRunways && softAvoidRunways.size > 0 && dist > 140) {
    routed = routePipeWithUndergrounds(
      engine,
      start,
      goal,
      blocked,
      maxSteps,
      CAPYTORIO_UNDERGROUND_PIPE_MAX_SPAN,
      undefined,
      0,
      true,
      expectedFluidId
    );
  }
  if (!routed) return null;

  for (let i = 0; i < routed.path.length; i++) {
    reserved.add(tileKey(routed.path[i].gx, routed.path[i].gz));
  }
  for (let i = 0; i < routed.tunnels.length; i++) {
    const t = routed.tunnels[i];
    reserved.add(tileKey(t.entry.gx, t.entry.gz));
    reserved.add(tileKey(t.exit.gx, t.exit.gz));
  }
  reservePipeTunnelSpans(reserved, routed.tunnels);

  return {
    kind: 'drag_pipe_line',
    label,
    path: routed.path,
    tunnels: routed.tunnels,
    thought,
  };
}

/**
 * Routes a compacted underground pipeline from `start` to `goal` of arbitrary distance:
 * - Within `<= 245` tiles per axis: emits a single compact underground pipe drag.
 * - Beyond `245` tiles per axis: automatically inserts powered `1x2` inline booster `pump`
 *   relays every `<= 220` tiles so every fluid segment stays strictly within the `320x320`
 *   extent cap (`overExtent === false`) across Oil, Water, Acid, Heavy Oil, and Planet lines.
 */
export function buildPumpedPipeActions(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleBudget: TutorialPoleBudget | undefined,
  label: string,
  thought: string,
  softAvoidRunways?: ReadonlySet<string>,
  expectedFluidId?: CapytorioFluidId | null
): Array<PlannedPipeDrag | PlannedMachineBuild> | null {
  const totalDx = goal.gx - start.gx;
  const totalDz = goal.gz - start.gz;
  const maxAxis = Math.max(Math.abs(totalDx), Math.abs(totalDz));

  if (maxAxis <= 245) {
    const single = buildSinglePipeDragAction(
      engine,
      start,
      goal,
      reserved,
      label,
      thought,
      softAvoidRunways,
      expectedFluidId
    );
    return single ? [single] : null;
  }

  const fluidName = formatFluidDisplayName(expectedFluidId);
  const segCount = Math.max(2, Math.ceil(maxAxis / MAX_SAFE_SINGLE_SEGMENT_PIPE_AXIS));
  const tryRes = new Set<string>(reserved);
  const tryPow = [...powerNodes];
  const tryBudget = poleBudget ? { ...poleBudget } : undefined;
  const actions: Array<PlannedPipeDrag | PlannedMachineBuild> = [];
  let curStart: GridCoord = start;

  for (let segIdx = 1; segIdx < segCount; segIdx++) {
    const t = segIdx / segCount;
    const idealX = Math.round(start.gx + totalDx * t);
    const idealZ = Math.round(start.gz + totalDz * t);
    const remDx = goal.gx - curStart.gx;
    const remDz = goal.gz - curStart.gz;
    const primaryDir: CapytorioDirection =
      Math.abs(remDz) >= Math.abs(remDx) ? (remDz >= 0 ? 2 : 0) : remDx >= 0 ? 1 : 3;
    const secondaryDir: CapytorioDirection =
      Math.abs(remDz) >= Math.abs(remDx) ? (remDx >= 0 ? 1 : 3) : remDz >= 0 ? 2 : 0;
    const candidateDirs: CapytorioDirection[] = [primaryDir, secondaryDir];

    let relayPlaced = false;
    for (let r = 0; r <= 30 && !relayPlaced; r += 2) {
      for (let dz = -r; dz <= r && !relayPlaced; dz += 2) {
        for (let dx = -r; dx <= r && !relayPlaced; dx += 2) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const px = idealX + dx;
          const pz = idealZ + dz;
          for (let di = 0; di < candidateDirs.length && !relayPlaced; di++) {
            const pDir = candidateDirs[di];
            const geom = computeInlinePumpPorts(px, pz, pDir);

            // Enforce safe segment extent from `curStart` -> pump inlet
            if (
              Math.abs(geom.inPipe.gx - curStart.gx) > 265 ||
              Math.abs(geom.inPipe.gz - curStart.gz) > 265
            ) {
              continue;
            }

            // Ensure dry, non-ore, unreserved pump footprint & both inlet/outlet pipe tiles
            if (!isRectAvailable(engine, tryRes, px, pz, geom.width, geom.height)) continue;
            let onOre = false;
            for (let oy = 0; oy < geom.height && !onOre; oy++) {
              for (let ox = 0; ox < geom.width && !onOre; ox++) {
                if (isSolidOreTile(px + ox, pz + oy)) onOre = true;
              }
            }
            if (onOre) continue;
            if (
              isSolidOreTile(geom.inPipe.gx, geom.inPipe.gz) ||
              isSolidOreTile(geom.outPipe.gx, geom.outPipe.gz) ||
              !isTileAvailable(engine, tryRes, geom.inPipe.gx, geom.inPipe.gz) ||
              !isTileAvailable(engine, tryRes, geom.outPipe.gx, geom.outPipe.gz)
            ) {
              continue;
            }

            const segRes = new Set<string>(tryRes);
            reserveRect(segRes, px, pz, geom.width, geom.height);
            segRes.add(tileKey(geom.outPipe.gx, geom.outPipe.gz));

            // Find an open pole tile beside the pump if not already covered by existing power grid
            let alreadyPowered = false;
            for (let oy = 0; oy < geom.height && !alreadyPowered; oy++) {
              for (let ox = 0; ox < geom.width && !alreadyPowered; ox++) {
                if (isTilePoweredByNodes(tryPow, px + ox, pz + oy)) alreadyPowered = true;
              }
            }
            let poleSpot: GridCoord | null = null;
            if (!alreadyPowered) {
              const poleCands: GridCoord[] = [
                { gx: px - 1, gz: pz },
                { gx: px + geom.width, gz: pz },
                { gx: px, gz: pz - 1 },
                { gx: px, gz: pz + geom.height },
                { gx: px - 1, gz: pz + geom.height - 1 },
                { gx: px + geom.width, gz: pz + geom.height - 1 },
              ];
              for (let pi = 0; pi < poleCands.length; pi++) {
                const pc = poleCands[pi];
                if (
                  (pc.gx === geom.inPipe.gx && pc.gz === geom.inPipe.gz) ||
                  (pc.gx === geom.outPipe.gx && pc.gz === geom.outPipe.gz)
                ) {
                  continue;
                }
                if (!isSolidOreTile(pc.gx, pc.gz) && isTileAvailable(engine, segRes, pc.gx, pc.gz)) {
                  poleSpot = pc;
                  break;
                }
              }
              if (!poleSpot) continue;
              segRes.add(tileKey(poleSpot.gx, poleSpot.gz));
            }

            const segDrag = buildSinglePipeDragAction(
              engine,
              curStart,
              geom.inPipe,
              segRes,
              `${label} (Segment ${segIdx}/${segCount})`,
              thought,
              softAvoidRunways,
              expectedFluidId
            );
            if (!segDrag) continue;

            const segPow = [...tryPow];
            const segBudget = tryBudget ? { ...tryBudget } : undefined;
            const pumpPowActions: PlannedMachineBuild[] = [];
            if (poleSpot) {
              const link = planRouterPowerLink(
                engine,
                segPow,
                poleSpot,
                segRes,
                `${fluidName} Booster Pump Pole`,
                segBudget
              );
              segPow.push(createPlannedPowerNode(poleSpot.gx, poleSpot.gz, 'small_electric_pole'));
              pumpPowActions.push(
                {
                  kind: 'place_machine',
                  label: `Place ${fluidName} Booster Pump Pole`,
                  machineType: 'chest',
                  toolId: 'small_electric_pole',
                  gx: poleSpot.gx,
                  gz: poleSpot.gz,
                  dir: 0,
                },
                ...link
              );
            }

            // Commit this relay segment
            tryRes.clear();
            for (const k of segRes) tryRes.add(k);
            tryPow.length = 0;
            for (let i = 0; i < segPow.length; i++) tryPow.push(segPow[i]);
            if (tryBudget && segBudget) Object.assign(tryBudget, segBudget);

            actions.push(
              segDrag,
              {
                kind: 'place_machine',
                label: `Place Inline Booster Pump ${segIdx}`,
                machineType: 'chest',
                toolId: 'pump',
                gx: px,
                gz: pz,
                dir: pDir,
                thought: `Boosting pipeline pressure so ${fluidName} flows smoothly across long distances without hitting the pipe extent cap.`,
              },
              ...pumpPowActions
            );
            curStart = geom.outPipe;
            relayPlaced = true;
          }
        }
      }
    }
    if (!relayPlaced) return null;
  }

  // Final segment: last booster pump outlet -> destination approach
  if (Math.abs(goal.gx - curStart.gx) > 275 || Math.abs(goal.gz - curStart.gz) > 275) {
    return null;
  }
  const finalDrag = buildSinglePipeDragAction(
    engine,
    curStart,
    goal,
    tryRes,
    `${label} (Segment ${segCount}/${segCount})`,
    thought,
    softAvoidRunways,
    expectedFluidId
  );
  if (!finalDrag) return null;
  actions.push(finalDrag);

  reserved.clear();
  for (const k of tryRes) reserved.add(k);
  powerNodes.length = 0;
  for (let i = 0; i < tryPow.length; i++) powerNodes.push(tryPow[i]);
  if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
  return actions;
}
