// Pure Deterministic Spatial Planner for the Capytorio Science & Labs Autopilot Tutorial
// Expands an existing Starter Factory (or runs after Starter auto-bootstrap) to automate
// Red (Automation), Green (Logistic), and Military science packs feeding a powered 4-Lab array.
// Zero Three.js dependencies — 100% unit-testable via node:test across any Capys World map seed.

import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  getCapytorioFootprint,
  getCapytorioSmeltSpec,
  isCapytorioElectricPoleVariant,
  isCapytorioStorageChest,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioTechId,
} from '../core/CapytorioData';
import type { CapytorioFactoryEngine, CapytorioMachine } from '../sim/CapytorioFactoryEngine';
import { doesFootprintOverlapSupplyBounds } from '../networks/CapytorioElectricNetwork';
import {
  CAPYTORIO_DIR_DX,
  CAPYTORIO_DIR_DZ,
  computeMachineFrontEjectTile,
} from '../core/CapytorioLogisticsMath';
import {
  findNearestCapytorioResourceTiles,
  sampleCapytorioBaseResource,
} from '../mapgen/CapytorioTerrainGen';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
  reservePoleFootprint,
  type PlannedPowerNode,
  type TutorialElectricPoleId,
  type TutorialPoleBudget,
} from './CapytorioTutorialPowerRouter';
import {
  canUseTutorialLandfill,
  computeMachineSizeForDir,
  inferStaticBeltItemTopology,
  isRectAvailable,
  isTileAvailable,
  manhattan,
  reserveRect,
  tileKey,
  transformHubPoint,
  type GridCoord,
  type PlannedAdoptExisting,
  type PlannedBeltDrag,
  isSolidOreTile,
  type PlannedCopyPasteModule,
  type PlannedCopyPasteStampTarget,
  type PlannedMachineBuild,
  type PlannedPipeDrag,
  type PlannedTilePave,
  type PlannedVerifyOutput,
} from './CapytorioTutorialSpatialCore';
import {
  getMainGridNodes,
  reserveBeltTunnelSpans,
  routeBeltWithTunnels,
} from './CapytorioTutorialRouters';
import { inspectLiveFactorySupply } from './CapytorioFactorySupplyRegistry';
import {
  reserveInstantiatedStamp,
  type InstantiatedTutorialStamp,
  type ResolvedStampPort,
  type StampAnchorTarget,
  type TutorialStampMachineEntry,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import {
  attachSpineBehindModuleRunways,
  DEFAULT_MODULE_CLEARANCE_TILES,
  detectLiveFactoryZones,
  registerStampZone,
  searchSpacedStampPlacements,
  type BehindModuleExclusionStrip,
  type FactoryZoneMap,
} from './CapytorioTutorialZonePlanner';
import { solveProductionDag } from './CapytorioRecipeDagSolver';
import { createFactoryLibraryContext } from './CapytorioFactoryLibrary';
import {
  DEFAULT_INTRA_SPINE_BAY_GAP,
  DEFAULT_SPINE_CORRIDOR_WIDTH,
  attachLiveSpineExclusionsToZoneMap,
  buildSameSideCorridorAvoidTiles,
  getSpineCorridorLayout,
  inferLiveSpineFromEngine,
  planDualSidedSpineLayout,
  reserveCorridorExpansionAndSetbackLanes,
  reserveCorridorFluidChase,
  spineLocalToWorld,
  worldToSpineLocal,
  type PlacedSpineBay,
  type SpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  ensureAndExtendMainBus,
  planCorridorBusTapOff,
  planCorridorMainBusTrunk,
  routeSlimCorridorStreams,
  type CorridorEndpoint,
  type CorridorStreamRequest,
} from './CapytorioTutorialCorridorRouter';
import type { SynthesizedBayPlan } from './CapytorioTutorialBayGenerator';
import {
  collectContiguousResourcePatchTiles,
  findScalableMiningArrayCandidates,
  orientMiningArrayTowardTarget,
  STARTER_FULL_BELT_TARGET_DRILLS,
} from './CapytorioMiningArrayPlanner';

import {
  SCIENCE_LAB_ARRAY_STAMP,
  SCIENCE_LAB_EXTENSION_STAMP,
  SCIENCE_GEAR_LINE_STAMP,
  SCIENCE_GREEN_GEAR_LINE_STAMP,
  RED_SCIENCE_WING_STAMP,
  RED_SCIENCE_WING_EXTENSION_STAMP,
  SCIENCE_CIRCUIT_LINE_STAMP,
  SCIENCE_LOGISTICS_FEEDER_STAMP,
  GREEN_SCIENCE_WING_STAMP,
  GREEN_SCIENCE_WING_EXTENSION_STAMP,
  MILITARY_STEEL_AMMO_STAMP,
  MILITARY_GRENADE_WALL_STAMP,
  MILITARY_SCIENCE_PACK_STAMP,
  MILITARY_SCIENCE_PACK_EXTENSION_STAMP,
  SPINE_MILITARY_STEEL_AMMO_STAMP,
  SPINE_MILITARY_GRENADE_WALL_STAMP,
} from './CapytorioTutorialScienceStamps';
import {
  MILITARY_SCIENCE_PREREQ_TECHS,
  SCIENCE_LAB_TARGET_COUNT,
  computeScienceTargetRates,
  detectLabArrayPortsFromEngine,
  detectLabBluePortFromEngine,
  detectLabMilitaryPortFromEngine,
  doesMachineProduceItem,
  getMachineFootprintRect,
  inspectScienceFactoryReadiness,
} from './CapytorioTutorialScienceAudit';
export * from './CapytorioTutorialScienceStamps';
export * from './CapytorioTutorialScienceAudit';

/** Tighter intra-wing buffer between sibling Science stamps while foreign districts keep >= 12 tiles. */
const INTRA_SCIENCE_WING_BUFFER_TILES = 6;


export interface ScienceMilitaryTechGateAction {
  kind: 'await_military_tech';
  label: string;
  requiredTechs: readonly CapytorioTechId[];
  thought: string;
}

export interface ScienceTechGateAction {
  kind:
    | 'await_oil_gathering_tech'
    | 'await_blue_science_tech'
    | 'await_purple_science_tech'
    | 'await_yellow_science_tech'
    | 'await_space_science_tech';
  gateStage:
    | 'oil_gathering'
    | 'chemical_science'
    | 'production_science'
    | 'utility_science'
    | 'space_science';
  label: string;
  requiredTechs: readonly CapytorioTechId[];
  thought: string;
}

export interface ScienceVerifyOilTriggerAction {
  kind: 'verify_oil_trigger';
  label: string;
  pumpjackTile: GridCoord;
  thought: string;
}

export interface ScienceConfigureLandingPadAction {
  kind: 'configure_landing_pad';
  label: string;
  padCoord: GridCoord;
  requests: ReadonlyArray<{ itemId: CapytorioItemId; minCount: number }>;
  thought: string;
}

export interface ScienceLaunchOrbitalPlatformAction {
  kind: 'launch_orbital_platform';
  label: string;
  siloCoord: GridCoord;
  padCoord: GridCoord;
  thought: string;
}

export interface ScienceVerifyLabsAction {
  kind: 'verify_science_labs';
  label: string;
  stage: 'red_green' | 'all_three' | 'all_four' | 'purple' | 'yellow' | 'space';
  requiredPacks: readonly CapytorioItemId[];
  labAnchors: GridCoord[];
  thought: string;
}

export type ScienceTutorialAction =
  | PlannedAdoptExisting
  | PlannedTilePave
  | PlannedMachineBuild
  | PlannedBeltDrag
  | PlannedCopyPasteModule
  | PlannedPipeDrag
  | PlannedVerifyOutput
  | ScienceMilitaryTechGateAction
  | ScienceTechGateAction
  | ScienceVerifyOilTriggerAction
  | ScienceConfigureLandingPadAction
  | ScienceLaunchOrbitalPlatformAction
  | ScienceVerifyLabsAction;

export interface ScienceTutorialPhase {
  id: string;
  title: string;
  summary: string;
  actions: ScienceTutorialAction[];
}


export interface ScienceTutorialPlan {
  stage:
    | 'red_green_labs'
    | 'military_wing'
    | 'oil_gathering_pumpjack'
    | 'blue_science_wing'
    | 'purple_science_wing'
    | 'yellow_science_wing'
    | 'space_science_wing'
    | 'expand_in_place';
  phases: ScienceTutorialPhase[];
  labAnchors: GridCoord[];
  labStampBounds: { gx: number; gz: number; width: number; height: number } | null;
  labMilitaryPort: ResolvedStampPort | null;
  labBluePort: ResolvedStampPort | null;
  labPurpleYellowPort?: ResolvedStampPort | null;
  powerNodes: PlannedPowerNode[];
  targetRatesPerMin: {
    red: number;
    green: number;
    military: number;
    blue: number;
    purple?: number;
    yellow?: number;
    space?: number;
  };
}

export interface ScienceTutorialPlanResult {
  ok: boolean;
  plan: ScienceTutorialPlan | null;
  blockedReason: string | null;
}


// ============================================================================
// Live Factory Inspection & Producer Tapping
// ============================================================================

export function getPort(inst: InstantiatedTutorialStamp, portId: string): ResolvedStampPort {
  const found = inst.ports.find((p) => p.id === portId);
  if (!found) {
    throw new Error(`Missing port "${portId}" on stamp "${inst.stampId}"`);
  }
  return found;
}


interface ProducerTapCandidate {
  sourceMachine: CapytorioMachine;
  inserterGx: number;
  inserterGz: number;
  inserterDir: CapytorioDirection;
  inserterToolId: 'inserter' | 'long_handed_inserter';
  beltStartGx: number;
  beltStartGz: number;
  score: number;
}

/**
 * Finds the cleanest open perimeter taps (1 Inserter or reach-2 Long-handed Inserter pulling out
 * onto 1 Belt start tile) on an existing chest, assembler, furnace, drill, or belt producing `itemId`.
 */
function findTapCandidatesOnExistingProducer(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  targetPort: GridCoord,
  reserved: ReadonlySet<string>,
  preferChestsFirst: boolean = true,
  maxCandidates: number = 12,
  tappedSources?: ReadonlySet<string>
): ProducerTapCandidate[] {
  const machines = Array.from(engine.machines.values());
  const staticTopo = inferStaticBeltItemTopology(engine);
  const candidates: ProducerTapCandidate[] = [];

  let hasLiveBeltForItem = false;
  for (let i = 0; i < machines.length; i++) {
    const bm = machines[i];
    if (bm.type !== 'belt' || bm.beltItems.length === 0) continue;
    let allMatch = true;
    for (let bi = 0; bi < bm.beltItems.length; bi++) {
      if (bm.beltItems[bi].item !== itemId) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      hasLiveBeltForItem = true;
      break;
    }
  }

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const isChest = isCapytorioStorageChest(m);
    const isBelt = m.type === 'belt';
    const isProducer =
      isChest || m.type === 'assembler' || m.type === 'furnace' || m.type === 'drill' || isBelt;
    if (!isProducer) continue;
    if (isBelt) {
      if (isSolidOreTile(m.gx, m.gz)) continue;
      const bKey = tileKey(m.gx, m.gz);
      if (m.beltItems.length === 0) {
        const inf = staticTopo.beltItemsByTile.get(bKey);
        if (!inf || inf.size !== 1 || !inf.has(itemId)) continue;
      } else {
        let allMatch = true;
        for (let bi = 0; bi < m.beltItems.length; bi++) {
          if (m.beltItems[bi].item !== itemId) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) continue;
      }
      // Also check immediate upstream belt tile so we never tap a sushi/mixed belt that momentarily holds one itemId
      const prevGx = m.gx - CAPYTORIO_DIR_DX[m.dir];
      const prevGz = m.gz - CAPYTORIO_DIR_DZ[m.dir];
      const prevM = engine.getMachineAt(prevGx, prevGz);
      if (prevM && prevM.type === 'belt') {
        if (prevM.beltItems.length > 0) {
          let prevPure = true;
          for (let bi = 0; bi < prevM.beltItems.length; bi++) {
            if (prevM.beltItems[bi].item !== itemId) {
              prevPure = false;
              break;
            }
          }
          if (!prevPure) continue;
        } else {
          const prevInf = staticTopo.beltItemsByTile.get(tileKey(prevGx, prevGz));
          if (prevInf && (prevInf.size > 1 || !prevInf.has(itemId))) continue;
        }
      }
    } else {
      if (!doesMachineProduceItem(engine, m, itemId)) continue;
      if (isChest) {
        // Never tap a mixed storage chest (e.g. a Starter mall chest holding multiple item types) with an unfiltered inserter
        let chestPure = true;
        for (const k in m.outputBuffer) {
          if ((m.outputBuffer[k as CapytorioItemId] ?? 0) > 0 && k !== itemId) {
            chestPure = false;
            break;
          }
        }
        if (!chestPure) continue;
      }
    }

    const fp = getMachineFootprintRect(m);
    const sourceKey = tileKey(m.gx, m.gz);
    const alreadyTappedInPlan = tappedSources?.has(sourceKey) ?? false;
    // Detect if a storage chest already has an existing output inserter pulling from it in the live world,
    // because adding a faster long_handed_inserter (1.4x) onto the same 1-item chest starves slower inserters (1.0x).
    let chestHasExistingOutTap = false;
    if (isChest) {
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        const adj = engine.getMachineAt(m.gx + CAPYTORIO_DIR_DX[d], m.gz + CAPYTORIO_DIR_DZ[d]);
        if (adj && adj.type === 'inserter' && adj.dir === d) {
          chestHasExistingOutTap = true;
          break;
        }
      }
    }
    let beltDeadEndPenalty = 0;
    if (isBelt) {
      if (hasLiveBeltForItem && m.beltItems.length === 0) {
        beltDeadEndPenalty += 180;
      }
      const nextM = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[m.dir],
        m.gz + CAPYTORIO_DIR_DZ[m.dir]
      );
      if (
        !nextM ||
        (nextM.type !== 'belt' && nextM.type !== 'tunnel' && nextM.type !== 'splitter')
      ) {
        beltDeadEndPenalty += 45;
      }
      // Check if an adjacent reach-1 or reach-2 inserter is already draining this belt tile into a consumer building
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        for (let reach = 1; reach <= 2; reach++) {
          const adj = engine.getMachineAt(
            m.gx + CAPYTORIO_DIR_DX[d] * reach,
            m.gz + CAPYTORIO_DIR_DZ[d] * reach
          );
          if (adj && adj.type === 'inserter' && adj.dir === d) {
            const insReach = adj.variantItemId === 'long_handed_inserter' ? 2 : 1;
            if (insReach !== reach) continue;
            const dst = engine.getMachineAt(
              adj.gx + CAPYTORIO_DIR_DX[d] * insReach,
              adj.gz + CAPYTORIO_DIR_DZ[d] * insReach
            );
            if (dst && (dst.type === 'assembler' || dst.type === 'furnace' || dst.type === 'lab')) {
              beltDeadEndPenalty += 35;
              break;
            }
          }
        }
        if (beltDeadEndPenalty >= 80 && !hasLiveBeltForItem) break;
      }
    }
    const furnaceHasActivity =
      m.type === 'furnace' &&
      ((m.outputBuffer[itemId] ?? 0) > 0 || Object.keys(m.inputBuffer).length > 0);
    const basePriority =
      (isChest
        ? preferChestsFirst
          ? -100
          : -40
        : isBelt
          ? -60 + beltDeadEndPenalty
          : m.type === 'assembler'
            ? -50
            : m.type === 'furnace'
              ? furnaceHasActivity
                ? -20
                : 60
              : -10) + (alreadyTappedInPlan ? (isChest ? 220 : 90) : 0);

    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      const dx = CAPYTORIO_DIR_DX[dir];
      const dz = CAPYTORIO_DIR_DZ[dir];
      // Enumerate tiles along the face of `fp` facing `dir`
      const faceTiles: GridCoord[] = [];
      if (dir === 0) {
        for (let x = fp.gx; x < fp.gx + fp.w; x++) faceTiles.push({ gx: x, gz: fp.gz - 1 });
      } else if (dir === 2) {
        for (let x = fp.gx; x < fp.gx + fp.w; x++) faceTiles.push({ gx: x, gz: fp.gz + fp.h });
      } else if (dir === 1) {
        for (let z = fp.gz; z < fp.gz + fp.h; z++) faceTiles.push({ gx: fp.gx + fp.w, gz: z });
      } else {
        for (let z = fp.gz; z < fp.gz + fp.h; z++) faceTiles.push({ gx: fp.gx - 1, gz: z });
      }

      const depthAlongDir = dir === 0 || dir === 2 ? fp.h : fp.w;

      const isDrillSource = m.type === 'drill';
      for (let f = 0; f < faceTiles.length; f++) {
        const ins = faceTiles[f];
        // 1. Standard reach-1 inserter right on the face
        const bStartGx = ins.gx + dx;
        const bStartGz = ins.gz + dz;
        const stdOnOre = isSolidOreTile(ins.gx, ins.gz) || isSolidOreTile(bStartGx, bStartGz);
        if (
          (!stdOnOre || isDrillSource) &&
          isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
          isTileAvailable(engine, reserved, bStartGx, bStartGz)
        ) {
          const dist = manhattan({ gx: bStartGx, gz: bStartGz }, targetPort);
          candidates.push({
            sourceMachine: m,
            inserterGx: ins.gx,
            inserterGz: ins.gz,
            inserterDir: dir,
            inserterToolId: 'inserter',
            beltStartGx: bStartGx,
            beltStartGz: bStartGz,
            score: basePriority + dist + (stdOnOre ? 400 : 0),
          });
        }

        // 2. Reach-2 long_handed_inserter on the face (for 2x2+ / 3x3+ buildings) jumping over a 1-tile perimeter belt
        if (depthAlongDir >= 2) {
          const longDropGx = ins.gx + dx * 2;
          const longDropGz = ins.gz + dz * 2;
          const longOnOre = isSolidOreTile(ins.gx, ins.gz) || isSolidOreTile(longDropGx, longDropGz);
          if (
            (!longOnOre || isDrillSource) &&
            isTileAvailable(engine, reserved, ins.gx, ins.gz) &&
            isTileAvailable(engine, reserved, longDropGx, longDropGz)
          ) {
            const dist = manhattan({ gx: longDropGx, gz: longDropGz }, targetPort);
            candidates.push({
              sourceMachine: m,
              inserterGx: ins.gx,
              inserterGz: ins.gz,
              inserterDir: dir,
              inserterToolId: 'long_handed_inserter',
              beltStartGx: longDropGx,
              beltStartGz: longDropGz,
              score: basePriority + 8 + dist + (longOnOre ? 400 : 0),
            });
          }
        }

        // 3. Reach-2 long_handed_inserter standing 2 tiles out from the face (works even on 1x1 chests!)
        const farInsGx = ins.gx + dx;
        const farInsGz = ins.gz + dz;
        const farDropGx = farInsGx + dx * 2;
        const farDropGz = farInsGz + dz * 2;
        const farOnOre = isSolidOreTile(farInsGx, farInsGz) || isSolidOreTile(farDropGx, farDropGz);
        if (
          (!farOnOre || isDrillSource) &&
          isTileAvailable(engine, reserved, farInsGx, farInsGz) &&
          isTileAvailable(engine, reserved, farDropGx, farDropGz)
        ) {
          const dist = manhattan({ gx: farDropGx, gz: farDropGz }, targetPort);
          const longChestPenalty = isChest && (chestHasExistingOutTap || alreadyTappedInPlan) ? 140 : 0;
          candidates.push({
            sourceMachine: m,
            inserterGx: farInsGx,
            inserterGz: farInsGz,
            inserterDir: dir,
            inserterToolId: 'long_handed_inserter',
            beltStartGx: farDropGx,
            beltStartGz: farDropGz,
            score: basePriority + 12 + longChestPenalty + dist + (farOnOre ? 400 : 0),
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates.slice(0, maxCandidates);
}

interface CoalDrillCandidate {
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  ejectGx: number;
  ejectGz: number;
  poleGx: number;
  poleGz: number;
  score: number;
}

export interface PlannedCoalTrunkState {
  /** Straight off-ore Coal trunk belt tiles already scheduled in the current planning pass. */
  beltTiles: Array<{ gx: number; gz: number; dir: CapytorioDirection }>;
  /** Keys of trunk tiles already tapped by a splitter in this planning pass. */
  tappedKeys: Set<string>;
}

/**
 * Records straight, off-ore, non-tunnel belt segments from a planned belt drag into `trunk`
 * so subsequent Coal consumers in the same tutorial stage can branch off via even 50/50 splitters.
 */
function recordStraightTrunkTiles(
  drag: PlannedBeltDrag,
  trunk: PlannedCoalTrunkState | undefined
): void {
  if (!trunk || drag.path.length < 3) return;
  const tunnelKeys = new Set<string>();
  if (drag.tunnels) {
    for (let i = 0; i < drag.tunnels.length; i++) {
      const t = drag.tunnels[i];
      const dx = CAPYTORIO_DIR_DX[t.dir];
      const dz = CAPYTORIO_DIR_DZ[t.dir];
      const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
      for (let s = 0; s <= span; s++) {
        tunnelKeys.add(tileKey(t.entry.gx + dx * s, t.entry.gz + dz * s));
      }
    }
  }
  const existing = new Set<string>(trunk.beltTiles.map((b) => tileKey(b.gx, b.gz)));
  for (let i = 1; i < drag.path.length - 1; i++) {
    const prev = drag.path[i - 1];
    const cur = drag.path[i];
    const next = drag.path[i + 1];
    const dx1 = cur.gx - prev.gx;
    const dz1 = cur.gz - prev.gz;
    const dx2 = next.gx - cur.gx;
    const dz2 = next.gz - cur.gz;
    if (Math.abs(dx1) + Math.abs(dz1) !== 1 || dx1 !== dx2 || dz1 !== dz2) continue;
    const k = tileKey(cur.gx, cur.gz);
    if (existing.has(k) || tunnelKeys.has(k) || isSolidOreTile(cur.gx, cur.gz)) continue;
    const dir: CapytorioDirection = dx1 === 1 ? 1 : dx1 === -1 ? 3 : dz1 === 1 ? 2 : 0;
    existing.add(k);
    trunk.beltTiles.push({ gx: cur.gx, gz: cur.gz, dir });
  }
}

/**
 * Splits a second/downstream Coal consumer cleanly 50/50 off a Coal trunk planned earlier
 * in the same planning pass — eliminating duplicate Coal mines!
 */
function trySplitFromPlannedCoalTrunk(
  engine: CapytorioFactoryEngine,
  sharedCoalTrunk: PlannedCoalTrunkState,
  targetPort: ResolvedStampPort,
  reserved: Set<string>,
  beltLabel: string,
  beltThought: string,
  softAvoidRunways?: ReadonlySet<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): { ok: true; actions: ScienceTutorialAction[] } | null {
  if (sharedCoalTrunk.beltTiles.length < 3) return null;

  interface PlannedSplitCand {
    splitterGx: number;
    splitterGz: number;
    dir: CapytorioDirection;
    trunkKey: string;
    adjGx: number;
    adjGz: number;
    branchExitGx: number;
    branchExitGz: number;
    score: number;
  }

  const cands: PlannedSplitCand[] = [];
  for (let i = 0; i < sharedCoalTrunk.beltTiles.length; i++) {
    const b = sharedCoalTrunk.beltTiles[i];
    const bKey = tileKey(b.gx, b.gz);
    const dx = CAPYTORIO_DIR_DX[b.dir];
    const dz = CAPYTORIO_DIR_DZ[b.dir];
    const prevKey = tileKey(b.gx - dx, b.gz - dz);
    const nextKey = tileKey(b.gx + dx, b.gz + dz);
    if (
      sharedCoalTrunk.tappedKeys.has(bKey) ||
      sharedCoalTrunk.tappedKeys.has(prevKey) ||
      sharedCoalTrunk.tappedKeys.has(nextKey)
    ) {
      continue;
    }
    const isVert = b.dir === 0 || b.dir === 2;
    const offsets = isVert
      ? [
          { sGx: b.gx, sGz: b.gz, adjGx: b.gx + 1, adjGz: b.gz },
          { sGx: b.gx - 1, sGz: b.gz, adjGx: b.gx - 1, adjGz: b.gz },
        ]
      : [
          { sGx: b.gx, sGz: b.gz, adjGx: b.gx, adjGz: b.gz + 1 },
          { sGx: b.gx, sGz: b.gz - 1, adjGx: b.gx, adjGz: b.gz - 1 },
        ];
    for (let oi = 0; oi < offsets.length; oi++) {
      const o = offsets[oi];
      if (isSolidOreTile(o.adjGx, o.adjGz) || !isTileAvailable(engine, reserved, o.adjGx, o.adjGz)) {
        continue;
      }
      const exitGx = o.adjGx + dx;
      const exitGz = o.adjGz + dz;
      if (isSolidOreTile(exitGx, exitGz) || !isTileAvailable(engine, reserved, exitGx, exitGz)) {
        continue;
      }
      cands.push({
        splitterGx: o.sGx,
        splitterGz: o.sGz,
        dir: b.dir,
        trunkKey: bKey,
        adjGx: o.adjGx,
        adjGz: o.adjGz,
        branchExitGx: exitGx,
        branchExitGz: exitGz,
        score: manhattan({ gx: exitGx, gz: exitGz }, targetPort),
      });
    }
  }

  cands.sort((a, b) => a.score - b.score);
  const limit = Math.min(10, cands.length);
  for (let i = 0; i < limit; i++) {
    const c = cands[i];
    const tryRes = new Set(reserved);
    tryRes.add(tileKey(c.adjGx, c.adjGz));
    tryRes.add(tileKey(c.branchExitGx, c.branchExitGz));
    const drag = buildBeltDragAction(
      engine,
      { gx: c.branchExitGx, gz: c.branchExitGz },
      { gx: targetPort.gx, gz: targetPort.gz },
      targetPort.dir,
      tryRes,
      beltLabel,
      beltThought,
      true,
      softAvoidRunways,
      true,
      undefined,
      behindModuleStrips
    );
    if (!drag) continue;
    for (const k of tryRes) reserved.add(k);
    sharedCoalTrunk.tappedKeys.add(c.trunkKey);
    sharedCoalTrunk.tappedKeys.add(tileKey(c.adjGx, c.adjGz));
    recordStraightTrunkTiles(drag, sharedCoalTrunk);
    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: 'Split Shared Coal Trunk 50/50',
          machineType: 'splitter',
          toolId: 'splitter',
          gx: c.splitterGx,
          gz: c.splitterGz,
          dir: c.dir,
          thought: 'Splitting our unified Coal mining trunk evenly 50/50 avoids building a duplicate Coal mine.',
        },
        drag,
      ],
    };
  }
  return null;
}

/**
 * Unified Iron/Copper-style Coal mining array builder (middle-edge exit, longest single inward line
 * first up to full yellow-belt capacity of 24 drills, zero empty-row gaps).
 * - If `sharedCoalTrunk` already has a Coal trunk planned earlier in this same stage, branches off
 *   it with an even 50/50 splitter instead of building a second Coal mine.
 * - Falls back cleanly to a single drill only on tiny/cramped custom test patches where < 2 drills fit.
 */
export function planFallbackCoalDrillAndBelt(
  engine: CapytorioFactoryEngine,
  targetPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  poleLabelPrefix: string,
  beltLabel: string,
  beltThought: string,
  poleBudget?: TutorialPoleBudget,
  softAvoidRunways?: ReadonlySet<string>,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  sharedCoalTrunk?: PlannedCoalTrunkState
): { ok: true; actions: ScienceTutorialAction[] } | { ok: false; reason: string } {
  // 1. Reuse an already-planned Coal trunk in this same stage via an even 50/50 splitter!
  if (sharedCoalTrunk && sharedCoalTrunk.beltTiles.length >= 3) {
    const splitRes = trySplitFromPlannedCoalTrunk(
      engine,
      sharedCoalTrunk,
      targetPort,
      reserved,
      beltLabel,
      beltThought,
      softAvoidRunways,
      behindModuleStrips
    );
    if (splitRes) return splitRes;
  }

  const nearTarget: GridCoord = { gx: targetPort.gx, gz: targetPort.gz };

  // 2. Unified Iron/Copper-style full-belt Coal mining array (middle-edge, longest-line-first, up to 24 drills)
  const patchTiles = collectContiguousResourcePatchTiles('coal', nearTarget, 360);
  if (patchTiles.length >= 6) {
    const rawArrays = findScalableMiningArrayCandidates(
      engine,
      patchTiles,
      'coal',
      reserved,
      STARTER_FULL_BELT_TARGET_DRILLS,
      2,
      12
    );
    const orientedArrays = rawArrays.map((arr) =>
      orientMiningArrayTowardTarget(engine, arr, reserved, nearTarget)
    );
    orientedArrays.sort((a, b) => {
      // Strongly prefer full long arrays whose collector exit faces toward the factory
      const distA = manhattan(a.exitTile, nearTarget);
      const distB = manhattan(b.exitTile, nearTarget);
      return b.drills.length * 140 - distB - (a.drills.length * 140 - distA);
    });

    for (let ai = 0; ai < Math.min(6, orientedArrays.length); ai++) {
      const arr = orientedArrays[ai];
      const trialReserved = new Set<string>(reserved);
      const trialPower = [...powerNodes];
      const trialBudget = poleBudget ? { ...poleBudget } : undefined;

      // Reserve all drills + collector belts + aux belts
      for (let di = 0; di < arr.drills.length; di++) {
        reserveRect(trialReserved, arr.drills[di].gx, arr.drills[di].gz, 3, 3);
      }
      for (let bi = 0; bi < arr.oreBelt.length; bi++) {
        trialReserved.add(tileKey(arr.oreBelt[bi].gx, arr.oreBelt[bi].gz));
      }
      if (arr.auxBelts) {
        for (let xi = 0; xi < arr.auxBelts.length; xi++) {
          const aux = arr.auxBelts[xi];
          for (let bi = 0; bi < aux.path.length; bi++) {
            trialReserved.add(tileKey(aux.path[bi].gx, aux.path[bi].gz));
          }
        }
      }

      const routeStart: GridCoord = {
        gx: arr.exitTile.gx + CAPYTORIO_DIR_DX[arr.beltDir],
        gz: arr.exitTile.gz + CAPYTORIO_DIR_DZ[arr.beltDir],
      };
      if (!isTileAvailable(engine, trialReserved, routeStart.gx, routeStart.gz)) continue;
      trialReserved.add(tileKey(routeStart.gx, routeStart.gz));

      const trunkBelt = buildBeltDragAction(
        engine,
        routeStart,
        { gx: targetPort.gx, gz: targetPort.gz },
        targetPort.dir,
        trialReserved,
        beltLabel,
        beltThought,
        true,
        softAvoidRunways,
        true,
        undefined,
        behindModuleStrips
      );
      if (!trunkBelt) continue;

      // Power every electric mining drill cleanly without blocking collector belts
      const poleActions: ScienceTutorialAction[] = [];
      for (let di = 0; di < arr.drills.length; di++) {
        const d = arr.drills[di];
        let powered = false;
        for (let oz = 0; oz < 3 && !powered; oz++) {
          for (let ox = 0; ox < 3 && !powered; ox++) {
            if (isTilePoweredByNodes(trialPower, d.gx + ox, d.gz + oz)) powered = true;
          }
        }
        if (powered) continue;

        // Try clean outer flank tiles adjacent to the 3x3 drill
        const flankCandidates: GridCoord[] = [
          { gx: d.gx - 1, gz: d.gz + 1 },
          { gx: d.gx + 3, gz: d.gz + 1 },
          { gx: d.gx + 1, gz: d.gz - 1 },
          { gx: d.gx + 1, gz: d.gz + 3 },
          { gx: d.gx - 1, gz: d.gz },
          { gx: d.gx + 3, gz: d.gz + 2 },
          { gx: d.gx, gz: d.gz - 1 },
          { gx: d.gx + 2, gz: d.gz + 3 },
        ];
        let chosenPole: GridCoord | null = null;
        for (let fi = 0; fi < flankCandidates.length; fi++) {
          const fc = flankCandidates[fi];
          if (isTileAvailable(engine, trialReserved, fc.gx, fc.gz)) {
            chosenPole = fc;
            break;
          }
        }
        if (!chosenPole) continue;
        trialReserved.add(tileKey(chosenPole.gx, chosenPole.gz));
        const link = planPowerLink(
          engine,
          trialPower,
          chosenPole,
          trialReserved,
          poleLabelPrefix,
          trialBudget
        );
        trialPower.push(createPlannedPowerNode(chosenPole.gx, chosenPole.gz, 'small_electric_pole'));
        poleActions.push(
          {
            kind: 'place_machine',
            label: `${poleLabelPrefix}`,
            machineType: 'chest',
            toolId: 'small_electric_pole',
            gx: chosenPole.gx,
            gz: chosenPole.gz,
            dir: 0,
          },
          ...link
        );
      }

      // Commit winning unified Coal mining array
      reserved.clear();
      for (const k of trialReserved) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < trialPower.length; p++) powerNodes.push(trialPower[p]);
      if (poleBudget && trialBudget) Object.assign(poleBudget, trialBudget);

      const actions: ScienceTutorialAction[] = [];
      // Module-first order: collector belts, then electric mining drills, then power poles, then outgoing trunk
      if (arr.oreBelt.length > 0) {
        actions.push({
          kind: 'drag_belt_line',
          label: 'Coal Mining Collector Belt',
          path: arr.oreBelt.map((pt) => ({ gx: pt.gx, gz: pt.gz })),
          tunnels: [],
          finalDirOverride: arr.beltDir,
          thought: 'Collecting our middle-edge Coal mining rows onto one shared yellow belt.',
        });
      }
      if (arr.auxBelts) {
        for (let xi = 0; xi < arr.auxBelts.length; xi++) {
          const aux = arr.auxBelts[xi];
          if (aux.path.length === 0) continue;
          actions.push({
            kind: 'drag_belt_line',
            label: 'Coal Mining Branch Belt',
            path: aux.path.map((pt) => ({ gx: pt.gx, gz: pt.gz })),
            tunnels: [],
            finalDirOverride: aux.finalDir,
            thought: 'Merging parallel Coal drill rows cleanly into the primary Coal collector belt.',
          });
        }
      }
      for (let di = 0; di < arr.drills.length; di++) {
        const d = arr.drills[di];
        actions.push({
          kind: 'place_machine',
          label: `Coal Electric Mining Drill ${di + 1}`,
          machineType: 'drill',
          toolId: 'electric_mining_drill',
          gx: d.gx,
          gz: d.gz,
          dir: d.dir,
          thought: 'Mining Coal with the same full-belt middle-edge array layout used for Iron and Copper.',
        });
      }
      actions.push(...poleActions, trunkBelt);

      // Record trunk belt tiles so sibling consumers in the same planning pass split 50/50 off this trunk
      recordStraightTrunkTiles(trunkBelt, sharedCoalTrunk);
      return { ok: true, actions };
    }
  }

  // 3. Single-drill fallback ONLY for tiny/cramped patches where < 2 drills fit
  const candidates: CoalDrillCandidate[] = [];
  const tryDrillAt = (gx: number, gz: number): void => {
    let coalCount = 0;
    for (let ox = 0; ox < 3; ox++) {
      for (let oz = 0; oz < 3; oz++) {
        if (sampleCapytorioBaseResource(gx + ox, gz + oz)?.resource === 'coal') coalCount++;
      }
    }
    if (coalCount < 1) return;
    if (!isRectAvailable(engine, reserved, gx, gz, 3, 3)) return;

    for (let dir = 0 as CapytorioDirection; dir < 4; dir = (dir + 1) as CapytorioDirection) {
      const eject = computeMachineFrontEjectTile(gx, gz, 3, 3, dir);
      if (!isTileAvailable(engine, reserved, eject.targetGx, eject.targetGz)) continue;
      let poleSpot: GridCoord | null = null;
      const candPoles: GridCoord[] = [
        { gx: gx - 1, gz: gz + 1 },
        { gx: gx + 3, gz: gz + 1 },
        { gx: gx + 1, gz: gz - 1 },
        { gx: gx + 1, gz: gz + 3 },
        { gx: gx - 1, gz: gz },
        { gx: gx + 3, gz: gz + 2 },
      ];
      for (let p = 0; p < candPoles.length; p++) {
        const cp = candPoles[p];
        if (cp.gx === eject.targetGx && cp.gz === eject.targetGz) continue;
        if (isTileAvailable(engine, reserved, cp.gx, cp.gz)) {
          poleSpot = cp;
          break;
        }
      }
      if (!poleSpot) continue;

      const score = manhattan({ gx: eject.targetGx, gz: eject.targetGz }, nearTarget) - coalCount * 2;
      candidates.push({
        gx,
        gz,
        dir,
        ejectGx: eject.targetGx,
        ejectGz: eject.targetGz,
        poleGx: poleSpot.gx,
        poleGz: poleSpot.gz,
        score,
      });
    }
  };

  const searchRadius = 110;
  for (let dz = -searchRadius; dz <= searchRadius; dz += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      tryDrillAt(nearTarget.gx + dx, nearTarget.gz + dz);
    }
  }
  if (candidates.length < 4) {
    for (let dz = -48; dz <= 48; dz++) {
      for (let dx = -48; dx <= 48; dx++) {
        tryDrillAt(nearTarget.gx + dx, nearTarget.gz + dz);
      }
    }
  }
  if (candidates.length === 0) {
    const distantCoal = findNearestCapytorioResourceTiles('coal', nearTarget.gx, nearTarget.gz, 360, 48);
    const seenCoal = new Set<string>();
    for (let i = 0; i < distantCoal.length; i++) {
      const sp = distantCoal[i];
      for (const [ox, oz] of [
        [-1, -1],
        [0, 0],
        [-2, -1],
        [-1, -2],
      ] as const) {
        const key = `${sp.gx + ox},${sp.gz + oz}`;
        if (seenCoal.has(key)) continue;
        seenCoal.add(key);
        tryDrillAt(sp.gx + ox, sp.gz + oz);
      }
    }
  }
  if (candidates.length === 0) {
    for (let dz = -120; dz <= 120; dz += 2) {
      for (let dx = -120; dx <= 120; dx += 2) {
        tryDrillAt(CAPYTORIO_LANDING_PAD_GX + dx, CAPYTORIO_LANDING_PAD_GZ + dz);
      }
    }
  }

  if (candidates.length === 0) {
    return { ok: false, reason: 'Could not find an open Coal ore patch for a mining drill.' };
  }

  candidates.sort((a, b) => a.score - b.score);

  const triedEjects = new Set<string>();
  const triedDrillCenters: GridCoord[] = [];
  let attempts = 0;
  for (let i = 0; i < candidates.length && attempts < 24; i++) {
    const c = candidates[i];
    const ejKey = tileKey(c.ejectGx, c.ejectGz);
    if (triedEjects.has(ejKey)) continue;
    if (attempts >= 6) {
      let tooClose = false;
      for (let t = 0; t < triedDrillCenters.length; t++) {
        if (Math.abs(c.gx - triedDrillCenters[t].gx) + Math.abs(c.gz - triedDrillCenters[t].gz) < 4) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
    }
    triedEjects.add(ejKey);
    triedDrillCenters.push({ gx: c.gx, gz: c.gz });
    attempts++;

    const trialReserved = new Set(reserved);
    reserveRect(trialReserved, c.gx, c.gz, 3, 3);
    trialReserved.add(tileKey(c.poleGx, c.poleGz));
    trialReserved.add(ejKey);

    const drillBelt = buildBeltDragAction(
      engine,
      { gx: c.ejectGx, gz: c.ejectGz },
      { gx: targetPort.gx, gz: targetPort.gz },
      targetPort.dir,
      trialReserved,
      beltLabel,
      beltThought,
      true,
      softAvoidRunways,
      true,
      undefined,
      behindModuleStrips
    );
    if (!drillBelt) continue;

    for (const k of trialReserved) reserved.add(k);
    const drillPow = planPowerLink(
      engine,
      powerNodes,
      { gx: c.poleGx, gz: c.poleGz },
      reserved,
      poleLabelPrefix,
      poleBudget
    );
    powerNodes.push(
      createPlannedPowerNode(c.poleGx, c.poleGz, 'small_electric_pole')
    );
    recordStraightTrunkTiles(drillBelt, sharedCoalTrunk);
    const actions: ScienceTutorialAction[] = [
      {
        kind: 'place_machine',
        label: 'Coal Electric Mining Drill',
        machineType: 'drill',
        toolId: 'electric_mining_drill',
        gx: c.gx,
        gz: c.gz,
        dir: c.dir,
        thought: 'Mining Coal to feed Grenades, Plastic, and Steel smelting.',
      },
      {
        kind: 'place_machine',
        label: 'Coal Drill Pole',
        machineType: 'chest',
        toolId: 'small_electric_pole',
        gx: c.poleGx,
        gz: c.poleGz,
        dir: 0,
      },
      ...drillPow,
      drillBelt,
    ];
    return { ok: true, actions };
  }

  return { ok: false, reason: `Could not route ${beltLabel}.` };
}

export function collectExistingPowerNodes(engine: CapytorioFactoryEngine): PlannedPowerNode[] {
  const mainNodes = getMainGridNodes(engine);
  const seen = new Set<string>();
  const nodes: PlannedPowerNode[] = [];
  for (let i = 0; i < mainNodes.length; i++) {
    const n = mainNodes[i];
    const k = `${n.cx},${n.cz}`;
    if (!seen.has(k)) {
      seen.add(k);
      nodes.push(n);
    }
  }
  for (const m of engine.machines.values()) {
    if (!isCapytorioElectricPoleVariant(m.variantItemId)) continue;
    const poleId: TutorialElectricPoleId =
      m.variantItemId === 'substation' ||
      m.variantItemId === 'big_electric_pole' ||
      m.variantItemId === 'medium_electric_pole'
        ? m.variantItemId
        : 'small_electric_pole';
    const pn = createPlannedPowerNode(m.gx, m.gz, poleId);
    const k = `${pn.cx},${pn.cz}`;
    if (!seen.has(k)) {
      seen.add(k);
      nodes.push(pn);
    }
  }
  return nodes;
}

export function appendStampPowerNodes(
  powerNodes: PlannedPowerNode[],
  inst: InstantiatedTutorialStamp
): void {
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (isCapytorioElectricPoleVariant(m.toolId)) {
      const poleId: TutorialElectricPoleId =
        m.toolId === 'substation' ||
        m.toolId === 'big_electric_pole' ||
        m.toolId === 'medium_electric_pole'
          ? m.toolId
          : 'small_electric_pole';
      powerNodes.push(createPlannedPowerNode(m.gx, m.gz, poleId));
    }
  }
}

export function planPowerLink(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  target: GridCoord,
  reserved: Set<string>,
  labelPrefix: string,
  poleBudget?: TutorialPoleBudget,
  softAvoidKeys?: ReadonlySet<string>
): PlannedMachineBuild[] {
  const budget = poleBudget ?? createTutorialPoleBudget(engine);
  const smallWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS.small_electric_pole.maxWireDistance;
  const bridge = planMultiTierPoleBridge(
    engine,
    powerNodes,
    target.gx,
    target.gz,
    smallWireReach,
    reserved,
    budget,
    false,
    softAvoidKeys
  );
  if (bridge && bridge.length > 0) {
    const actions: PlannedMachineBuild[] = [];
    for (let i = 0; i < bridge.length; i++) {
      const p = bridge[i];
      if (Number.isFinite(budget[p.toolId])) {
        budget[p.toolId] = Math.max(0, budget[p.toolId] - 1);
      }
      reservePoleFootprint(reserved, p.gx, p.gz, p.toolId);
      powerNodes.push(createPlannedPowerNode(p.gx, p.gz, p.toolId));
      actions.push({
        kind: 'place_machine',
        label: `${labelPrefix} ${i + 1}`,
        machineType: 'chest',
        toolId: p.toolId,
        gx: p.gx,
        gz: p.gz,
        dir: 0,
        thought: 'Extending electric poles links this Science wing cleanly to the factory power grid.',
      });
    }
    return actions;
  }
  return [];
}

export function reserveStampPortAprons(
  reserved: Set<string>,
  inst: InstantiatedTutorialStamp
): void {
  const outputBeltKeys = new Set<string>();
  const stampBeltKeys = new Set<string>();
  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt') continue;
    if (p.flow === 'input') {
      const gx = p.gx - CAPYTORIO_DIR_DX[p.dir];
      const gz = p.gz - CAPYTORIO_DIR_DZ[p.dir];
      reserved.add(tileKey(gx, gz));
    } else if (p.flow === 'output') {
      outputBeltKeys.add(tileKey(p.gx, p.gz));
      const gx = p.gx + CAPYTORIO_DIR_DX[p.dir];
      const gz = p.gz + CAPYTORIO_DIR_DZ[p.dir];
      reserved.add(tileKey(gx, gz));
    }
  }
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType === 'belt') {
      stampBeltKeys.add(tileKey(m.gx, m.gz));
    }
  }
  // Reserve the tile immediately ahead of any dead-end internal belt tip so no other routed belt
  // can pass directly in front of it and accidentally receive spilled items.
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType !== 'belt') continue;
    const mk = tileKey(m.gx, m.gz);
    if (outputBeltKeys.has(mk)) continue;
    const fwdGx = m.gx + CAPYTORIO_DIR_DX[m.dir];
    const fwdGz = m.gz + CAPYTORIO_DIR_DZ[m.dir];
    const fwdKey = tileKey(fwdGx, fwdGz);
    if (!stampBeltKeys.has(fwdKey)) {
      reserved.add(fwdKey);
    }
  }
}

/**
 * Reserves a straight `depth`-tile approach corridor outside a belt port so earlier
 * belts/poles cannot wall off an inner or future-stage port inside a 1-tile pocket.
 * Returns only the newly-added coordinates so `releasePortCorridor` restores cleanly.
 */
export function reservePortCorridor(
  reserved: Set<string>,
  port: ResolvedStampPort,
  depth: number = 4
): GridCoord[] {
  const added: GridCoord[] = [];
  const stepSign = port.flow === 'input' ? -1 : 1;
  const dx = CAPYTORIO_DIR_DX[port.dir] * stepSign;
  const dz = CAPYTORIO_DIR_DZ[port.dir] * stepSign;
  for (let d = 1; d <= depth; d++) {
    const gx = port.gx + dx * d;
    const gz = port.gz + dz * d;
    const key = tileKey(gx, gz);
    if (!reserved.has(key)) {
      reserved.add(key);
      added.push({ gx, gz });
    }
  }
  return added;
}

export function releasePortCorridor(
  reserved: Set<string>,
  tiles: readonly GridCoord[]
): void {
  for (let i = 0; i < tiles.length; i++) {
    reserved.delete(tileKey(tiles[i].gx, tiles[i].gz));
  }
}

/**
 * Verifies that belt ports on `inst` open into clear, non-dead-end dry tiles
 * (never into an existing machine/pole, already-reserved tile, or 1-tile walled pocket).
 */
export function areStampBeltPortApronsOpen(
  engine: CapytorioFactoryEngine,
  inst: InstantiatedTutorialStamp,
  existingReserved: ReadonlySet<string>,
  minReachable: number = 6,
  outputOnly: boolean = false
): boolean {
  const stampTiles = new Set<string>();
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    const fp = computeMachineSizeForDir(m.machineType, m.dir, m.toolId);
    for (let dx = 0; dx < fp.w; dx++) {
      for (let dz = 0; dz < fp.h; dz++) {
        stampTiles.add(tileKey(m.gx + dx, m.gz + dz));
      }
    }
  }

  const hasOpenCorridor = (startGx: number, startGz: number): boolean => {
    const startKey = tileKey(startGx, startGz);
    if (stampTiles.has(startKey) || !isTileAvailable(engine, existingReserved, startGx, startGz)) {
      return false;
    }
    const visited = new Set<string>([startKey]);
    const queue: GridCoord[] = [{ gx: startGx, gz: startGz }];
    for (let head = 0; head < queue.length && visited.size < minReachable; head++) {
      const cur = queue[head];
      for (let d = 0 as CapytorioDirection; d < 4; d = (d + 1) as CapytorioDirection) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        const nk = tileKey(nx, nz);
        if (visited.has(nk) || stampTiles.has(nk)) continue;
        if (!isTileAvailable(engine, existingReserved, nx, nz)) continue;
        visited.add(nk);
        queue.push({ gx: nx, gz: nz });
      }
    }
    return visited.size >= minReachable;
  };

  for (let i = 0; i < inst.ports.length; i++) {
    const p = inst.ports[i];
    if (p.kind !== 'belt') continue;
    if (p.flow === 'output') {
      const gx1 = p.gx + CAPYTORIO_DIR_DX[p.dir];
      const gz1 = p.gz + CAPYTORIO_DIR_DZ[p.dir];
      const gx2 = p.gx + CAPYTORIO_DIR_DX[p.dir] * 2;
      const gz2 = p.gz + CAPYTORIO_DIR_DZ[p.dir] * 2;
      if (
        !hasOpenCorridor(gx1, gz1) ||
        stampTiles.has(tileKey(gx2, gz2)) ||
        !isTileAvailable(engine, existingReserved, gx2, gz2)
      ) {
        return false;
      }
    } else if (!outputOnly && p.flow === 'input') {
      const gx1 = p.gx - CAPYTORIO_DIR_DX[p.dir];
      const gz1 = p.gz - CAPYTORIO_DIR_DZ[p.dir];
      const gx2 = p.gx - CAPYTORIO_DIR_DX[p.dir] * 2;
      const gz2 = p.gz - CAPYTORIO_DIR_DZ[p.dir] * 2;
      if (
        !hasOpenCorridor(gx1, gz1) ||
        stampTiles.has(tileKey(gx2, gz2)) ||
        !isTileAvailable(engine, existingReserved, gx2, gz2)
      ) {
        return false;
      }
    }
  }
  return true;
}

export function isTilePoweredByNodes(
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

export function ensureTilePowered(
  engine: CapytorioFactoryEngine,
  powerNodes: PlannedPowerNode[],
  gx: number,
  gz: number,
  reserved: Set<string>,
  labelPrefix: string,
  poleBudget?: TutorialPoleBudget
): PlannedMachineBuild[] {
  if (isTilePoweredByNodes(powerNodes, gx, gz)) return [];
  // Find an open tile within small_electric_pole 5x5 supply range (|dx|<=2, |dz|<=2)
  let poleTile: GridCoord | null = null;
  let bestScore = Infinity;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dz === 0) continue;
      const px = gx + dx;
      const pz = gz + dz;
      if (!isTileAvailable(engine, reserved, px, pz)) continue;
      const d = Math.abs(dx) + Math.abs(dz);
      if (d < bestScore) {
        bestScore = d;
        poleTile = { gx: px, gz: pz };
      }
    }
  }
  if (!poleTile) return [];
  reservePoleFootprint(reserved, poleTile.gx, poleTile.gz, 'small_electric_pole');
  const bridge = planPowerLink(
    engine,
    powerNodes,
    poleTile,
    reserved,
    `${labelPrefix} Relay`,
    poleBudget
  );
  powerNodes.push(createPlannedPowerNode(poleTile.gx, poleTile.gz, 'small_electric_pole'));
  return [
    ...bridge,
    {
      kind: 'place_machine',
      label: labelPrefix,
      machineType: 'chest',
      toolId: 'small_electric_pole',
      gx: poleTile.gx,
      gz: poleTile.gz,
      dir: 0,
      thought: 'Adding a local electric pole ensures this tap inserter stays powered.',
    },
  ];
}

export function buildBeltDragAction(
  engine: CapytorioFactoryEngine,
  start: GridCoord,
  goal: GridCoord,
  goalEntryDir: CapytorioDirection,
  reserved: Set<string>,
  label: string,
  thought: string,
  allowGoalOccupied: boolean = true,
  softAvoidRunways?: ReadonlySet<string>,
  allowReleaseInlineApproach: boolean = true,
  longitudinalAvoidDir?: CapytorioDirection,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): PlannedBeltDrag | null {
  // Approach candidates: prefer inline preGoal (`goal - dir`), then orthogonal side-loading neighbors of `goal`
  const approachCandidates: GridCoord[] = [];
  if (allowGoalOccupied) {
    approachCandidates.push({
      gx: goal.gx - CAPYTORIO_DIR_DX[goalEntryDir],
      gz: goal.gz - CAPYTORIO_DIR_DZ[goalEntryDir],
    });
    const leftDir = ((goalEntryDir + 3) & 3) as CapytorioDirection;
    const rightDir = ((goalEntryDir + 1) & 3) as CapytorioDirection;
    approachCandidates.push({
      gx: goal.gx + CAPYTORIO_DIR_DX[leftDir],
      gz: goal.gz + CAPYTORIO_DIR_DZ[leftDir],
    });
    approachCandidates.push({
      gx: goal.gx + CAPYTORIO_DIR_DX[rightDir],
      gz: goal.gz + CAPYTORIO_DIR_DZ[rightDir],
    });
  } else {
    approachCandidates.push(goal);
  }

  let routed: { path: GridCoord[]; tunnels: Array<{ entry: GridCoord; exit: GridCoord; dir: CapytorioDirection }> } | null = null;
  let bestCost = Infinity;
  if (!engine.canFootprintFit(start.gx, start.gz, 1, 1, undefined, false, false)) return null;
  const startKey = tileKey(start.gx, start.gz);

  const hasBehindStrips = Boolean(behindModuleStrips && behindModuleStrips.length > 0);
  const behindModes: ReadonlyArray<'hard' | 'graded_soft'> = hasBehindStrips
    ? ['hard', 'graded_soft']
    : ['hard'];

  for (let mi = 0; mi < behindModes.length && !routed; mi++) {
    const mode = behindModes[mi];
    for (let c = 0; c < approachCandidates.length; c++) {
      const cand = approachCandidates[c];
      if (!engine.canFootprintFit(cand.gx, cand.gz, 1, 1, undefined, false, false)) continue;
      const candKey = tileKey(cand.gx, cand.gz);
      // Side-loading approach tiles (c > 0) — and inline tiles when `allowReleaseInlineApproach === false` —
      // MUST NOT overwrite any already-reserved stamp tile, sibling Main Bus head, or parallel belt!
      if ((c > 0 || !allowReleaseInlineApproach) && reserved.has(candKey)) continue;
      // Temporarily release only `start` and (when permitted) the port's own inline apron (`c === 0`) from the blocked set
      const blocked = new Set(reserved);
      blocked.delete(startKey);
      if (c === 0 && allowReleaseInlineApproach) {
        blocked.delete(candKey);
      }
      const spanDist = manhattan(start, cand);
      const baseBudget =
        spanDist > 260
          ? Math.min(200000, spanDist * 380)
          : spanDist > 140
            ? 150000
            : spanDist > 60
              ? 88000
              : spanDist > 30
                ? 56000
                : 32000;
      const distBudget = c === 0 ? baseBudget : Math.min(baseBudget, 88000);
      const res = routeBeltWithTunnels(
        engine,
        start,
        cand,
        blocked,
        true,
        distBudget,
        4,
        softAvoidRunways,
        longitudinalAvoidDir !== undefined ? 36 : 2.5,
        undefined,
        undefined,
        c === 0 ? goalEntryDir : undefined,
        longitudinalAvoidDir,
        hasBehindStrips ? behindModuleStrips : undefined,
        mode
      );
      if (res) {
        const routeCost = res.path.length + res.tunnels.length * 4 + (c === 0 ? 0 : 0.5);
        if (routeCost < bestCost) {
          bestCost = routeCost;
          routed = res;
        }
        // Fast-exit only when inline approach is already near-optimal with zero tunnels!
        if (c === 0 && res.path.length <= spanDist + 4 && res.tunnels.length === 0) {
          break;
        }
      }
    }
  }
  if (!routed) return null;

  const fullPath: GridCoord[] = [...routed.path];
  // Do NOT overwrite the stamp's port belt itself if it's already placed by the stamp — stop at approach tile
  // and point the final tile directly into `goal`!
  const finalTail = fullPath[fullPath.length - 1];
  let finalDir: CapytorioDirection = goalEntryDir;
  if (finalTail) {
    const dx = goal.gx - finalTail.gx;
    const dz = goal.gz - finalTail.gz;
    if (Math.abs(dx) + Math.abs(dz) === 1) {
      if (dx === 1) finalDir = 1;
      else if (dx === -1) finalDir = 3;
      else if (dz === 1) finalDir = 2;
      else finalDir = 0;
    }
  }

  for (let i = 0; i < fullPath.length; i++) {
    reserved.add(tileKey(fullPath[i].gx, fullPath[i].gz));
  }
  for (let i = 0; i < routed.tunnels.length; i++) {
    const t = routed.tunnels[i];
    reserved.add(tileKey(t.entry.gx, t.entry.gz));
    reserved.add(tileKey(t.exit.gx, t.exit.gz));
  }
  reserveBeltTunnelSpans(reserved, routed.tunnels);

  return {
    kind: 'drag_belt_line',
    label,
    path: fullPath,
    tunnels: routed.tunnels,
    finalDirOverride: finalDir,
    thought,
  };
}

export function buildTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources?: Set<string>,
  softAvoidRunways?: ReadonlySet<string>,
  poleBudget?: TutorialPoleBudget,
  allowReleaseInlineApproach: boolean = true,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[],
  longitudinalAvoidDir?: CapytorioDirection
): { actions: ScienceTutorialAction[]; ok: boolean } {
  const tapCands = findTapCandidatesOnExistingProducer(
    engine,
    itemId,
    destPort,
    reserved,
    true,
    16,
    tappedSources
  );
  for (let tIdx = 0; tIdx < tapCands.length; tIdx++) {
    const tap = tapCands[tIdx];
    const tryReserved = new Set(reserved);
    const tryPower = [...powerNodes];
    const tryBudget = poleBudget ? { ...poleBudget } : undefined;
    tryReserved.add(tileKey(tap.inserterGx, tap.inserterGz));
    tryReserved.add(tileKey(tap.beltStartGx, tap.beltStartGz));

    const insPow = ensureTilePowered(
      engine,
      tryPower,
      tap.inserterGx,
      tap.inserterGz,
      tryReserved,
      `${itemDisplayName} Tap Pole`,
      tryBudget
    );

    const drag = buildBeltDragAction(
      engine,
      { gx: tap.beltStartGx, gz: tap.beltStartGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Belt`,
      `Belting ${itemDisplayName} straight into the Science wing with automatic underground tunnels around obstacles.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      longitudinalAvoidDir,
      behindModuleStrips
    );
    if (!drag) continue;

    // Commit winning tap & belt into caller's reserved/powerNodes/tappedSources/poleBudget
    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPower.length; p++) powerNodes.push(tryPower[p]);
    if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
    tappedSources?.add(tileKey(tap.sourceMachine.gx, tap.sourceMachine.gz));

    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Tap ${itemDisplayName} Inserter`,
          machineType: 'inserter',
          toolId: tap.inserterToolId,
          gx: tap.inserterGx,
          gz: tap.inserterGz,
          dir: tap.inserterDir,
          thought: `Pulling ${itemDisplayName} directly from the existing Starter Factory avoids rebuilding smelters or mall assemblers.`,
        },
        ...insPow,
        drag,
      ],
    };
  }

  return { actions: [], ok: false };
}

/**
 * High-throughput Main-Bus Plate Tap for mass-production Science lines (`iron_plate` / `copper_plate` / `coal`):
 * Searches for a straight pure `itemId` belt tile on the live factory (preferring smelter/miner trunk
 * belts away from Starter Mall chests/assemblers) where a 2x1 `splitter` can be dropped directly
 * onto the existing belt to peel off an even 50/50 branch without any inserter throughput cap.
 * Falls back cleanly to a non-chest producer tap if no open adjacent splitter tile is available.
 */
export function buildPlateSplitterTapAndBeltActions(
  engine: CapytorioFactoryEngine,
  itemId: CapytorioItemId,
  itemDisplayName: string,
  destPort: ResolvedStampPort,
  reserved: Set<string>,
  powerNodes: PlannedPowerNode[],
  tappedSources?: Set<string>,
  softAvoidRunways?: ReadonlySet<string>,
  poleBudget?: TutorialPoleBudget,
  preferredBeltTiles?: readonly GridCoord[],
  allowReleaseInlineApproach: boolean = true,
  longitudinalAvoidDir?: CapytorioDirection,
  behindModuleStrips?: readonly BehindModuleExclusionStrip[]
): { actions: ScienceTutorialAction[]; ok: boolean } {
  interface SplitterTapCand {
    splitterGx: number;
    splitterGz: number;
    dir: CapytorioDirection;
    sourceBeltKey: string;
    adjGx: number;
    adjGz: number;
    branchExitGx: number;
    branchExitGz: number;
    score: number;
  }

  let preferredKeys: Set<string> | null = null;
  if (preferredBeltTiles && preferredBeltTiles.length > 0) {
    preferredKeys = new Set<string>();
    for (let i = 0; i < preferredBeltTiles.length; i++) {
      preferredKeys.add(tileKey(preferredBeltTiles[i].gx, preferredBeltTiles[i].gz));
    }
  }

  const staticTopo = inferStaticBeltItemTopology(engine);
  const cands: SplitterTapCand[] = [];
  for (const m of engine.machines.values()) {
    if (m.type !== 'belt') continue;
    const beltKey = tileKey(m.gx, m.gz);
    const isPreferred = preferredKeys !== null && preferredKeys.has(beltKey);
    if (m.beltItems.length === 0) {
      if (!isPreferred) {
        const inf = staticTopo.beltItemsByTile.get(beltKey);
        if (!inf || inf.size !== 1 || !inf.has(itemId)) continue;
      }
    } else {
      let allMatch = true;
      for (let bi = 0; bi < m.beltItems.length; bi++) {
        if (m.beltItems[bi].item !== itemId) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }

    const dir = m.dir;
    const dx = CAPYTORIO_DIR_DX[dir];
    const dz = CAPYTORIO_DIR_DZ[dir];
    const prev = engine.getMachineAt(m.gx - dx, m.gz - dz);
    const next = engine.getMachineAt(m.gx + dx, m.gz + dz);
    if (!prev || prev.type !== 'belt' || prev.dir !== dir) continue;
    if (!next || next.type !== 'belt' || next.dir !== dir) continue;
    if (reserved.has(beltKey)) continue;

    // Avoid belts sitting immediately beside an inserter (e.g. inside the Starter Mall)
    let nearInserter = false;
    for (let nd = 0; nd < 4; nd++) {
      const nb = engine.getMachineAt(m.gx + CAPYTORIO_DIR_DX[nd], m.gz + CAPYTORIO_DIR_DZ[nd]);
      if (nb && nb.type === 'inserter') {
        nearInserter = true;
        break;
      }
    }
    if (nearInserter) continue;

    const prevKey = tileKey(m.gx - dx, m.gz - dz);
    const nextKey = tileKey(m.gx + dx, m.gz + dz);
    if (tappedSources?.has(beltKey) || tappedSources?.has(prevKey) || tappedSources?.has(nextKey)) continue;

    const isVert = dir === 0 || dir === 2;
    const offsets: Array<{ sGx: number; sGz: number; adjGx: number; adjGz: number }> = isVert
      ? [
          { sGx: m.gx, sGz: m.gz, adjGx: m.gx + 1, adjGz: m.gz },
          { sGx: m.gx - 1, sGz: m.gz, adjGx: m.gx - 1, adjGz: m.gz },
        ]
      : [
          { sGx: m.gx, sGz: m.gz, adjGx: m.gx, adjGz: m.gz + 1 },
          { sGx: m.gx, sGz: m.gz - 1, adjGx: m.gx, adjGz: m.gz - 1 },
        ];
    // Evaluate the spill side facing `destPort` first so splitters branch toward the module, not away!
    offsets.sort(
      (a, b) =>
        manhattan({ gx: a.adjGx, gz: a.adjGz }, destPort) -
        manhattan({ gx: b.adjGx, gz: b.adjGz }, destPort)
    );

    for (let oi = 0; oi < offsets.length; oi++) {
      const o = offsets[oi];
      if (isSolidOreTile(m.gx, m.gz) || isSolidOreTile(o.adjGx, o.adjGz)) continue;
      if (!isTileAvailable(engine, reserved, o.adjGx, o.adjGz)) continue;
      const exitGx = o.adjGx + dx;
      const exitGz = o.adjGz + dz;
      if (isSolidOreTile(exitGx, exitGz)) continue;
      if (!isTileAvailable(engine, reserved, exitGx, exitGz)) continue;
      const rearAdj = engine.getMachineAt(o.adjGx - dx, o.adjGz - dz);
      if (rearAdj && (rearAdj.type === 'belt' || rearAdj.type === 'splitter' || rearAdj.type === 'tunnel')) {
        continue;
      }
      // Guard against foreign belts/splitters/tunnels/inserters pointing directly into branchExit
      // (which would side-load foreign items onto the newly tapped branch and contaminate downstream machines).
      let sideFedIntoExit = false;
      for (let nd = 0; nd < 4; nd++) {
        const nx = exitGx - CAPYTORIO_DIR_DX[nd];
        const nz = exitGz - CAPYTORIO_DIR_DZ[nd];
        if (nx === o.adjGx && nz === o.adjGz) continue;
        const nm = engine.getMachineAt(nx, nz);
        if (!nm) continue;
        if (
          ((nm.type === 'belt' || nm.type === 'splitter' || nm.type === 'tunnel' || nm.type === 'inserter') &&
            nm.dir === nd)
        ) {
          sideFedIntoExit = true;
          break;
        }
      }
      if (sideFedIntoExit) continue;
      // Strongly prefer live stocked belts over empty starved tails (+28), while capping transient
      // item-count differences (+0..4) so exact 1-tile-upstream straight alignment (+18) and
      // spilling toward `destPort` (+8) always win along the active trunk!
      const isAlignedStraight =
        (isVert && exitGz === destPort.gz) || (!isVert && exitGx === destPort.gx);
      const spillTowardDest =
        manhattan({ gx: o.adjGx, gz: o.adjGz }, destPort) <
        manhattan({ gx: m.gx, gz: m.gz }, destPort);
      const alignmentBonus = (isAlignedStraight ? 18 : 0) + (spillTowardDest ? 8 : 0);
      const liveStockedBonus = m.beltItems.length > 0 ? 28 : 0;
      const saturationBonus = liveStockedBonus + Math.min(4, m.beltItems.length);
      const dist =
        manhattan({ gx: exitGx, gz: exitGz }, destPort) -
        (isPreferred ? 12 : 0) -
        alignmentBonus -
        saturationBonus;
      cands.push({
        splitterGx: o.sGx,
        splitterGz: o.sGz,
        dir,
        sourceBeltKey: beltKey,
        adjGx: o.adjGx,
        adjGz: o.adjGz,
        branchExitGx: exitGx,
        branchExitGz: exitGz,
        score: dist,
      });
    }
  }

  cands.sort((a, b) => a.score - b.score);
  const limit = Math.min(12, cands.length);
  for (let i = 0; i < limit; i++) {
    const c = cands[i];
    const cdx = CAPYTORIO_DIR_DX[c.dir];
    const cdz = CAPYTORIO_DIR_DZ[c.dir];
    const srcParts = c.sourceBeltKey.split(',');
    const srcGx = Number(srcParts[0]);
    const srcGz = Number(srcParts[1]);
    const tryReserved = new Set(reserved);
    tryReserved.add(c.sourceBeltKey);
    tryReserved.add(tileKey(srcGx - cdx, srcGz - cdz));
    tryReserved.add(tileKey(srcGx + cdx, srcGz + cdz));
    tryReserved.add(tileKey(c.adjGx, c.adjGz));
    tryReserved.add(tileKey(c.branchExitGx, c.branchExitGz));

    const drag = buildBeltDragAction(
      engine,
      { gx: c.branchExitGx, gz: c.branchExitGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Bus to Science`,
      `Splitting ${itemDisplayName} evenly 50/50 off the supply belt delivers clean throughput to our dedicated Science line.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      longitudinalAvoidDir,
      behindModuleStrips
    );
    if (!drag) continue;

    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    tappedSources?.add(c.sourceBeltKey);
    tappedSources?.add(tileKey(c.adjGx, c.adjGz));

    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Split ${itemDisplayName} Bus for Science`,
          machineType: 'splitter',
          toolId: 'splitter',
          gx: c.splitterGx,
          gz: c.splitterGz,
          dir: c.dir,
          thought: `Placing an even 50/50 Splitter straight onto the ${itemDisplayName} trunk peels off a clean feed without starving upstream consumers.`,
        },
        drag,
      ],
    };
  }

  // Fallback to non-chest producer tap if no open straight belt splitter site exists
  const tapCands = findTapCandidatesOnExistingProducer(
    engine,
    itemId,
    destPort,
    reserved,
    false,
    16,
    tappedSources
  );
  for (let tIdx = 0; tIdx < tapCands.length; tIdx++) {
    const tap = tapCands[tIdx];
    const tryReserved = new Set(reserved);
    const tryPower = [...powerNodes];
    const tryBudget = poleBudget ? { ...poleBudget } : undefined;
    tryReserved.add(tileKey(tap.inserterGx, tap.inserterGz));
    tryReserved.add(tileKey(tap.beltStartGx, tap.beltStartGz));
    const insPow = ensureTilePowered(
      engine,
      tryPower,
      tap.inserterGx,
      tap.inserterGz,
      tryReserved,
      `${itemDisplayName} Tap Pole`,
      tryBudget
    );
    const drag = buildBeltDragAction(
      engine,
      { gx: tap.beltStartGx, gz: tap.beltStartGz },
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      tryReserved,
      `Route ${itemDisplayName} Belt`,
      `Belting ${itemDisplayName} into our dedicated Science production line.`,
      true,
      softAvoidRunways,
      allowReleaseInlineApproach,
      longitudinalAvoidDir,
      behindModuleStrips
    );
    if (!drag) continue;
    reserved.clear();
    for (const k of tryReserved) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPower.length; p++) powerNodes.push(tryPower[p]);
    if (poleBudget && tryBudget) Object.assign(poleBudget, tryBudget);
    tappedSources?.add(tileKey(tap.sourceMachine.gx, tap.sourceMachine.gz));
    return {
      ok: true,
      actions: [
        {
          kind: 'place_machine',
          label: `Tap ${itemDisplayName} Inserter`,
          machineType: 'inserter',
          toolId: tap.inserterToolId,
          gx: tap.inserterGx,
          gz: tap.inserterGz,
          dir: tap.inserterDir,
          thought: `Pulling ${itemDisplayName} from the smelting line into our dedicated Science production line.`,
        },
        ...insPow,
        drag,
      ],
    };
  }

  return { actions: [], ok: false };
}

export function stampBeltMachinesFirstThenBuildings(
  inst: InstantiatedTutorialStamp
): PlannedMachineBuild[] {
  const buildings: PlannedMachineBuild[] = [];
  const poles: PlannedMachineBuild[] = [];
  const inserters: PlannedMachineBuild[] = [];
  const belts: PlannedMachineBuild[] = [];
  for (let i = 0; i < inst.machines.length; i++) {
    const m = inst.machines[i];
    if (m.machineType === 'belt') belts.push(m);
    else if (isCapytorioElectricPoleVariant(m.toolId)) poles.push(m);
    else if (m.machineType === 'inserter') inserters.push(m);
    else buildings.push(m);
  }
  return [...buildings, ...belts, ...inserters, ...poles];
}

function orderWingSliceMachines(machines: readonly PlannedMachineBuild[]): PlannedMachineBuild[] {
  const buildings: PlannedMachineBuild[] = [];
  const poles: PlannedMachineBuild[] = [];
  const inserters: PlannedMachineBuild[] = [];
  const belts: PlannedMachineBuild[] = [];
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.machineType === 'belt') belts.push(m);
    else if (isCapytorioElectricPoleVariant(m.toolId)) poles.push(m);
    else if (m.machineType === 'inserter') inserters.push(m);
    else buildings.push(m);
  }
  return [...buildings, ...belts, ...inserters, ...poles];
}

/**
 * Emits a 4-assembler power-tiled science wing using real Copy (Ctrl+C) & Paste (Ctrl+V) commands:
 * builds the West head (`lx = 0..2`) + first 4-assembler module (`lx = 3..8`, including Small electric poles),
 * then stamps subsequent 6-tile blocks (`4 -> 8 -> 12`) in rapid succession plus any final pair.
 */
function emitScienceWingWithCopyPaste(
  inst: InstantiatedTutorialStamp,
  spec: TutorialStampSpec,
  wingLabel: string,
  fullBlockCount: number
): ScienceTutorialAction[] {
  if (fullBlockCount < 2 || inst.machines.length !== spec.entries.length) {
    return stampBeltMachinesFirstThenBuildings(inst);
  }
  const initialMachines: PlannedMachineBuild[] = [];
  const stampBuckets: PlannedMachineBuild[][] = [];
  for (let b = 1; b < fullBlockCount; b++) stampBuckets.push([]);
  const trailingMachines: PlannedMachineBuild[] = [];

  const copyEndLx = 3 + fullBlockCount * 6;
  for (let i = 0; i < spec.entries.length; i++) {
    const lx = spec.entries[i].lx;
    const m = inst.machines[i];
    if (lx <= 8) {
      initialMachines.push(m);
    } else if (lx < copyEndLx) {
      const bucketIdx = Math.floor((lx - 3) / 6) - 1;
      if (bucketIdx >= 0 && bucketIdx < stampBuckets.length) {
        stampBuckets[bucketIdx].push(m);
      } else {
        trailingMachines.push(m);
      }
    } else {
      trailingMachines.push(m);
    }
  }

  const cornerA = transformHubPoint(inst.transform, 3, 0);
  const cornerB = transformHubPoint(inst.transform, 8, spec.height - 1);
  const sourceRect = {
    minGx: Math.min(cornerA.gx, cornerB.gx),
    maxGx: Math.max(cornerA.gx, cornerB.gx),
    minGz: Math.min(cornerA.gz, cornerB.gz),
    maxGz: Math.max(cornerA.gz, cornerB.gz),
  };
  const baseOrigin = transformHubPoint(inst.transform, 3, 0);
  const stamps: PlannedCopyPasteStampTarget[] = [];
  for (let b = 1; b < fullBlockCount; b++) {
    const shifted = transformHubPoint(inst.transform, 3 + b * 6, 0);
    const prevCount = b * 4;
    const nextCount = (b + 1) * 4;
    stamps.push({
      label: `Paste (Ctrl+V): Stamping ${wingLabel} assemblers ${prevCount} -> ${nextCount}`,
      thought:
        b === 1
          ? `One Paste (Ctrl+V) click doubles our ${wingLabel} wing from 4 to 8 assemblers—belts, inserters, recipes, and power poles all stamped together!`
          : `Another quick Paste (Ctrl+V) scales ${wingLabel} from ${prevCount} to ${nextCount} assemblers in seconds!`,
      offsetGx: shifted.gx - baseOrigin.gx,
      offsetGz: shifted.gz - baseOrigin.gz,
      totalBuildingCount: nextCount,
      machines: stampBuckets[b - 1],
    });
  }
  const targetSeries = stamps.map((s) => s.totalBuildingCount).join(' -> ');
  const copyPasteAction: PlannedCopyPasteModule = {
    kind: 'copy_paste_module',
    label: `Copy (Ctrl+C) & Paste (Ctrl+V): Extending ${wingLabel} wing (4 -> ${targetSeries})`,
    thought: `Pro Tip: Build one power-tiled 4-assembler ${wingLabel} module first, press Ctrl+C (Copy) to select it, then press Ctrl+V (Paste) to rapidly expand 4 -> ${targetSeries}!`,
    sourceRect,
    stamps,
  };

  return [
    ...orderWingSliceMachines(initialMachines),
    copyPasteAction,
    ...orderWingSliceMachines(trailingMachines),
  ];
}


/**
 * Plans Stage 1 of the Science & Labs Tutorial:
 * - Adopts existing Starter Factory Iron & Copper smelting buses (keeping Starter Mall 100% separate!)
 * - Places the 4-Lab Combined Red+Green Single-Belt Research Array (built-in T-junction merger)
 * - Places a dedicated extendable Science Gear line + extendable 10-assembler Red Science line -> Red half-belt
 * - Places a dedicated extendable 3:2 Circuit line + Logistics Feeder + extendable 12-assembler Green Science line -> Green half-belt
 * - Combines Red (Lane 0) + Green (Lane 1) into 1 belt feeding all Labs without forcing active research
 * - Adds the Military Tech Unlock Gate before Stage 2 (`planMilitaryScienceWingForEngine`)
 */
export function planRedGreenScienceForEngine(
  engine: CapytorioFactoryEngine
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const zoneMap: FactoryZoneMap = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, zoneMap);
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const phases: ScienceTutorialPhase[] = [];

  // Phase 1: Adopt Starter Factory Plate Buses (keep Starter Mall strictly for base-expansion buildings!)
  phases.push({
    id: 'science_adopt_starter',
    title: 'Survey Starter Plate Buses (Keep Mall Separate)',
    summary:
      'Tap straight into your Starter Iron and Copper plate smelting buses while leaving the Starter Mall untouched for base-expansion buildings.',
    actions: [
      {
        kind: 'adopt_existing',
        label: 'Adopted Starter Iron & Copper plate buses for dedicated Science lines',
        targetTile: { gx: readiness.factoryCenter.gx, gz: readiness.factoryCenter.gz },
        thought:
          'Keeping our Starter Mall dedicated to base-expansion buildings and splitting raw Iron & Copper plates into separate extendable Science lines lets both scale independently!',
      },
    ],
  });

  // Search anchor biased near the factory center + landing pad
  const searchCenter: GridCoord = {
    gx: Math.round((readiness.factoryCenter.gx + CAPYTORIO_LANDING_PAD_GX) * 0.5),
    gz: Math.round((readiness.factoryCenter.gz + CAPYTORIO_LANDING_PAD_GZ) * 0.5),
  };

  // Phase 2: Adopt existing >= 4 live Labs if already built, otherwise place the 4-Lab Combined Red+Green Research Array
  const existingLabs: GridCoord[] = [];
  for (const m of engine.machines.values()) {
    if (m.type === 'lab') existingLabs.push({ gx: m.gx, gz: m.gz });
  }
  const existingLabPorts =
    existingLabs.length >= SCIENCE_LAB_TARGET_COUNT
      ? detectLabArrayPortsFromEngine(engine, existingLabs)
      : null;

  let labInst: InstantiatedTutorialStamp | null = null;
  let labRedPort: ResolvedStampPort;
  let labGreenPort: ResolvedStampPort;
  let labMilitaryPort: ResolvedStampPort | null;
  let labBluePort: ResolvedStampPort | null;
  let labCoords: GridCoord[];

  if (existingLabPorts && existingLabPorts.redPort && existingLabPorts.greenPort) {
    labCoords = existingLabs;
    labRedPort = existingLabPorts.redPort;
    labGreenPort = existingLabPorts.greenPort;
    labMilitaryPort = existingLabPorts.militaryPort;
    labBluePort = existingLabPorts.bluePort;
  } else {
    const labAnchorsInput: StampAnchorTarget[] = [
      { target: readiness.factoryCenter, weight: 1.4 },
      { target: { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ }, weight: 0.6 },
    ];
    const labSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_LAB_ARRAY_STAMP,
      searchCenter,
      64,
      reserved,
      zoneMap,
      {
        stride: 2,
        anchors: labAnchorsInput,
        maxResults: 24,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );
    const labCands = labSearch.candidates;
    if (labCands.length === 0) {
      return {
        ok: false,
        plan: null,
        blockedReason:
          'Could not find open dry ground near the Starter Factory for the 4-Lab research array.',
      };
    }
    const chosenLabCand =
      labCands.find((c) => areStampBeltPortApronsOpen(engine, c.instance, reserved)) ?? labCands[0];
    labInst = chosenLabCand.instance;
    registerStampZone(zoneMap, labInst, 'science_labs', reserved, {
      id: 'science_labs_planned',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(reserved, labInst);
    labRedPort = getPort(labInst, 'red_in');
    labGreenPort = getPort(labInst, 'green_in');
    labMilitaryPort = getPort(labInst, 'military_in');
    labBluePort = getPort(labInst, 'blue_in');
    const labPowerPort = getPort(labInst, 'power_in');
    const labPowerBridge = planPowerLink(
      engine,
      powerNodes,
      { gx: labPowerPort.gx, gz: labPowerPort.gz },
      reserved,
      'Lab Array Grid Pole',
      poleBudget
    );
    appendStampPowerNodes(powerNodes, labInst);
    labCoords = labInst.machines
      .filter((m) => m.machineType === 'lab')
      .map((m) => ({ gx: m.gx, gz: m.gz }));
    phases.push({
      id: 'science_lab_array',
      title: 'Build 4-Lab Combined-Belt Research Array',
      summary:
        'Place 4 powered Labs with a built-in Red + Green half-belt T-merger combining both packs onto 1 shared Lab belt, plus south belts ready for Military & Blue Science.',
      actions: [...stampBeltMachinesFirstThenBuildings(labInst), ...labPowerBridge],
    });
  }

  const labGreenCorridor = reservePortCorridor(reserved, labGreenPort, 5);
  if (labMilitaryPort) reservePortCorridor(reserved, labMilitaryPort, 5);
  if (labBluePort) reservePortCorridor(reserved, labBluePort, 5);

  const routePortToPort = (
    outPort: ResolvedStampPort,
    inPort: ResolvedStampPort,
    tryRes: Set<string>,
    label: string,
    thought: string
  ): { ok: boolean; action: PlannedBeltDrag | null } => {
    const startTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    if (startTile.gx === inPort.gx && startTile.gz === inPort.gz) {
      return { ok: true, action: null };
    }
    const drag = buildBeltDragAction(
      engine,
      startTile,
      { gx: inPort.gx, gz: inPort.gz },
      inPort.dir,
      tryRes,
      label,
      thought,
      true,
      zoneMap.runwayLogisticsAvoid
    );
    return { ok: Boolean(drag), action: drag };
  };

  // Phase 3: Dedicated Extendable Red Science Production Line (Dedicated Gear Line + 10x Red Science AM1s -> Red Half-Belt)
  const redSearch = searchSpacedStampPlacements(
    engine,
    RED_SCIENCE_WING_STAMP,
    { gx: labRedPort.gx, gz: labRedPort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 3,
      anchors: [
        { portId: 'red_out', target: labRedPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 6,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (redSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the extendable 10-assembler Red Science production line.',
    };
  }

  let redWingActions: ScienceTutorialAction[] | null = null;
  let redWingInstChosen: InstantiatedTutorialStamp | null = null;
  let redGearInstChosen: InstantiatedTutorialStamp | null = null;
  let redFailDetail = '';

  for (let ci = 0; ci < redSearch.candidates.length; ci++) {
    const redInst = redSearch.candidates[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, redInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    const tryTapped = new Set(tappedSources);
    const tryZones: FactoryZoneMap = {
      zones: [...zoneMap.zones],
      hardReservedRunways: new Set(zoneMap.hardReservedRunways),
      runwayLogisticsAvoid: new Set(zoneMap.runwayLogisticsAvoid),
      behindModuleStrips: [...zoneMap.behindModuleStrips],
      spineCorridorExcludeRects: [...zoneMap.spineCorridorExcludeRects],
    };
    registerStampZone(tryZones, redInst, 'science_wing', tryRes, {
      id: 'science_red_wing_try',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(tryRes, redInst);

    const redCopperPort = getPort(redInst, 'copper_in');
    const redGearPort = getPort(redInst, 'gear_in');
    const redOutPort = getPort(redInst, 'red_out');
    const redPowerPort = getPort(redInst, 'power_in');
    const redGearCorridor = reservePortCorridor(tryRes, redGearPort, 3);
    const redCopperCorridor = reservePortCorridor(tryRes, redCopperPort, 3);

    const redPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: redPowerPort.gx, gz: redPowerPort.gz },
      tryRes,
      'Red Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, redInst);

    // Route Red -> Labs and Copper -> Red FIRST (fast!) before searching for dedicated Gear line
    const redToLabs = routePortToPort(
      redOutPort,
      labRedPort,
      tryRes,
      'Belt Red Science Half-Belt to Lab Merger',
      'Routing Red Science into the north side of the Lab T-junction merger so Red fills Lane 0 of our combined 1-belt Lab feed.'
    );
    if (!redToLabs.ok) {
      redFailDetail = 'toLabs=false';
      continue;
    }

    releasePortCorridor(tryRes, redCopperCorridor);
    const redCopperTap = buildPlateSplitterTapAndBeltActions(
      engine,
      'copper_plate',
      'Copper Plate',
      redCopperPort,
      tryRes,
      tryPow,
      tryTapped,
      tryZones.runwayLogisticsAvoid,
      tryBudget
    );
    if (!redCopperTap.ok) {
      redFailDetail = 'copper=false';
      continue;
    }

    releasePortCorridor(tryRes, redGearCorridor);
    // Place dedicated extendable Science Iron Gear line beside Red Science Wing
    const gearSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_GEAR_LINE_STAMP,
      { gx: redGearPort.gx, gz: redGearPort.gz },
      54,
      tryRes,
      tryZones,
      {
        stride: 3,
        anchors: [
          { portId: 'gear_out', target: redGearPort, weight: 2.0 },
          { target: readiness.factoryCenter, weight: 0.9 },
        ],
        maxResults: 4,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );

    let gearBuiltActions: ScienceTutorialAction[] | null = null;
    let gearInstPick: InstantiatedTutorialStamp | null = null;
    for (let gi = 0; gi < gearSearch.candidates.length; gi++) {
      const gInst = gearSearch.candidates[gi].instance;
      if (!areStampBeltPortApronsOpen(engine, gInst, tryRes)) continue;
      const gRes = new Set(tryRes);
      const gPow = [...tryPow];
      const gBudget = { ...tryBudget };
      const gTapped = new Set(tryTapped);
      reserveInstantiatedStamp(gRes, gInst, true);
      reserveStampPortAprons(gRes, gInst);
      const gIronPort = getPort(gInst, 'iron_in');
      const gOutPort = getPort(gInst, 'gear_out');
      const gPowerPort = getPort(gInst, 'power_in');
      const gOutCorr = reservePortCorridor(gRes, gOutPort, 3);
      const gPowBridge = planPowerLink(
        engine,
        gPow,
        { gx: gPowerPort.gx, gz: gPowerPort.gz },
        gRes,
        'Science Gear Pole',
        gBudget
      );
      appendStampPowerNodes(gPow, gInst);

      const gIronTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate',
        gIronPort,
        gRes,
        gPow,
        gTapped,
        tryZones.runwayLogisticsAvoid,
        gBudget
      );
      if (!gIronTap.ok) continue;

      releasePortCorridor(gRes, gOutCorr);
      const gToRed = routePortToPort(
        gOutPort,
        redGearPort,
        gRes,
        'Belt Science Gears to Red Science Line',
        'Delivering dedicated Science Iron Gears into Lane 1 of the Red Science mixed belt.'
      );
      if (gToRed.ok) {
        tryRes.clear();
        for (const k of gRes) tryRes.add(k);
        tryPow.length = 0;
        for (let p = 0; p < gPow.length; p++) tryPow.push(gPow[p]);
        Object.assign(tryBudget, gBudget);
        tryTapped.clear();
        for (const k of gTapped) tryTapped.add(k);
        gearInstPick = gInst;
        gearBuiltActions = [
          ...stampBeltMachinesFirstThenBuildings(gInst),
          ...gPowBridge,
          ...gIronTap.actions,
          ...(gToRed.action ? [gToRed.action] : []),
        ];
        break;
      }
    }
    if (!gearBuiltActions || !gearInstPick) {
      redFailDetail = 'dedicatedGearLine=false';
      continue;
    }

    reserved.clear();
    for (const k of tryRes) reserved.add(k);
    powerNodes.length = 0;
    for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
    Object.assign(poleBudget, tryBudget);
    tappedSources.clear();
    for (const k of tryTapped) tappedSources.add(k);
    redWingInstChosen = redInst;
    redGearInstChosen = gearInstPick;
    redWingActions = [
      ...gearBuiltActions,
      ...emitScienceWingWithCopyPaste(redInst, RED_SCIENCE_WING_STAMP, 'Red Science', 2),
      ...redPowerBridge,
      ...redCopperTap.actions,
      ...(redToLabs.action ? [redToLabs.action] : []),
    ];
    break;
  }

  if (!redWingActions || !redWingInstChosen || !redGearInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not route dedicated Iron Gears, Copper Plates, and Red Science line to the Labs (${redFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, redGearInstChosen, 'science_wing', undefined, {
    id: 'science_red_gear_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, redWingInstChosen, 'science_wing', undefined, {
    id: 'science_red_wing_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_red_wing',
    title: 'Automate Red Science',
    summary:
      'Build Iron Gears and Red Science assemblers fed from your Iron and Copper belts, then belt the packs to your Labs.',
    actions: redWingActions,
  });

  // Release Green Lab belt's dedicated 5-tile intake corridor now that Red Science is placed
  releasePortCorridor(reserved, labGreenCorridor);

  // Phase 4: Dedicated Extendable Green Science Line (3:2 Circuits + Logistics Feeder + 12x Green Science AM1s -> Green Half-Belt)
  const greenSearch = searchSpacedStampPlacements(
    engine,
    GREEN_SCIENCE_WING_STAMP,
    { gx: labGreenPort.gx, gz: labGreenPort.gz },
    68,
    reserved,
    zoneMap,
    {
      stride: 3,
      anchors: [
        { portId: 'green_out', target: labGreenPort, weight: 1.8 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 6,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  if (greenSearch.candidates.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason:
        'Could not find open dry ground for the extendable 12-assembler Green Science production line.',
    };
  }

  let greenWingActions: ScienceTutorialAction[] | null = null;
  let greenWingInstChosen: InstantiatedTutorialStamp | null = null;
  let greenFeederInstChosen: InstantiatedTutorialStamp | null = null;
  let greenCircuitInstChosen: InstantiatedTutorialStamp | null = null;
  let greenFailDetail = '';

  for (let ci = 0; ci < greenSearch.candidates.length; ci++) {
    const greenInst = greenSearch.candidates[ci].instance;
    if (!areStampBeltPortApronsOpen(engine, greenInst, reserved)) continue;
    const tryRes = new Set(reserved);
    const tryPow = [...powerNodes];
    const tryBudget = { ...poleBudget };
    const tryTapped = new Set(tappedSources);
    const tryZones: FactoryZoneMap = {
      zones: [...zoneMap.zones],
      hardReservedRunways: new Set(zoneMap.hardReservedRunways),
      runwayLogisticsAvoid: new Set(zoneMap.runwayLogisticsAvoid),
      behindModuleStrips: [...zoneMap.behindModuleStrips],
      spineCorridorExcludeRects: [...zoneMap.spineCorridorExcludeRects],
    };
    registerStampZone(tryZones, greenInst, 'science_wing', tryRes, {
      id: 'science_green_wing_try',
      preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      reserveRunwayInHardSet: true,
    });
    reserveStampPortAprons(tryRes, greenInst);

    const greenBeltPort = getPort(greenInst, 'belt_in');
    const greenInsPort = getPort(greenInst, 'inserter_in');
    const greenOutPort = getPort(greenInst, 'green_out');
    const greenPowerPort = getPort(greenInst, 'power_in');
    const greenBeltCorr = reservePortCorridor(tryRes, greenBeltPort, 3);
    const greenInsCorr = reservePortCorridor(tryRes, greenInsPort, 3);

    const greenPowerBridge = planPowerLink(
      engine,
      tryPow,
      { gx: greenPowerPort.gx, gz: greenPowerPort.gz },
      tryRes,
      'Green Science Pole',
      tryBudget
    );
    appendStampPowerNodes(tryPow, greenInst);

    const greenToLabs = routePortToPort(
      greenOutPort,
      labGreenPort,
      tryRes,
      'Belt Green Science Half-Belt to Lab Merger',
      'Merging Green Science onto Lane 1 opposite Red Science so 1 combined belt feeds both packs into all Labs!'
    );
    if (!greenToLabs.ok) {
      greenFailDetail = 'toLabs=false';
      continue;
    }

    releasePortCorridor(tryRes, greenBeltCorr);
    releasePortCorridor(tryRes, greenInsCorr);

    const feederSearch = searchSpacedStampPlacements(
      engine,
      SCIENCE_LOGISTICS_FEEDER_STAMP,
      { gx: greenBeltPort.gx, gz: greenBeltPort.gz },
      56,
      tryRes,
      tryZones,
      {
        stride: 3,
        anchors: [
          { portId: 'belt_out', target: greenBeltPort, weight: 1.6 },
          { portId: 'inserter_out', target: greenInsPort, weight: 1.6 },
          { target: readiness.factoryCenter, weight: 0.7 },
        ],
        maxResults: 4,
        preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
      }
    );

    let feederActions: ScienceTutorialAction[] | null = null;
    let feederInstPick: InstantiatedTutorialStamp | null = null;
    let greenGearActions: ScienceTutorialAction[] | null = null;
    let greenGearInstPick: InstantiatedTutorialStamp | null = null;
    let circuitActions: ScienceTutorialAction[] | null = null;
    let circuitInstPick: InstantiatedTutorialStamp | null = null;

    for (let fi = 0; fi < feederSearch.candidates.length; fi++) {
      const fInst = feederSearch.candidates[fi].instance;
      if (!areStampBeltPortApronsOpen(engine, fInst, tryRes)) continue;
      const fRes = new Set(tryRes);
      const fPow = [...tryPow];
      const fBudget = { ...tryBudget };
      const fTapped = new Set(tryTapped);
      const fZones: FactoryZoneMap = {
        zones: [...tryZones.zones],
        hardReservedRunways: new Set(tryZones.hardReservedRunways),
        runwayLogisticsAvoid: new Set(tryZones.runwayLogisticsAvoid),
        behindModuleStrips: [...tryZones.behindModuleStrips],
        spineCorridorExcludeRects: [...tryZones.spineCorridorExcludeRects],
      };
      registerStampZone(fZones, fInst, 'science_wing', fRes, {
        id: 'science_green_feeder_try',
        preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
        reserveRunwayInHardSet: true,
      });
      reserveStampPortAprons(fRes, fInst);

      const fBeltOut = getPort(fInst, 'belt_out');
      const fInsOut = getPort(fInst, 'inserter_out');
      const fIronIn = getPort(fInst, 'iron_in');
      const fGearIn = getPort(fInst, 'gear_in');
      const fCircIn = getPort(fInst, 'circuit_in');
      const fPowerPort = getPort(fInst, 'power_in');
      const fCircCorr = reservePortCorridor(fRes, fCircIn, 3);
      const fGearCorr = reservePortCorridor(fRes, fGearIn, 3);
      const fIronCorr = reservePortCorridor(fRes, fIronIn, 3);

      const fPowBridge = planPowerLink(
        engine,
        fPow,
        { gx: fPowerPort.gx, gz: fPowerPort.gz },
        fRes,
        'Science Feeder Pole',
        fBudget
      );
      appendStampPowerNodes(fPow, fInst);

      const beltRoute = routePortToPort(
        fBeltOut,
        greenBeltPort,
        fRes,
        'Belt Science Transport Belts to Green Line',
        'Delivering dedicated Transport Belts into Lane 0 of the Green Science mixed input belt.'
      );
      if (!beltRoute.ok) continue;

      const insRoute = routePortToPort(
        fInsOut,
        greenInsPort,
        fRes,
        'Belt Science Inserters to Green Line',
        'Delivering dedicated Inserters into Lane 1 of the Green Science mixed input belt.'
      );
      if (!insRoute.ok) continue;

      // Dedicated extendable Iron Gear line with built-in 50/50 Iron pass-through splitter:
      // takes ONE Main Bus Iron tap and feeds both Iron Plates (iron_pass_out -> fIronIn) and Gears (gear_out -> fGearIn)
      let gearSearch = searchSpacedStampPlacements(
        engine,
        SCIENCE_GREEN_GEAR_LINE_STAMP,
        { gx: fGearIn.gx, gz: fGearIn.gz },
        40,
        fRes,
        fZones,
        {
          stride: 4,
          anchors: [
            { portId: 'gear_out', target: fGearIn, weight: 2.0 },
            { portId: 'iron_pass_out', target: fIronIn, weight: 1.5 },
            { target: readiness.factoryCenter, weight: 0.9 },
          ],
          maxResults: 3,
          preferredClearance: INTRA_SCIENCE_WING_BUFFER_TILES,
        }
      );
      if (gearSearch.candidates.length === 0) {
        gearSearch = searchSpacedStampPlacements(
          engine,
          SCIENCE_GREEN_GEAR_LINE_STAMP,
          { gx: fGearIn.gx, gz: fGearIn.gz },
          56,
          fRes,
          fZones,
          {
            stride: 4,
            anchors: [
              { portId: 'gear_out', target: fGearIn, weight: 2.0 },
              { portId: 'iron_pass_out', target: fIronIn, weight: 1.5 },
              { target: readiness.factoryCenter, weight: 0.9 },
            ],
            maxResults: 3,
            preferredClearance: INTRA_SCIENCE_WING_BUFFER_TILES,
          }
        );
      }

      let chosenGearState: {
        res: Set<string>;
        pow: PlannedPowerNode[];
        budget: TutorialPoleBudget;
        tapped: Set<string>;
        zones: FactoryZoneMap;
        inst: InstantiatedTutorialStamp;
        actions: ScienceTutorialAction[];
      } | null = null;

      for (let gi = 0; gi < gearSearch.candidates.length; gi++) {
        const gInst = gearSearch.candidates[gi].instance;
        if (!areStampBeltPortApronsOpen(engine, gInst, fRes)) continue;
        const gRes = new Set(fRes);
        const gPow = [...fPow];
        const gBudget = { ...fBudget };
        const gTapped = new Set(fTapped);
        const gZones: FactoryZoneMap = {
          zones: [...fZones.zones],
          hardReservedRunways: new Set(fZones.hardReservedRunways),
          runwayLogisticsAvoid: new Set(fZones.runwayLogisticsAvoid),
          behindModuleStrips: [...fZones.behindModuleStrips],
          spineCorridorExcludeRects: [...fZones.spineCorridorExcludeRects],
        };
        registerStampZone(gZones, gInst, 'science_wing', gRes, {
          id: 'science_green_gear_try',
          preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
          reserveRunwayInHardSet: true,
        });
        reserveStampPortAprons(gRes, gInst);

        const gIronIn = getPort(gInst, 'iron_in');
        const gIronPassOut = getPort(gInst, 'iron_pass_out');
        const gOut = getPort(gInst, 'gear_out');
        const gPowerPort = getPort(gInst, 'power_in');
        const gIronPassCorr = reservePortCorridor(gRes, gIronPassOut, 3);
        const gOutCorr = reservePortCorridor(gRes, gOut, 3);

        const gPowBridge = planPowerLink(
          engine,
          gPow,
          { gx: gPowerPort.gx, gz: gPowerPort.gz },
          gRes,
          'Green Gear Pole',
          gBudget
        );
        appendStampPowerNodes(gPow, gInst);

        const gIronTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'iron_plate',
          'Iron Plate',
          gIronIn,
          gRes,
          gPow,
          gTapped,
          gZones.runwayLogisticsAvoid,
          gBudget
        );
        if (!gIronTap.ok) continue;

        releasePortCorridor(gRes, gIronPassCorr);
        releasePortCorridor(gRes, fIronCorr);
        const gIronToFeeder = routePortToPort(
          gIronPassOut,
          fIronIn,
          gRes,
          'Belt Science Iron to Belt & Inserter Line',
          'Passing 50% of our dedicated Green Logistics Iron straight into the Belt and Inserter central bus.'
        );
        if (!gIronToFeeder.ok) continue;

        releasePortCorridor(gRes, gOutCorr);
        releasePortCorridor(gRes, fGearCorr);
        const gToFeeder = routePortToPort(
          gOut,
          fGearIn,
          gRes,
          'Belt Science Gears to Belt & Inserter Line',
          'Feeding dedicated Iron Gear Wheels from our extendable Gear line straight into the Belt and Inserter bus.'
        );
        if (!gToFeeder.ok) continue;

        chosenGearState = {
          res: gRes,
          pow: gPow,
          budget: gBudget,
          tapped: gTapped,
          zones: gZones,
          inst: gInst,
          actions: [
            ...stampBeltMachinesFirstThenBuildings(gInst),
            ...gPowBridge,
            ...gIronTap.actions,
            ...(gIronToFeeder.action ? [gIronToFeeder.action] : []),
            ...(gToFeeder.action ? [gToFeeder.action] : []),
          ],
        };
        break;
      }
      if (!chosenGearState) continue;

      const postGearRes = chosenGearState.res;
      const postGearPow = chosenGearState.pow;
      const postGearBudget = chosenGearState.budget;
      const postGearTapped = chosenGearState.tapped;
      const postGearZones = chosenGearState.zones;

      releasePortCorridor(postGearRes, fCircCorr);

      const circSearch = searchSpacedStampPlacements(
        engine,
        SCIENCE_CIRCUIT_LINE_STAMP,
        { gx: fCircIn.gx, gz: fCircIn.gz },
        56,
        postGearRes,
        postGearZones,
        {
          stride: 3,
          anchors: [
            { portId: 'circuit_out', target: fCircIn, weight: 2.0 },
            { target: readiness.factoryCenter, weight: 0.9 },
          ],
          maxResults: 4,
          preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
        }
      );

      for (let ki = 0; ki < circSearch.candidates.length; ki++) {
        const cInst = circSearch.candidates[ki].instance;
        if (!areStampBeltPortApronsOpen(engine, cInst, postGearRes)) continue;
        const cRes = new Set(postGearRes);
        const cPow = [...postGearPow];
        const cBudget = { ...postGearBudget };
        const cTapped = new Set(postGearTapped);
        reserveInstantiatedStamp(cRes, cInst, true);
        reserveStampPortAprons(cRes, cInst);

        const cCopperIn = getPort(cInst, 'copper_in');
        const cIronIn = getPort(cInst, 'iron_in');
        const cOut = getPort(cInst, 'circuit_out');
        const cPowerPort = getPort(cInst, 'power_in');
        const cIronCorr = reservePortCorridor(cRes, cIronIn, 3);
        const cOutCorr = reservePortCorridor(cRes, cOut, 3);

        const cPowBridge = planPowerLink(
          engine,
          cPow,
          { gx: cPowerPort.gx, gz: cPowerPort.gz },
          cRes,
          'Science Circuit Pole',
          cBudget
        );
        appendStampPowerNodes(cPow, cInst);

        const cCopperTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'copper_plate',
          'Copper Plate',
          cCopperIn,
          cRes,
          cPow,
          cTapped,
          postGearZones.runwayLogisticsAvoid,
          cBudget
        );
        if (!cCopperTap.ok) continue;

        releasePortCorridor(cRes, cIronCorr);
        const cIronTap = buildPlateSplitterTapAndBeltActions(
          engine,
          'iron_plate',
          'Iron Plate',
          cIronIn,
          cRes,
          cPow,
          cTapped,
          postGearZones.runwayLogisticsAvoid,
          cBudget
        );
        if (!cIronTap.ok) continue;

        releasePortCorridor(cRes, cOutCorr);
        const cToFeeder = routePortToPort(
          cOut,
          fCircIn,
          cRes,
          'Belt Science Circuits to Logistics Feeder',
          'Routing dedicated Electronic Circuits straight into our Green Science Inserter assemblers.'
        );
        if (!cToFeeder.ok) continue;

        tryRes.clear();
        for (const k of cRes) tryRes.add(k);
        tryPow.length = 0;
        for (let p = 0; p < cPow.length; p++) tryPow.push(cPow[p]);
        Object.assign(tryBudget, cBudget);
        tryTapped.clear();
        for (const k of cTapped) tryTapped.add(k);
        feederInstPick = fInst;
        greenGearInstPick = chosenGearState.inst;
        greenGearActions = chosenGearState.actions;
        circuitInstPick = cInst;
        circuitActions = [
          ...stampBeltMachinesFirstThenBuildings(cInst),
          ...cPowBridge,
          ...cCopperTap.actions,
          ...cIronTap.actions,
          ...(cToFeeder.action ? [cToFeeder.action] : []),
        ];
        feederActions = [
          ...stampBeltMachinesFirstThenBuildings(fInst),
          ...fPowBridge,
          ...(beltRoute.action ? [beltRoute.action] : []),
          ...(insRoute.action ? [insRoute.action] : []),
        ];
        break;
      }
      if (feederActions && greenGearActions && circuitActions) break;
    }

    if (feederActions && greenGearActions && circuitActions && feederInstPick && greenGearInstPick && circuitInstPick) {
      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      greenWingInstChosen = greenInst;
      greenFeederInstChosen = feederInstPick;
      greenCircuitInstChosen = circuitInstPick;
      registerStampZone(zoneMap, greenGearInstPick, 'science_wing', undefined, {
        id: 'science_green_gear_line_planned',
        preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
      });
      greenWingActions = [
        ...greenGearActions,
        ...circuitActions,
        ...feederActions,
        ...emitScienceWingWithCopyPaste(greenInst, GREEN_SCIENCE_WING_STAMP, 'Green Science', 3),
        ...greenPowerBridge,
        ...(greenToLabs.action ? [greenToLabs.action] : []),
      ];
      break;
    }
    greenFailDetail = `feeder=${Boolean(feederActions)}, gear=${Boolean(greenGearActions)}, circuit=${Boolean(circuitActions)}`;
  }

  if (!greenWingActions || !greenWingInstChosen || !greenFeederInstChosen || !greenCircuitInstChosen) {
    return {
      ok: false,
      plan: null,
      blockedReason: `Could not build dedicated Circuit, Belt/Inserter, and Green Science lines to the Labs (${greenFailDetail}).`,
    };
  }
  registerStampZone(zoneMap, greenCircuitInstChosen, 'science_wing', undefined, {
    id: 'science_circuit_line_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, greenFeederInstChosen, 'science_wing', undefined, {
    id: 'science_green_feeder_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });
  registerStampZone(zoneMap, greenWingInstChosen, 'science_wing', undefined, {
    id: 'science_green_wing_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_green_wing',
    title: 'Automate Green Science',
    summary:
      'Build Electronic Circuits, Transport Belts, Inserters, and Green Science assemblers and belt the packs to your Labs.',
    actions: [
      ...greenWingActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify Red & Green Science buffered in Labs',
        stage: 'red_green',
        requiredPacks: ['automation_science_pack', 'logistic_science_pack'],
        labAnchors: labCoords,
        thought:
          'Both Red and Green Science are now flowing on opposite lanes of 1 combined belt into your powered Labs — while your Starter Mall stays 100% separate for base expansion!',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'red_green_labs',
      phases,
      labAnchors: labCoords,
      labStampBounds: labInst ? labInst.bounds : null,
      labMilitaryPort,
      labBluePort,
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}


export function buildSynthesizedBayFromStamp(
  id: string,
  name: string,
  stamp: TutorialStampSpec,
  recipes: SynthesizedBayPlan['recipes'],
  outputItems: SynthesizedBayPlan['outputItems']
): SynthesizedBayPlan {
  const inputs: SynthesizedBayPlan['inputs'] = [];
  const outputs: SynthesizedBayPlan['outputs'] = [];
  for (let i = 0; i < stamp.ports.length; i++) {
    const p = stamp.ports[i];
    if (p.kind !== 'belt' || !p.resourceTag) continue;
    if (p.flow === 'input') {
      inputs.push({
        portId: p.id,
        items: [p.resourceTag],
        ratesPerSec: [1.0],
        isFluid: false,
        requiresHalfBeltMerge: false,
      });
    } else if (p.flow === 'output') {
      outputs.push({
        portId: p.id,
        itemId: p.resourceTag,
        ratePerSec: 1.0,
        isFluid: false,
      });
    }
  }
  return {
    id,
    name,
    archetype: 'single_row_multi_input',
    recipes,
    outputItems,
    baseStamp: stamp,
    extensionStamp: null,
    inputs,
    outputs,
    machineCount: stamp.entries.filter((e) => e.machineType === 'assembler' || e.machineType === 'furnace').length,
    expansionRunwayWidth: stamp.expansionRunway?.width ?? 8,
  };
}

function tryPlanSpineMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPort: ResolvedStampPort,
  labBluePortForReserve: ResolvedStampPort | null,
  labAnchors: readonly GridCoord[]
): ScienceTutorialPlanResult | null {
  const liveSpine = inferLiveSpineFromEngine(engine);
  if (!liveSpine.rootSegment || liveSpine.rootSegment.corridorWidth < 12) {
    return null;
  }

  const libCtx = createFactoryLibraryContext(engine, {
    corridorWidth: DEFAULT_SPINE_CORRIDOR_WIDTH,
  });
  const rootSegment: SpineSegment | null = libCtx.rootSegment;
  if (!rootSegment || rootSegment.corridorWidth < 12) {
    return null;
  }

  const zoneMap = libCtx.supply.zoneMap;
  const reserved = new Set<string>(libCtx.reservedTiles);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);
  const tappedSources = new Set<string>();
  const usedBusSplitterKeys = new Set<string>();

  if (labBluePortForReserve) {
    reservePortCorridor(reserved, labBluePortForReserve, 5);
  }

  const milPackBay = buildSynthesizedBayFromStamp(
    'spine_military_pack',
    'Military Science Wing',
    MILITARY_SCIENCE_PACK_STAMP,
    ['military_science_pack'],
    ['military_science_pack']
  );
  const gwBay = buildSynthesizedBayFromStamp(
    'spine_military_grenade_wall',
    'Spine Grenade & Stone Wall Bay',
    SPINE_MILITARY_GRENADE_WALL_STAMP,
    ['grenade', 'stone_wall'],
    ['grenade', 'stone_wall']
  );
  const ammoBay = buildSynthesizedBayFromStamp(
    'spine_military_steel_ammo',
    'Spine Steel & Piercing Rounds Bay',
    SPINE_MILITARY_STEEL_AMMO_STAMP,
    ['firearm_magazine', 'piercing_rounds_magazine'],
    ['piercing_rounds_magazine', 'steel_plate']
  );

  const spinePlan = planDualSidedSpineLayout(
    engine,
    [milPackBay, gwBay, ammoBay],
    [],
    rootSegment,
    zoneMap,
    reserved,
    {
      intraSpineBayGap: DEFAULT_INTRA_SPINE_BAY_GAP,
      foreignZoneBufferTiles: 6,
    }
  );
  if (spinePlan.bays.length < 3) {
    return null;
  }

  const milPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_pack') ?? null;
  const gwPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_grenade_wall') ?? null;
  const ammoPlaced = spinePlan.bays.find((b) => b.bay.id === 'spine_military_steel_ammo') ?? null;
  if (!milPlaced || !gwPlaced || !ammoPlaced) {
    return null;
  }

  const virtualDryTiles = new Set<string>();
  const landfillTiles = [...(libCtx.landfillTiles ?? []), ...(spinePlan.landfillTiles ?? [])];
  for (let i = 0; i < landfillTiles.length; i++) {
    virtualDryTiles.add(tileKey(landfillTiles[i].gx, landfillTiles[i].gz));
  }

  for (let i = 0; i < spinePlan.bays.length; i++) {
    const pb = spinePlan.bays[i];
    registerStampZone(zoneMap, pb.instance, 'science_wing', reserved, {
      id: `spine_${pb.bay.id}`,
      preferredBufferTiles: 3,
      reserveRunwayInHardSet: true,
    });
    reserveInstantiatedStamp(reserved, pb.instance, false);
    reserveStampPortAprons(reserved, pb.instance);
  }

  let maxBayS = Math.max(rootSegment.nextSA, rootSegment.nextSB, 16);
  for (let i = 0; i < spinePlan.bays.length; i++) {
    const bayEndS = spinePlan.bays[i].startS + spinePlan.bays[i].spanS;
    if (bayEndS > maxBayS) maxBayS = bayEndS;
  }
  const busMaxS = maxBayS + 4;
  const corridorAvoidTiles = new Set<string>(zoneMap.runwayLogisticsAvoid);
  const spineLayout = getSpineCorridorLayout(rootSegment.corridorWidth);
  reserveCorridorFluidChase(rootSegment, -16, busMaxS + 48, corridorAvoidTiles);
  reserveCorridorExpansionAndSetbackLanes(rootSegment, -4, busMaxS + 6, corridorAvoidTiles);
  attachSpineBehindModuleRunways(
    engine,
    zoneMap,
    spinePlan.bays.map((pb) => ({
      bounds: pb.instance.bounds,
      outwardDir: pb.side === 'A' ? rootSegment.sideADir : rootSegment.sideBDir,
    }))
  );

  // Extend existing live Main Bus trunks (iron_plate, copper_plate) down to cover Military bays
  const mainBusActions: ScienceTutorialAction[] = [];
  const activeBusRanges = new Map<CapytorioItemId, { minS: number; maxS: number }>();

  for (const itemId of ['iron_plate', 'copper_plate'] as const) {
    const live = liveSpine.activeBusLanes.get(itemId);
    if (!live) continue;
    const ext = ensureAndExtendMainBus(engine, rootSegment, itemId, live, {
      desiredMaxS: busMaxS,
      reserved,
      usedBusSplitterKeys,
      virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
    });
    if (ext.extended) {
      mainBusActions.push(...ext.drags);
    }
    activeBusRanges.set(itemId, { minS: ext.minS, maxS: ext.maxS });
  }

  const fluidChaseBlocked = new Set<string>();
  reserveCorridorFluidChase(rootSegment, -16, busMaxS + 48, fluidChaseBlocked);

  const tapMainBusOrLive = (
    itemId: 'iron_plate' | 'copper_plate' | 'coal' | 'stone_brick',
    displayName: string,
    destPort: ResolvedStampPort,
    label: string
  ): { ok: boolean; actions: ScienceTutorialAction[] } => {
    const range = activeBusRanges.get(itemId);
    if (range && (itemId === 'iron_plate' || itemId === 'copper_plate')) {
      const tap = planCorridorBusTapOff(
        engine,
        rootSegment,
        itemId,
        range.minS,
        range.maxS,
        destPort,
        reserved,
        corridorAvoidTiles,
        fluidChaseBlocked,
        usedBusSplitterKeys,
        label,
        virtualDryTiles.size > 0 ? virtualDryTiles : undefined
      );
      if (tap.ok) {
        return { ok: true, actions: tap.actions };
      }
    }
    const fallback =
      itemId === 'coal' || itemId === 'iron_plate' || itemId === 'copper_plate'
        ? buildPlateSplitterTapAndBeltActions(
            engine,
            itemId,
            displayName,
            destPort,
            reserved,
            powerNodes,
            tappedSources,
            corridorAvoidTiles,
            poleBudget,
            undefined,
            true,
            rootSegment.spineDir,
            zoneMap.behindModuleStrips
          )
        : buildTapAndBeltActions(
            engine,
            itemId,
            displayName,
            destPort,
            reserved,
            powerNodes,
            tappedSources,
            corridorAvoidTiles,
            poleBudget,
            true,
            zoneMap.behindModuleStrips
          );
    if (fallback.ok) {
      return fallback;
    }
    return { ok: false, actions: [] };
  };

  const makeStream = (
    id: string,
    itemId: CapytorioItemId,
    prod: PlacedSpineBay,
    outPortId: string,
    destPort: ResolvedStampPort,
    destSide: 'A' | 'B'
  ): CorridorStreamRequest | null => {
    if (prod.segmentId !== rootSegment.id) return null;
    const outPort = getPort(prod.instance, outPortId);
    const exitTile: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const appTile: GridCoord = {
      gx: destPort.gx - CAPYTORIO_DIR_DX[destPort.dir],
      gz: destPort.gz - CAPYTORIO_DIR_DZ[destPort.dir],
    };
    const lExit = worldToSpineLocal(rootSegment, exitTile.gx, exitTile.gz);
    const lApp = worldToSpineLocal(rootSegment, appTile.gx, appTile.gz);
    return {
      id,
      itemId,
      source: {
        coord: exitTile,
        side: prod.side,
        s: lExit.s,
        t: lExit.t,
        dir: outPort.dir,
      },
      targets: [
        {
          coord: appTile,
          side: destSide,
          s: lApp.s,
          t: lApp.t,
          dir: destPort.dir,
          targetTileOccupied: false,
        },
      ],
    };
  };

  const routeBayToBay = (
    prod: PlacedSpineBay,
    outPortId: string,
    destPort: ResolvedStampPort,
    destSide: 'A' | 'B',
    itemId: CapytorioItemId,
    label: string,
    thought: string
  ): ScienceTutorialAction[] | null => {
    const stream = makeStream(`mil_${label}`, itemId, prod, outPortId, destPort, destSide);
    if (stream && rootSegment.corridorWidth >= 14) {
      const sameSide = prod.side === destSide;
      const sideSortedIntermediates = [...spineLayout.intermediateTracks].sort((a, b) =>
        destSide === 'B' ? a - b : b - a
      );
      const allowedTracks = sameSide
        ? [...(destSide === 'B' ? spineLayout.sideBLocalTracks : spineLayout.sideALocalTracks)]
        : [...sideSortedIntermediates, ...spineLayout.scienceReturnTracks];
      const res = routeSlimCorridorStreams(engine, rootSegment, [stream], [], reserved, {
        allowedTracks,
        virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
      });
      const drags = res.dragsByStreamId.get(stream.id);
      if (res.overflowStreams.length === 0 && drags && drags.length > 0) {
        return drags;
      }
    }
    const outPort = getPort(prod.instance, outPortId);
    const start: GridCoord = {
      gx: outPort.gx + CAPYTORIO_DIR_DX[outPort.dir],
      gz: outPort.gz + CAPYTORIO_DIR_DZ[outPort.dir],
    };
    const startLoc = worldToSpineLocal(rootSegment, start.gx, start.gz);
    const destLoc = worldToSpineLocal(rootSegment, destPort.gx, destPort.gz);
    const avoidSet =
      prod.side === destSide
        ? buildSameSideCorridorAvoidTiles(rootSegment, corridorAvoidTiles, startLoc.s, destLoc.s, destSide)
        : corridorAvoidTiles;
    const belt = buildBeltDragAction(
      engine,
      start,
      { gx: destPort.gx, gz: destPort.gz },
      destPort.dir,
      reserved,
      label,
      thought,
      true,
      avoidSet,
      true,
      rootSegment.spineDir
    );
    if (!belt) return null;
    return [belt];
  };

  // Guard every Military bay belt port's 2-tile entry/exit funnel so earlier taps or return belts
  // never step sideways across an adjacent port (e.g. iron_in at lz=0 walling off coal_in at lz=1).
  const portCorridors = new Map<string, GridCoord[]>();
  const guardPort = (tag: string, port: ResolvedStampPort): ResolvedStampPort => {
    portCorridors.set(tag, reservePortCorridor(reserved, port, 2));
    return port;
  };
  const releaseGuardedPort = (tag: string): void => {
    const corr = portCorridors.get(tag);
    if (corr) {
      releasePortCorridor(reserved, corr);
      portCorridors.delete(tag);
    }
  };

  const ammoIronPort = guardPort('ammo_iron', getPort(ammoPlaced.instance, 'iron_in'));
  const ammoCopperPort = guardPort('ammo_copper', getPort(ammoPlaced.instance, 'copper_in'));
  const ammoCoalPort = guardPort('ammo_coal', getPort(ammoPlaced.instance, 'coal_in'));
  const ammoSteelOutPort = guardPort('ammo_steel', getPort(ammoPlaced.instance, 'steel_out'));
  const ammoPiercingOutPort = guardPort('ammo_piercing', getPort(ammoPlaced.instance, 'piercing_out'));
  const gwIronPort = guardPort('gw_iron', getPort(gwPlaced.instance, 'iron_in'));
  const gwBrickPort = guardPort('gw_brick', getPort(gwPlaced.instance, 'brick_in'));
  const gwCoalPort = guardPort('gw_coal', getPort(gwPlaced.instance, 'coal_in'));
  const gwGrenadeOutPort = guardPort('gw_grenade', getPort(gwPlaced.instance, 'grenade_out'));
  const gwWallOutPort = guardPort('gw_wall', getPort(gwPlaced.instance, 'wall_out'));
  const milOutPort = guardPort('mil_out', getPort(milPlaced.instance, 'military_out'));
  const milPiercingPort = guardPort('mil_piercing', getPort(milPlaced.instance, 'piercing_in'));
  const milGrenadePort = guardPort('mil_grenade', getPort(milPlaced.instance, 'grenade_in'));
  const milWallPort = guardPort('mil_wall', getPort(milPlaced.instance, 'wall_in'));
  void ammoPiercingOutPort;
  void gwGrenadeOutPort;
  void gwWallOutPort;

  // 1) Tap Main Bus Iron & Copper FIRST while return lanes are open
  releaseGuardedPort('ammo_iron');
  const ammoIronTap = tapMainBusOrLive(
    'iron_plate',
    'Iron plate',
    ammoIronPort,
    'Iron Plates -> Steel & Ammo Bay'
  );
  if (!ammoIronTap.ok) return null;

  releaseGuardedPort('ammo_copper');
  const ammoCopperTap = tapMainBusOrLive(
    'copper_plate',
    'Copper plate',
    ammoCopperPort,
    'Copper Plates -> Steel & Ammo Bay'
  );
  if (!ammoCopperTap.ok) return null;

  releaseGuardedPort('gw_iron');
  const gwIronTap = tapMainBusOrLive(
    'iron_plate',
    'Iron plate',
    gwIronPort,
    'Iron Plates -> Grenade & Wall Bay'
  );
  if (!gwIronTap.ok) return null;

  // 2) Route Military Science output -> Labs & bay-to-bay intermediates
  releaseGuardedPort('mil_out');
  const labMilitaryTargets: ResolvedStampPort[] = [labMilitaryPort];
  for (let step = 1; step <= 9; step++) {
    const nx = labMilitaryPort.gx + CAPYTORIO_DIR_DX[labMilitaryPort.dir] * step;
    const nz = labMilitaryPort.gz + CAPYTORIO_DIR_DZ[labMilitaryPort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labMilitaryTargets.push({ ...labMilitaryPort, gx: nx, gz: nz, dir: m.dir });
    }
  }
  let milToLabsActions: ScienceTutorialAction[] | null = null;
  const milReturnStream = makeStream(
    'stream_military_to_labs',
    'military_science_pack',
    milPlaced,
    'military_out',
    labMilitaryPort,
    'A'
  );
  if (milReturnStream && rootSegment.corridorWidth >= 14) {
    const res = routeSlimCorridorStreams(engine, rootSegment, [milReturnStream], [], reserved, {
      allowedTracks: [...spineLayout.scienceReturnTracks].reverse(),
      virtualDryTiles: virtualDryTiles.size > 0 ? virtualDryTiles : undefined,
    });
    const drags = res.dragsByStreamId.get(milReturnStream.id);
    if (res.overflowStreams.length === 0 && drags && drags.length > 0) {
      milToLabsActions = drags;
    }
  }
  if (!milToLabsActions) {
    const milStart: GridCoord = {
      gx: milOutPort.gx + CAPYTORIO_DIR_DX[milOutPort.dir],
      gz: milOutPort.gz + CAPYTORIO_DIR_DZ[milOutPort.dir],
    };
    for (let ti = 0; ti < labMilitaryTargets.length && !milToLabsActions; ti++) {
      const targetPort = labMilitaryTargets[ti];
      if (milStart.gx === targetPort.gx && milStart.gz === targetPort.gz) {
        milToLabsActions = [];
        break;
      }
      const belt = buildBeltDragAction(
        engine,
        milStart,
        { gx: targetPort.gx, gz: targetPort.gz },
        targetPort.dir,
        reserved,
        'Belt Military Science to Labs',
        'Deliver Military Science packs directly into the Research Labs.',
        true,
        corridorAvoidTiles,
        true,
        rootSegment.spineDir
      );
      if (belt) {
        milToLabsActions = [belt];
      }
    }
  }
  if (!milToLabsActions) return null;

  releaseGuardedPort('ammo_piercing');
  releaseGuardedPort('mil_piercing');
  const piercingToMil = routeBayToBay(
    ammoPlaced,
    'piercing_out',
    milPiercingPort,
    milPlaced.side,
    'piercing_rounds_magazine',
    'Piercing Rounds -> Military Science',
    'Send Piercing Rounds straight into the Military Science assemblers.'
  );
  if (!piercingToMil) return null;

  releaseGuardedPort('gw_grenade');
  releaseGuardedPort('mil_grenade');
  const grenadeToMil = routeBayToBay(
    gwPlaced,
    'grenade_out',
    milGrenadePort,
    milPlaced.side,
    'grenade',
    'Grenades -> Military Science',
    'Send Grenades into the Military Science assemblers.'
  );
  if (!grenadeToMil) return null;

  releaseGuardedPort('gw_wall');
  releaseGuardedPort('mil_wall');
  const wallToMil = routeBayToBay(
    gwPlaced,
    'wall_out',
    milWallPort,
    milPlaced.side,
    'stone_wall',
    'Stone Walls -> Military Science',
    'Send Stone Walls into the Military Science assemblers.'
  );
  if (!wallToMil) return null;

  // 2.5) Claim Main Bus Steel trunk BEFORE off-bus Stone Brick/Coal belts
  releaseGuardedPort('ammo_steel');
  const steelBusActions: ScienceTutorialAction[] = [];
  if (!liveSpine.activeBusLanes.has('steel_plate') && rootSegment.corridorWidth >= 12) {
    const steelOutPort = ammoSteelOutPort;
    const steelExit: GridCoord = {
      gx: steelOutPort.gx + CAPYTORIO_DIR_DX[steelOutPort.dir],
      gz: steelOutPort.gz + CAPYTORIO_DIR_DZ[steelOutPort.dir],
    };
    const steelLocal = worldToSpineLocal(rootSegment, steelExit.gx, steelExit.gz);
    for (const sOff of [0, 1, 2, -1, 3, -2, 4, 5, -3, 6]) {
      const steelFromS = Math.max(0, steelLocal.s + sOff);
      const steelToS = Math.max(steelFromS + 6, busMaxS);
      const tryRes = new Set<string>(reserved);
      const steelTrunk = planCorridorMainBusTrunk(
        engine,
        rootSegment,
        'steel_plate',
        steelFromS,
        steelToS,
        tryRes,
        virtualDryTiles.size > 0 ? virtualDryTiles : undefined
      );
      if (!steelTrunk.ok) continue;
      const steelFeed = buildBeltDragAction(
        engine,
        steelExit,
        steelTrunk.headEntryTile,
        steelTrunk.headEntryDir,
        tryRes,
        'Feed Surplus Steel onto Main Bus',
        'Send surplus Steel Plates onto the Main Bus so later science stages can tap Steel easily.',
        true,
        corridorAvoidTiles,
        false,
        rootSegment.spineDir
      );
      if (steelFeed) {
        reserved.clear();
        for (const k of tryRes) reserved.add(k);
        for (const tk of steelTrunk.tunnelTileKeys ?? []) usedBusSplitterKeys.add(`tunnel:${tk}`);
        steelBusActions.push(steelFeed, ...steelTrunk.drags);
        break;
      }
    }
  }

  // 3) Feed off-bus Coal & Stone Brick into Ammo and Grenade/Wall bays (Coal never goes on the Main Bus)
  const sharedCoalTrunk: PlannedCoalTrunkState = { beltTiles: [], tappedKeys: new Set() };
  releaseGuardedPort('ammo_coal');
  let ammoCoalTap = tapMainBusOrLive(
    'coal',
    'Coal',
    ammoCoalPort,
    'Off-Bus Coal -> Spine Steel & Ammo Bay'
  );
  if (!ammoCoalTap.ok) {
    const fb = planFallbackCoalDrillAndBelt(
      engine,
      ammoCoalPort,
      reserved,
      powerNodes,
      'Spine Steel Coal Drill Pole',
      'Belt Off-Bus Coal to Steel Furnaces',
      'Mining Coal with our full-belt array and belting it cleanly into the Steel Furnaces.',
      poleBudget,
      corridorAvoidTiles,
      zoneMap.behindModuleStrips,
      sharedCoalTrunk
    );
    if (!fb.ok) return null;
    ammoCoalTap = { ok: true, actions: fb.actions };
  }

  releaseGuardedPort('gw_brick');
  const gwBrickTap = tapMainBusOrLive(
    'stone_brick',
    'Stone brick',
    gwBrickPort,
    'Stone Brick -> Spine Grenade & Wall Bay'
  );
  if (!gwBrickTap.ok) return null;

  releaseGuardedPort('gw_coal');
  let gwCoalTap = tapMainBusOrLive(
    'coal',
    'Coal',
    gwCoalPort,
    'Off-Bus Coal -> Spine Grenade & Wall Bay'
  );
  if (!gwCoalTap.ok) {
    const fb = planFallbackCoalDrillAndBelt(
      engine,
      gwCoalPort,
      reserved,
      powerNodes,
      'Spine Grenade Coal Drill Pole',
      'Belt Off-Bus Coal to Grenade Bay',
      'Splitting our unified Coal trunk 50/50 straight into the Grenade assembler.',
      poleBudget,
      corridorAvoidTiles,
      zoneMap.behindModuleStrips,
      sharedCoalTrunk
    );
    if (!fb.ok) return null;
    gwCoalTap = { ok: true, actions: fb.actions };
  }

  // 5) Power links for all 3 spine bays (after belts so poles never block belt funnels)
  const ammoPower = planPowerLink(
    engine,
    powerNodes,
    getPort(ammoPlaced.instance, 'power_in'),
    reserved,
    'Spine Steel & Ammo Pole',
    poleBudget,
    corridorAvoidTiles
  );
  appendStampPowerNodes(powerNodes, ammoPlaced.instance);
  const gwPower = planPowerLink(
    engine,
    powerNodes,
    getPort(gwPlaced.instance, 'power_in'),
    reserved,
    'Spine Grenade & Wall Pole',
    poleBudget,
    corridorAvoidTiles
  );
  appendStampPowerNodes(powerNodes, gwPlaced.instance);
  const milPower = planPowerLink(
    engine,
    powerNodes,
    getPort(milPlaced.instance, 'power_in'),
    reserved,
    'Spine Military Wing Pole',
    poleBudget,
    corridorAvoidTiles
  );
  appendStampPowerNodes(powerNodes, milPlaced.instance);

  const phases: ScienceTutorialPhase[] = [];
  if (landfillTiles.length > 0) {
    phases.push({
      id: 'science_military_spine_landfill',
      title: 'Fill Shallow Water for Military Science',
      summary: 'Place landfill over small water pockets so the Military Science buildings fit cleanly.',
      actions: [
        {
          kind: 'pave_tiles',
          tileId: 'landfill',
          tiles: landfillTiles,
          label: `Fill ${landfillTiles.length} water tiles with Landfill`,
          thought: 'Filling small shallow water pockets while leaving pump shorelines open.',
        },
      ],
    });
  }

  phases.push({
    id: 'science_military_steel_ammo',
    title: 'Build Steel & Piercing Rounds',
    summary: 'Smelt Steel and craft Piercing Rounds from Iron, Copper, and Coal for Military Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(ammoPlaced.instance),
      ...ammoPower,
      ...mainBusActions,
      ...ammoIronTap.actions,
      ...ammoCopperTap.actions,
      ...ammoCoalTap.actions,
      ...steelBusActions,
    ],
  });

  phases.push({
    id: 'science_military_grenade_wall',
    title: 'Build Grenades & Stone Walls',
    summary: 'Craft Grenades and Stone Walls from Iron, Coal, and Stone Bricks for Military Science.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(gwPlaced.instance),
      ...gwPower,
      ...gwIronTap.actions,
      ...gwBrickTap.actions,
      ...gwCoalTap.actions,
    ],
  });

  phases.push({
    id: 'science_military_pack_wing',
    title: 'Automate Military Science & Link Labs',
    summary: 'Assemble Military Science packs from Piercing Rounds, Grenades, and Walls and belt them to your Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(milPlaced.instance),
      ...milPower,
      ...piercingToMil,
      ...grenadeToMil,
      ...wallToMil,
      ...milToLabsActions,
      {
        kind: 'verify_science_labs',
        label: 'Verify Red, Green & Military Science in Labs',
        stage: 'all_three',
        requiredPacks: [
          'automation_science_pack',
          'logistic_science_pack',
          'military_science_pack',
        ],
        labAnchors: [...labAnchors],
        thought:
          'Red, Green, and Military Science are wired up to your Labs, with spare Steel ready for later upgrades.',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'military_wing',
      phases,
      labAnchors: [...labAnchors],
      labStampBounds: null,
      labMilitaryPort,
      labBluePort: detectLabBluePortFromEngine(engine, labAnchors),
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export function planMilitaryScienceWingForEngine(
  engine: CapytorioFactoryEngine,
  labMilitaryPortOverride: ResolvedStampPort | null = null,
  labAnchorsOverride: GridCoord[] | null = null
): ScienceTutorialPlanResult {
  const readiness = inspectScienceFactoryReadiness(engine);
  const supply = inspectLiveFactorySupply(engine);
  const zoneMap: FactoryZoneMap = supply.zoneMap;
  const reserved = new Set<string>(zoneMap.hardReservedRunways);
  const powerNodes = collectExistingPowerNodes(engine);
  const poleBudget = createTutorialPoleBudget(engine);

  // Locate Lab Military input port (either passed from Stage 1 or detected orientation-agnostically from live Labs)
  let labMilitaryPort = labMilitaryPortOverride;
  let labAnchors: GridCoord[] = labAnchorsOverride ? [...labAnchorsOverride] : [];
  if (labAnchors.length === 0) {
    for (const m of engine.machines.values()) {
      if (m.type === 'lab' && (m.variantItemId ?? 'lab') === 'lab') {
        labAnchors.push({ gx: m.gx, gz: m.gz });
      }
    }
  }
  if (!labMilitaryPort && labAnchors.length > 0) {
    labMilitaryPort = detectLabMilitaryPortFromEngine(engine, labAnchors);
  }
  if (!labMilitaryPort) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not locate the Lab array Military Science input belt.',
    };
  }
  const labBluePortForReserve = labAnchors.length > 0 ? detectLabBluePortFromEngine(engine, labAnchors) : null;

  // Zero-duplication guard: if live belt-fed Military Science assemblers already exist, adopt & verify!
  const existingMilBusCount = supply.items.get('military_science_pack')?.busProducerMachineCount ?? 0;
  if (existingMilBusCount >= 2 && labAnchors.length > 0) {
    return {
      ok: true,
      plan: {
        stage: 'military_wing',
        phases: [
          {
            id: 'military_adopt_existing',
            title: 'Adopt Existing Military Science Wing',
            summary: `Reusing ${existingMilBusCount} live Military Science assemblers without duplicating production.`,
            actions: [
              {
                kind: 'adopt_existing',
                label: `Adopt ${existingMilBusCount} Military Science assemblers`,
                targetTile: labAnchors[0],
                thought:
                  'Your factory already has a live Military Science production wing — reusing it cleanly without building duplicate lines!',
              },
              {
                kind: 'verify_science_labs',
                label: 'Verify Military Science in Labs',
                stage: 'all_three',
                requiredPacks: ['military_science_pack'],
                labAnchors,
                thought: 'Confirming Military Science packs continue flowing into the Research Labs.',
              },
            ],
          },
        ],
        labAnchors,
        labStampBounds: null,
        labMilitaryPort,
        labBluePort: labBluePortForReserve,
        powerNodes,
        targetRatesPerMin: computeScienceTargetRates(),
      },
      blockedReason: null,
    };
  }

  // Primary path: align all 3 Military bays flush along the live 16-tile central spine
  const spineMilitaryPlan = tryPlanSpineMilitaryScienceWingForEngine(
    engine,
    labMilitaryPort,
    labBluePortForReserve,
    labAnchors
  );
  if (spineMilitaryPlan && spineMilitaryPlan.ok) {
    return spineMilitaryPlan;
  }

  // Protect the Labs' Blue Science intake funnel throughout Stage 2 so Military belts/poles never seal it off
  if (labBluePortForReserve) {
    reservePortCorridor(reserved, labBluePortForReserve, 5);
  }

  const phases: ScienceTutorialPhase[] = [];
  const tappedSources = new Set<string>();
  const sharedCoalTrunk: PlannedCoalTrunkState = { beltTiles: [], tappedKeys: new Set() };
  const fallbackLiveSpine = inferLiveSpineFromEngine(engine);
  if (fallbackLiveSpine.rootSegment) {
    const seg = fallbackLiveSpine.rootSegment;
    attachSpineBehindModuleRunways(
      engine,
      zoneMap,
      fallbackLiveSpine.bays
        .map((b) => {
          const c0 = worldToSpineLocal(seg, b.bounds.gx, b.bounds.gz);
          const c1 = worldToSpineLocal(
            seg,
            b.bounds.gx + b.bounds.width - 1,
            b.bounds.gz + b.bounds.height - 1
          );
          const tMin = Math.min(c0.t, c1.t);
          const tMax = Math.max(c0.t, c1.t);
          if (tMin >= seg.corridorWidth - 2) {
            return { bounds: b.bounds, outwardDir: seg.sideADir };
          }
          if (tMax <= 1) {
            return { bounds: b.bounds, outwardDir: seg.sideBDir };
          }
          return null;
        })
        .filter(
          (
            x
          ): x is {
            bounds: { gx: number; gz: number; width: number; height: number };
            outwardDir: CapytorioDirection;
          } => x !== null
        )
    );
  }

  // 1) Place Military Science Pack Wing spaced >= 12 tiles from existing districts (transactional belt check)
  const milPackSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_SCIENCE_PACK_STAMP,
    { gx: labMilitaryPort.gx, gz: labMilitaryPort.gz },
    60,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'military_out', target: labMilitaryPort, weight: 2.0 },
        { target: readiness.factoryCenter, weight: 0.8 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const milPackCands = milPackSearch.candidates;
  if (milPackCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Military Science assembly wing.',
    };
  }

  let chosenMilPack: {
    inst: InstantiatedTutorialStamp;
    powerBridge: PlannedMachineBuild[];
    toLabsBelt: PlannedBeltDrag | null;
    piercingPort: ResolvedStampPort;
    grenadePort: ResolvedStampPort;
    wallPort: ResolvedStampPort;
    piercingCorridor: GridCoord[];
    grenadeCorridor: GridCoord[];
    wallCorridor: GridCoord[];
  } | null = null;

  const labMilitaryTargets: ResolvedStampPort[] = [labMilitaryPort];
  // Also allow side-loading into downstream belt tiles along the Lab Military belt if the intake end is tight
  for (let step = 1; step <= 9; step++) {
    const nx = labMilitaryPort.gx + CAPYTORIO_DIR_DX[labMilitaryPort.dir] * step;
    const nz = labMilitaryPort.gz + CAPYTORIO_DIR_DZ[labMilitaryPort.dir] * step;
    const m = engine.getMachineAt(nx, nz);
    if (m && m.type === 'belt') {
      labMilitaryTargets.push({ ...labMilitaryPort, gx: nx, gz: nz, dir: m.dir });
    }
  }

  for (let pass = 0; pass < 2 && !chosenMilPack; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < milPackCands.length; ci++) {
      const candInst = milPackCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const milPiercingPort = getPort(candInst, 'piercing_in');
      const milGrenadePort = getPort(candInst, 'grenade_in');
      const milWallPort = getPort(candInst, 'wall_in');
      const milOutPort = getPort(candInst, 'military_out');
      const milPowerPort = getPort(candInst, 'power_in');
      const piercingCorridor = reservePortCorridor(tryRes, milPiercingPort, 4);
      const grenadeCorridor = reservePortCorridor(tryRes, milGrenadePort, 4);
      const wallCorridor = reservePortCorridor(tryRes, milWallPort, 4);

      // Route output belt to the Labs BEFORE placing power relay poles so poles never block the Lab approach!
      const milStart: GridCoord = {
        gx: milOutPort.gx + CAPYTORIO_DIR_DX[milOutPort.dir],
        gz: milOutPort.gz + CAPYTORIO_DIR_DZ[milOutPort.dir],
      };
      let adjacentAlready = false;
      let milToLabsBelt: PlannedBeltDrag | null = null;
      for (let ti = 0; ti < labMilitaryTargets.length; ti++) {
        const targetPort = labMilitaryTargets[ti];
        if (milStart.gx === targetPort.gx && milStart.gz === targetPort.gz) {
          adjacentAlready = true;
          break;
        }
        const belt = buildBeltDragAction(
          engine,
          milStart,
          { gx: targetPort.gx, gz: targetPort.gz },
          targetPort.dir,
          tryRes,
          'Belt Military Science to Labs',
          'Delivering Military Science Packs along the Labs’ south belt so Red, Green, and Military all research in parallel.',
          true,
          zoneMap.runwayLogisticsAvoid
        );
        if (belt) {
          milToLabsBelt = belt;
          break;
        }
      }
      if (!adjacentAlready && !milToLabsBelt) continue;

      const milPackPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: milPowerPort.gx, gz: milPowerPort.gz },
        tryRes,
        'Military Wing Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      Object.assign(poleBudget, tryBudget);
      chosenMilPack = {
        inst: candInst,
        powerBridge: milPackPowerBridge,
        toLabsBelt: milToLabsBelt,
        piercingPort: milPiercingPort,
        grenadePort: milGrenadePort,
        wallPort: milWallPort,
        piercingCorridor,
        grenadeCorridor,
        wallCorridor,
      };
      break;
    }
  }
  if (!chosenMilPack) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not route Military Science output belt to the Labs.',
    };
  }
  registerStampZone(zoneMap, chosenMilPack.inst, 'science_wing', undefined, {
    id: 'science_military_pack_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  // 2) Place Grenade & Wall Cell FIRST so inner `grenade_in` routes before outer `piercing_in`!
  const gwSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_GRENADE_WALL_STAMP,
    { gx: chosenMilPack.grenadePort.gx, gz: chosenMilPack.grenadePort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'grenade_out', target: chosenMilPack.grenadePort, weight: 1.4 },
        { portId: 'wall_out', target: chosenMilPack.wallPort, weight: 1.4 },
        { target: readiness.factoryCenter, weight: 0.9 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const gwCands = gwSearch.candidates;
  if (gwCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Grenade & Stone Wall cell.',
    };
  }

  let chosenGwInst: InstantiatedTutorialStamp | null = null;
  let chosenGw: {
    actions: ScienceTutorialAction[];
    grenadeBelt: PlannedBeltDrag | null;
    wallBelt: PlannedBeltDrag | null;
  } | null = null;
  let gwFailReason = 'Could not route Grenade & Stone Wall cell inputs and outputs.';

  for (let pass = 0; pass < 2 && !chosenGw; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < gwCands.length; ci++) {
      const candInst = gwCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const gwCoalPort = getPort(candInst, 'coal_in');
      const gwIronPort = getPort(candInst, 'iron_in');
      const gwBrickPort = getPort(candInst, 'brick_in');
      const gwGrenadeOutPort = getPort(candInst, 'grenade_out');
      const gwWallOutPort = getPort(candInst, 'wall_out');
      const gwPowerPort = getPort(candInst, 'power_in');
      const gwIronCorridor = reservePortCorridor(tryRes, gwIronPort, 3);
      const gwBrickCorridor = reservePortCorridor(tryRes, gwBrickPort, 3);
      const gwGrenadeOutCorridor = reservePortCorridor(tryRes, gwGrenadeOutPort, 3);
      const gwWallOutCorridor = reservePortCorridor(tryRes, gwWallOutPort, 3);

      // Route Coal FIRST (rarest/longest belt) before Iron so adjacent (0,0)/(0,1) ports never pinch Coal!
      const tryCoalTrunk: PlannedCoalTrunkState = {
        beltTiles: [...sharedCoalTrunk.beltTiles],
        tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
      };
      let gwCoalActions: ScienceTutorialAction[] = [];
      const gwCoalTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'coal',
        'Coal (Grenade)',
        gwCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget,
        undefined,
        true,
        undefined,
        zoneMap.behindModuleStrips
      );
      if (gwCoalTap.ok) {
        gwCoalActions = gwCoalTap.actions;
      } else {
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          gwCoalPort,
          tryRes,
          tryPow,
          'Grenade Coal Pole',
          'Belt Coal to Grenade Assembler',
          'Supplying Coal straight into the Grenade assembler for Military Science.',
          tryBudget,
          zoneMap.runwayLogisticsAvoid,
          zoneMap.behindModuleStrips,
          tryCoalTrunk
        );
        if (!drillRes.ok) {
          gwFailReason = drillRes.reason;
          continue;
        }
        gwCoalActions = drillRes.actions;
      }
      releasePortCorridor(tryRes, gwIronCorridor);
      const gwIronTap = buildTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Grenade)',
        gwIronPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!gwIronTap.ok) {
        gwFailReason = 'Could not tap Iron Plates for Grenades.';
        continue;
      }
      releasePortCorridor(tryRes, gwBrickCorridor);
      const gwBrickTap = buildTapAndBeltActions(
        engine,
        'stone_brick',
        'Stone Brick (Wall)',
        gwBrickPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!gwBrickTap.ok) {
        gwFailReason = 'Could not tap Stone Bricks for Stone Walls.';
        continue;
      }

      releasePortCorridor(tryRes, gwGrenadeOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.grenadeCorridor);
      const grenadeStart: GridCoord = {
        gx: gwGrenadeOutPort.gx + CAPYTORIO_DIR_DX[gwGrenadeOutPort.dir],
        gz: gwGrenadeOutPort.gz + CAPYTORIO_DIR_DZ[gwGrenadeOutPort.dir],
      };
      const grenadeAdjacent =
        grenadeStart.gx === chosenMilPack.grenadePort.gx &&
        grenadeStart.gz === chosenMilPack.grenadePort.gz;
      const grenadeBelt = grenadeAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            grenadeStart,
            { gx: chosenMilPack.grenadePort.gx, gz: chosenMilPack.grenadePort.gz },
            chosenMilPack.grenadePort.dir,
            tryRes,
            'Belt Grenades to Military Science',
            'Feeding Grenades onto Military Science’s inner north input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!grenadeAdjacent && !grenadeBelt) {
        gwFailReason = 'Could not route Grenade belt to Military Science.';
        continue;
      }

      releasePortCorridor(tryRes, gwWallOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.wallCorridor);
      const wallStart: GridCoord = {
        gx: gwWallOutPort.gx + CAPYTORIO_DIR_DX[gwWallOutPort.dir],
        gz: gwWallOutPort.gz + CAPYTORIO_DIR_DZ[gwWallOutPort.dir],
      };
      const wallAdjacent =
        wallStart.gx === chosenMilPack.wallPort.gx &&
        wallStart.gz === chosenMilPack.wallPort.gz;
      const wallBelt = wallAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            wallStart,
            { gx: chosenMilPack.wallPort.gx, gz: chosenMilPack.wallPort.gz },
            chosenMilPack.wallPort.dir,
            tryRes,
            'Belt Stone Walls to Military Science',
            'Feeding Stone Walls onto Military Science’s outer south input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!wallAdjacent && !wallBelt) {
        gwFailReason = 'Could not route Stone Wall belt to Military Science.';
        continue;
      }

      const gwPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: gwPowerPort.gx, gz: gwPowerPort.gz },
        tryRes,
        'Grenade & Wall Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      Object.assign(poleBudget, tryBudget);
      sharedCoalTrunk.beltTiles = tryCoalTrunk.beltTiles;
      sharedCoalTrunk.tappedKeys = tryCoalTrunk.tappedKeys;
      chosenGwInst = candInst;
      chosenGw = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...gwPowerBridge,
          ...gwIronTap.actions,
          ...gwBrickTap.actions,
          ...gwCoalActions,
        ],
        grenadeBelt,
        wallBelt,
      };
      break;
    }
  }
  if (!chosenGw || !chosenGwInst) {
    return {
      ok: false,
      plan: null,
      blockedReason: gwFailReason,
    };
  }
  registerStampZone(zoneMap, chosenGwInst, 'science_wing', undefined, {
    id: 'science_military_gw_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  // 3) Place Steel & Piercing Rounds Cell spaced >= 12 tiles from other modules (exposed outer `piercing_in`)
  const ammoSearch = searchSpacedStampPlacements(
    engine,
    MILITARY_STEEL_AMMO_STAMP,
    { gx: chosenMilPack.piercingPort.gx, gz: chosenMilPack.piercingPort.gz },
    64,
    reserved,
    zoneMap,
    {
      stride: 2,
      anchors: [
        { portId: 'piercing_out', target: chosenMilPack.piercingPort, weight: 1.6 },
        { target: readiness.factoryCenter, weight: 1.0 },
      ],
      maxResults: 24,
      preferredClearance: DEFAULT_MODULE_CLEARANCE_TILES,
    }
  );
  const ammoCands = ammoSearch.candidates;
  if (ammoCands.length === 0) {
    return {
      ok: false,
      plan: null,
      blockedReason: 'Could not find open dry ground for the Steel & Piercing Rounds cell.',
    };
  }

  let chosenAmmoInst: InstantiatedTutorialStamp | null = null;
  let chosenAmmo: {
    actions: ScienceTutorialAction[];
    piercingBelt: PlannedBeltDrag | null;
  } | null = null;
  let ammoFailReason = 'Could not route Steel & Piercing Rounds cell inputs and output.';

  for (let pass = 0; pass < 2 && !chosenAmmo; pass++) {
    const outputOnlyCheck = pass === 1;
    for (let ci = 0; ci < ammoCands.length; ci++) {
      const candInst = ammoCands[ci].instance;
      if (!areStampBeltPortApronsOpen(engine, candInst, reserved, 6, outputOnlyCheck)) continue;
      const tryRes = new Set(reserved);
      const tryPow = [...powerNodes];
      const tryTapped = new Set(tappedSources);
      const tryBudget = { ...poleBudget };
      reserveInstantiatedStamp(tryRes, candInst, false);
      reserveStampPortAprons(tryRes, candInst);
      const ammoIronPort = getPort(candInst, 'iron_in');
      const ammoCoalPort = getPort(candInst, 'coal_in');
      const ammoCopperPort = getPort(candInst, 'copper_in');
      const ammoOutPort = getPort(candInst, 'piercing_out');
      const ammoPowerPort = getPort(candInst, 'power_in');
      const ammoCopperCorridor = reservePortCorridor(tryRes, ammoCopperPort, 3);
      const ammoCoalCorridor = reservePortCorridor(tryRes, ammoCoalPort, 3);
      const ammoOutCorridor = reservePortCorridor(tryRes, ammoOutPort, 3);

      const ammoIronTap = buildTapAndBeltActions(
        engine,
        'iron_plate',
        'Iron Plate (Ammo)',
        ammoIronPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!ammoIronTap.ok) {
        ammoFailReason = 'Could not tap Iron Plates for the Steel & Piercing Rounds cell.';
        continue;
      }
      releasePortCorridor(tryRes, ammoCopperCorridor);
      const ammoCopperTap = buildTapAndBeltActions(
        engine,
        'copper_plate',
        'Copper Plate (Ammo)',
        ammoCopperPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget
      );
      if (!ammoCopperTap.ok) {
        ammoFailReason = 'Could not tap Copper Plates for the Steel & Piercing Rounds cell.';
        continue;
      }
      releasePortCorridor(tryRes, ammoCoalCorridor);
      let ammoCoalActions: ScienceTutorialAction[] = [];
      const ammoCoalTap = buildPlateSplitterTapAndBeltActions(
        engine,
        'coal',
        'Coal (Steel Furnace)',
        ammoCoalPort,
        tryRes,
        tryPow,
        tryTapped,
        zoneMap.runwayLogisticsAvoid,
        tryBudget,
        undefined,
        true,
        undefined,
        zoneMap.behindModuleStrips
      );
      if (ammoCoalTap.ok) {
        ammoCoalActions = ammoCoalTap.actions;
      } else {
        const tryCoalTrunk: PlannedCoalTrunkState = {
          beltTiles: [...sharedCoalTrunk.beltTiles],
          tappedKeys: new Set(sharedCoalTrunk.tappedKeys),
        };
        const drillRes = planFallbackCoalDrillAndBelt(
          engine,
          ammoCoalPort,
          tryRes,
          tryPow,
          'Coal Drill Grid Pole',
          'Belt Coal to Steel Furnace',
          'Splitting our unified Coal trunk 50/50 into the Steel Furnace.',
          tryBudget,
          zoneMap.runwayLogisticsAvoid,
          zoneMap.behindModuleStrips,
          tryCoalTrunk
        );
        if (!drillRes.ok) {
          ammoFailReason = drillRes.reason;
          continue;
        }
        ammoCoalActions = drillRes.actions;
      }

      releasePortCorridor(tryRes, ammoOutCorridor);
      releasePortCorridor(tryRes, chosenMilPack.piercingCorridor);
      const piercingStart: GridCoord = {
        gx: ammoOutPort.gx + CAPYTORIO_DIR_DX[ammoOutPort.dir],
        gz: ammoOutPort.gz + CAPYTORIO_DIR_DZ[ammoOutPort.dir],
      };
      const piercingAdjacent =
        piercingStart.gx === chosenMilPack.piercingPort.gx &&
        piercingStart.gz === chosenMilPack.piercingPort.gz;
      const piercingBelt = piercingAdjacent
        ? null
        : buildBeltDragAction(
            engine,
            piercingStart,
            { gx: chosenMilPack.piercingPort.gx, gz: chosenMilPack.piercingPort.gz },
            chosenMilPack.piercingPort.dir,
            tryRes,
            'Belt Piercing Rounds to Military Science',
            'Feeding Piercing Rounds Magazines onto Military Science’s top input belt.',
            true,
            zoneMap.runwayLogisticsAvoid
          );
      if (!piercingAdjacent && !piercingBelt) {
        ammoFailReason = 'Could not route Piercing Rounds belt to Military Science.';
        continue;
      }

      const ammoPowerBridge = planPowerLink(
        engine,
        tryPow,
        { gx: ammoPowerPort.gx, gz: ammoPowerPort.gz },
        tryRes,
        'Ammo Cell Pole',
        tryBudget
      );
      appendStampPowerNodes(tryPow, candInst);

      reserved.clear();
      for (const k of tryRes) reserved.add(k);
      powerNodes.length = 0;
      for (let p = 0; p < tryPow.length; p++) powerNodes.push(tryPow[p]);
      tappedSources.clear();
      for (const k of tryTapped) tappedSources.add(k);
      Object.assign(poleBudget, tryBudget);
      chosenAmmoInst = candInst;
      chosenAmmo = {
        actions: [
          ...stampBeltMachinesFirstThenBuildings(candInst),
          ...ammoPowerBridge,
          ...ammoIronTap.actions,
          ...ammoCopperTap.actions,
          ...ammoCoalActions,
        ],
        piercingBelt,
      };
      break;
    }
  }
  if (!chosenAmmo || !chosenAmmoInst) {
    return {
      ok: false,
      plan: null,
      blockedReason: ammoFailReason,
    };
  }
  registerStampZone(zoneMap, chosenAmmoInst, 'science_wing', undefined, {
    id: 'science_military_ammo_planned',
    preferredBufferTiles: INTRA_SCIENCE_WING_BUFFER_TILES,
  });

  phases.push({
    id: 'science_military_grenade_wall',
    title: 'Build Grenade & Stone Wall Cell',
    summary: 'Combine Coal + Iron Plates into Grenades and Starter Stone Bricks into Stone Walls.',
    actions: chosenGw.actions,
  });

  phases.push({
    id: 'science_military_ammo',
    title: 'Build Steel & Piercing Rounds Cell',
    summary: 'Smelt Steel Plates and assemble Firearm -> Piercing Rounds Magazines with direct insertion.',
    actions: chosenAmmo.actions,
  });

  phases.push({
    id: 'science_military_pack_wing',
    title: 'Automate Military Science & Link Labs',
    summary: 'Assemble Military Science Packs from Piercing Rounds, Grenades, and Walls and feed all 4 Labs.',
    actions: [
      ...stampBeltMachinesFirstThenBuildings(chosenMilPack.inst),
      ...chosenMilPack.powerBridge,
      ...(chosenAmmo.piercingBelt ? [chosenAmmo.piercingBelt] : []),
      ...(chosenGw.grenadeBelt ? [chosenGw.grenadeBelt] : []),
      ...(chosenGw.wallBelt ? [chosenGw.wallBelt] : []),
      ...(chosenMilPack.toLabsBelt ? [chosenMilPack.toLabsBelt] : []),
      {
        kind: 'verify_science_labs',
        label: 'Verify Red, Green & Military Science in Labs',
        stage: 'all_three',
        requiredPacks: [
          'automation_science_pack',
          'logistic_science_pack',
          'military_science_pack',
        ],
        labAnchors,
        thought: 'Red, Green, and Military Science are all buffered in your powered Labs — choose any research you like in the Tech Drawer (T)!',
      },
    ],
  });

  return {
    ok: true,
    plan: {
      stage: 'military_wing',
      phases,
      labAnchors,
      labStampBounds: null,
      labMilitaryPort,
      labBluePort: detectLabBluePortFromEngine(engine, labAnchors),
      powerNodes,
      targetRatesPerMin: computeScienceTargetRates(),
    },
    blockedReason: null,
  };
}

export function resolveScienceToolId(
  machineType: CapytorioMachineType,
  explicitToolId?: CapytorioItemId
): CapytorioItemId {
  return explicitToolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[machineType];
}

export function getScienceMachineFootprint(
  machineType: CapytorioMachineType,
  dir: CapytorioDirection,
  toolId?: CapytorioItemId
): { w: number; h: number } {
  return computeMachineSizeForDir(machineType, dir, toolId);
}
