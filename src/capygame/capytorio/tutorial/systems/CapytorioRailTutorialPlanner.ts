// Pure Deterministic 16-Direction Trains & Rail Tutorial Planner
// Plans a seed-adaptive one-way closed Factorio 2.1 Radius-13 oval rail loop on dry,
// cliff-free ground, with named right-hand Ore Load / Ore Unload stops, multi-block
// Rail Signals, powered loading/unloading/refueling inserters aligned to the parked
// Cargo Wagon & Locomotive, and idempotent adoption of existing tutorial trains.
// STRICT CHUNK BOUNDARY: Uses `import type` ONLY from `CapytorioRailContracts.ts`
// (ZERO runtime imports from `src/capygame/capytorio/rail/`).

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioTerrain,
} from '../../mapgen/CapytorioTerrainGen';
import type {
  CapytorioRailNetworkHandle,
  CapytorioRailSegmentKind,
  CapytorioTrainSchedule,
} from '../../rail/CapytorioRailContracts';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  isLandingPadApron,
  reserveRect,
  type GridCoord,
  type PlannedMachineBuild,
  type WorldRect,
} from '../CapytorioTutorialSpatialCore';
import {
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  doesRectOverlapBehindModuleStrips,
  rectsOverlap,
} from '../CapytorioTutorialZonePlanner';
import {
  attachLiveSpineExclusionsToZoneMap,
  isRectClearOfOrePatches,
} from '../CapytorioTutorialSpinePlanner';
import {
  getMainGridNodes,
  planMultiTierPoleRelayOrNull,
} from '../CapytorioTutorialRouters';

export const RAIL_TUTORIAL_REQUIRED_TECHS = [
  'railway',
  'automated_rail_transportation',
] as const;

export const RAIL_TUTORIAL_LOAD_STOP_NAME = 'Ore Load';
export const RAIL_TUTORIAL_UNLOAD_STOP_NAME = 'Ore Unload';
export const RAIL_TUTORIAL_ORE_ITEM: CapytorioItemId = 'iron_ore';

export interface PlannedRailSegment {
  gx: number;
  gz: number;
  dir16: number;
  kind: CapytorioRailSegmentKind;
  curveEndDir16?: number;
  elevated: boolean;
}

export interface PlannedTrainStop {
  gx: number;
  gz: number;
  dir16: number;
  name: string;
}

export interface PlannedRailSignal {
  gx: number;
  gz: number;
  preferredDir16: number;
  elevated: boolean;
  isChain: boolean;
  label: string;
}

export interface RailStationChestSeed {
  gx: number;
  gz: number;
  item: CapytorioItemId;
  count: number;
}

export interface RailTutorialPlan {
  ok: true;
  adoptedExistingRail: boolean;
  origin: GridCoord;
  segments: PlannedRailSegment[];
  stops: PlannedTrainStop[];
  signals: PlannedRailSignal[];
  stationBuilds: PlannedMachineBuild[];
  chestSeeds: RailStationChestSeed[];
  unloadChestCoords: GridCoord[];
  locomotiveSpawn: GridCoord;
  wagonSpawn: GridCoord;
  schedule: CapytorioTrainSchedule;
}

export interface RailTutorialPlanBlocked {
  ok: false;
  blockedReason: string;
}

// Factorio 2.1 Radius-13 90-degree CW curve step deltas (inline constant table so
// feature-capytorio-tutorial-systems NEVER statically imports feature-capytorio-rails)
interface CurveStepDef {
  fromDir16: number;
  toDir16: number;
  kind: 'curved_a' | 'curved_b';
  dx: number;
  dz: number;
}

const EAST_TO_WEST_UTURN_STEPS: readonly CurveStepDef[] = [
  { fromDir16: 4, toDir16: 5, kind: 'curved_a', dx: 5, dz: 1 },
  { fromDir16: 5, toDir16: 6, kind: 'curved_b', dx: 4, dz: 3 },
  { fromDir16: 6, toDir16: 7, kind: 'curved_b', dx: 3, dz: 4 },
  { fromDir16: 7, toDir16: 8, kind: 'curved_a', dx: 1, dz: 5 },
  { fromDir16: 8, toDir16: 9, kind: 'curved_a', dx: -1, dz: 5 },
  { fromDir16: 9, toDir16: 10, kind: 'curved_b', dx: -3, dz: 4 },
  { fromDir16: 10, toDir16: 11, kind: 'curved_b', dx: -4, dz: 3 },
  { fromDir16: 11, toDir16: 12, kind: 'curved_a', dx: -5, dz: 1 },
];

const WEST_TO_EAST_UTURN_STEPS: readonly CurveStepDef[] = [
  { fromDir16: 12, toDir16: 13, kind: 'curved_a', dx: -5, dz: -1 },
  { fromDir16: 13, toDir16: 14, kind: 'curved_b', dx: -4, dz: -3 },
  { fromDir16: 14, toDir16: 15, kind: 'curved_b', dx: -3, dz: -4 },
  { fromDir16: 15, toDir16: 0, kind: 'curved_a', dx: -1, dz: -5 },
  { fromDir16: 0, toDir16: 1, kind: 'curved_a', dx: 1, dz: -5 },
  { fromDir16: 1, toDir16: 2, kind: 'curved_b', dx: 3, dz: -4 },
  { fromDir16: 2, toDir16: 3, kind: 'curved_b', dx: 4, dz: -3 },
  { fromDir16: 3, toDir16: 4, kind: 'curved_a', dx: 5, dz: -1 },
];

const STRAIGHT_SEGMENTS_PER_LEG = 9; // 9 * 2 = 18 tiles straight per leg

function buildOvalSegments(x0: number, z0: number): PlannedRailSegment[] {
  const segs: PlannedRailSegment[] = [];
  let cx = x0;
  let cz = z0;

  // 1. North straight leg (Eastbound dir16 = 4)
  for (let i = 0; i < STRAIGHT_SEGMENTS_PER_LEG; i++) {
    segs.push({ gx: cx, gz: cz, dir16: 4, kind: 'straight', elevated: false });
    cx += 2;
  }

  // 2. East 180-degree U-turn (dir16: 4 -> 8 -> 12, lands at (x0 + 18, z0 + 26))
  for (const step of EAST_TO_WEST_UTURN_STEPS) {
    segs.push({
      gx: cx,
      gz: cz,
      dir16: step.fromDir16,
      kind: step.kind,
      curveEndDir16: step.toDir16,
      elevated: false,
    });
    cx += step.dx;
    cz += step.dz;
  }

  // 3. South straight leg (Westbound dir16 = 12)
  for (let i = 0; i < STRAIGHT_SEGMENTS_PER_LEG; i++) {
    segs.push({ gx: cx, gz: cz, dir16: 12, kind: 'straight', elevated: false });
    cx -= 2;
  }

  // 4. West 180-degree U-turn (dir16: 12 -> 0 -> 4, closes cleanly at (x0, z0))
  for (const step of WEST_TO_EAST_UTURN_STEPS) {
    segs.push({
      gx: cx,
      gz: cz,
      dir16: step.fromDir16,
      kind: step.kind,
      curveEndDir16: step.toDir16,
      elevated: false,
    });
    cx += step.dx;
    cz += step.dz;
  }

  return segs;
}

function isTileDryAndClearForRail(engine: CapytorioFactoryEngine, gx: number, gz: number): boolean {
  if (isLandingPadApron(gx, gz)) return false;
  if (isCapytorioWaterTerrain(sampleCapytorioTerrain(gx, gz))) return false;
  if (engine.hasCliffAt(gx, gz)) return false;
  if (engine.getMachineAt(gx, gz) != null) return false;
  return true;
}

function isSegmentDryAndClear(
  engine: CapytorioFactoryEngine,
  seg: PlannedRailSegment,
  endGx: number,
  endGz: number
): boolean {
  // Check interpolated sample points along straight or curved segment (with 1-tile shoulder)
  const samples = seg.kind === 'straight' ? 3 : 6;
  for (let s = 0; s <= samples; s++) {
    const t = s / samples;
    const sx = Math.round(seg.gx + (endGx - seg.gx) * t);
    const sz = Math.round(seg.gz + (endGz - seg.gz) * t);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!isTileDryAndClearForRail(engine, sx + dx, sz + dz)) {
          return false;
        }
      }
    }
  }
  return true;
}

function getSegmentEnd(seg: PlannedRailSegment): GridCoord {
  if (seg.kind === 'straight') {
    if (seg.dir16 === 4) return { gx: seg.gx + 2, gz: seg.gz };
    if (seg.dir16 === 12) return { gx: seg.gx - 2, gz: seg.gz };
    if (seg.dir16 === 0) return { gx: seg.gx, gz: seg.gz - 2 };
    return { gx: seg.gx, gz: seg.gz + 2 };
  }
  for (const s of EAST_TO_WEST_UTURN_STEPS) {
    if (s.fromDir16 === seg.dir16 && s.toDir16 === seg.curveEndDir16) {
      return { gx: seg.gx + s.dx, gz: seg.gz + s.dz };
    }
  }
  for (const s of WEST_TO_EAST_UTURN_STEPS) {
    if (s.fromDir16 === seg.dir16 && s.toDir16 === seg.curveEndDir16) {
      return { gx: seg.gx + s.dx, gz: seg.gz + s.dz };
    }
  }
  return { gx: seg.gx, gz: seg.gz };
}

function isOvalSiteValid(
  engine: CapytorioFactoryEngine,
  x0: number,
  z0: number,
  oreZones: ReturnType<typeof detectRawOrePatchZones>,
  minOreBuffer: number,
  reservedRunways: ReadonlySet<string> = new Set<string>()
): boolean {
  const segs = buildOvalSegments(x0, z0);
  for (const seg of segs) {
    const end = getSegmentEnd(seg);
    if (!isSegmentDryAndClear(engine, seg, end.gx, end.gz)) return false;
  }

  // Station pads:
  // North load pad: [x0 + 5 .. x0 + 16, z0 - 6 .. z0 - 2] (solar, substation, chests, inserters)
  // South unload pad: [x0 + 8 .. x0 + 18, z0 + 28 .. z0 + 32] (inserters, chests, substation, solar)
  // Train stops: (x0 + 14, z0 + 2) [2x2] and (x0 + 4, z0 + 24) [2x2]
  // Rail signals: (x0 + 16, z0 + 2), (x0 + 4, z0 + 2) [Chain], and (x0 + 2, z0 + 24)
  const pads: WorldRect[] = [
    { gx: x0 + 4, gz: z0 - 6, width: 14, height: 5 },
    { gx: x0 + 6, gz: z0 + 28, width: 11, height: 5 },
    { gx: x0 + 13, gz: z0 + 1, width: 5, height: 3 },
    { gx: x0 + 3, gz: z0 + 1, width: 3, height: 3 },
    { gx: x0 + 1, gz: z0 + 23, width: 5, height: 3 },
  ];

  for (const pad of pads) {
    for (let dz = 0; dz < pad.height; dz++) {
      for (let dx = 0; dx < pad.width; dx++) {
        if (isLandingPadApron(pad.gx + dx, pad.gz + dz)) return false;
      }
    }
    if (!canPlaceDryRect(engine, pad.gx, pad.gz, pad.width, pad.height, reservedRunways)) return false;
    if (!isRectClearOfOrePatches(pad, oreZones, minOreBuffer)) return false;
  }

  return true;
}

function buildTutorialSchedule(): CapytorioTrainSchedule {
  return {
    stops: [
      {
        stationName: RAIL_TUTORIAL_LOAD_STOP_NAME,
        waitConditions: [
          {
            type: 'item_count',
            compareType: 'AND',
            itemId: RAIL_TUTORIAL_ORE_ITEM,
            comparator: '>=',
            count: 20,
          },
          {
            type: 'inactivity',
            compareType: 'OR',
            seconds: 2,
          },
        ],
      },
      {
        stationName: RAIL_TUTORIAL_UNLOAD_STOP_NAME,
        waitConditions: [
          {
            type: 'empty_cargo',
            compareType: 'AND',
          },
          {
            type: 'inactivity',
            compareType: 'OR',
            seconds: 2,
          },
        ],
      },
    ],
    interrupts: [],
  };
}

/**
 * Plans a complete 16-direction closed oval rail loop, named stops, multi-block signals,
 * powered loading/unloading/refueling stations, and coupled Locomotive + Cargo Wagon.
 */
export function planCapytorioRailTutorial(
  engine: CapytorioFactoryEngine,
  railNetwork: CapytorioRailNetworkHandle | null
): RailTutorialPlan | RailTutorialPlanBlocked {
  if (!railNetwork) {
    return {
      ok: false,
      blockedReason:
        'Railway subsystem is not attached yet — wait for Railways to load and retry.',
    };
  }

  // Check idempotent adoption: existing tutorial Ore Load & Ore Unload stops already built
  const existingStops = railNetwork.getAllTrainStops();
  const loadStop = existingStops.find((s) => s.name === RAIL_TUTORIAL_LOAD_STOP_NAME);
  const unloadStop = existingStops.find((s) => s.name === RAIL_TUTORIAL_UNLOAD_STOP_NAME);
  if (loadStop && unloadStop && railNetwork.getAllSegments().length >= 8) {
    const x0 = Math.round((loadStop.gx - 14) / 2) * 2;
    const z0 = Math.round((loadStop.gz - 2) / 2) * 2;
    const unloadChestCoords: GridCoord[] = [
      { gx: x0 + 9, gz: z0 + 29 },
      { gx: x0 + 10, gz: z0 + 29 },
      { gx: x0 + 11, gz: z0 + 29 },
    ];
    return {
      ok: true,
      adoptedExistingRail: true,
      origin: { gx: x0, gz: z0 },
      segments: [],
      stops: [],
      signals: [],
      stationBuilds: [],
      chestSeeds: [
        { gx: x0 + 7, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
        { gx: x0 + 8, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
        { gx: x0 + 9, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
        { gx: x0 + 15, gz: z0 - 3, item: 'coal', count: 100 },
      ],
      unloadChestCoords,
      locomotiveSpawn: { gx: x0 + 14, gz: z0 },
      wagonSpawn: { gx: x0 + 8, gz: z0 },
      schedule: buildTutorialSchedule(),
    };
  }

  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 160);
  let chosenOrigin: GridCoord | null = null;
  let bestScore = Infinity;
  let bestBehindPenalty = Infinity;

  // Search strictly EVEN (x0, z0) coordinates for exact Factorio 2.1 port parity
  for (const oreBuf of [4, 0]) {
    for (let radius = 12; radius <= 132; radius += 6) {
      for (let gx = -radius; gx <= radius; gx += 6) {
        const ring: Array<[number, number]> = [
          [gx, -radius],
          [gx, radius],
          [-radius, gx],
          [radius, gx],
        ];
        for (const [rx, rz] of ring) {
          const x0 = Math.round(rx / 2) * 2;
          const z0 = Math.round(rz / 2) * 2;
          const centerDist = Math.hypot(
            x0 + 9 - CAPYTORIO_LANDING_PAD_GX,
            z0 + 13 - CAPYTORIO_LANDING_PAD_GZ
          );
          const ovalRect: WorldRect = { gx: x0 - 8, gz: z0 - 6, width: 34, height: 39 };
          let hitsSpine = false;
          for (let si = 0; si < liveZones.spineCorridorExcludeRects.length; si++) {
            if (rectsOverlap(ovalRect, liveZones.spineCorridorExcludeRects[si])) {
              hitsSpine = true;
              break;
            }
          }
          if (hitsSpine) continue;
          const behindPenalty = doesRectOverlapBehindModuleStrips(
            ovalRect,
            liveZones.behindModuleStrips
          )
            ? 80
            : 0;
          // Softly bias the rail loop toward nearby iron/copper ore patches & live factory zones
          let oreBias = 0;
          if (oreZones.length > 0) {
            let nearestOreDist = Infinity;
            const loadCx = x0 + 14;
            const loadCz = z0;
            for (let oi = 0; oi < oreZones.length; oi++) {
              const oz = oreZones[oi];
              const ocx = oz.bounds.gx + oz.bounds.width * 0.5;
              const ocz = oz.bounds.gz + oz.bounds.height * 0.5;
              const d = Math.hypot(loadCx - ocx, loadCz - ocz);
              if (d < nearestOreDist) nearestOreDist = d;
            }
            if (Number.isFinite(nearestOreDist)) {
              oreBias = Math.min(20, nearestOreDist * 0.12);
            }
          }
          const score = centerDist + behindPenalty + oreBias;
          if (score >= bestScore) continue;
          if (!isOvalSiteValid(engine, x0, z0, oreZones, oreBuf, liveZones.hardReservedRunways)) continue;
          bestScore = score;
          bestBehindPenalty = behindPenalty;
          chosenOrigin = { gx: x0, gz: z0 };
        }
      }
      if (chosenOrigin && (bestBehindPenalty === 0 || radius >= 60)) break;
    }
    if (chosenOrigin && bestBehindPenalty === 0) break;
  }

  if (!chosenOrigin) {
    return {
      ok: false,
      blockedReason:
        'Could not locate clear, cliff-free dry terrain for the 16-direction rail loop on this map.',
    };
  }

  const { gx: x0, gz: z0 } = chosenOrigin;
  const segments = buildOvalSegments(x0, z0);

  const stops: PlannedTrainStop[] = [
    {
      gx: x0 + 14,
      gz: z0 + 2,
      dir16: 4,
      name: RAIL_TUTORIAL_LOAD_STOP_NAME,
    },
    {
      gx: x0 + 4,
      gz: z0 + 24,
      dir16: 12,
      name: RAIL_TUTORIAL_UNLOAD_STOP_NAME,
    },
  ];

  // One Chain Signal (station approach) + two regular Rail Signals splitting the closed oval into 3 blocks
  const signals: PlannedRailSignal[] = [
    {
      gx: x0 + 4,
      gz: z0 + 2,
      preferredDir16: 4,
      elevated: false,
      isChain: true,
      label: 'Rail Chain Signal (Ore Load approach)',
    },
    {
      gx: x0 + 16,
      gz: z0 + 2,
      preferredDir16: 4,
      elevated: false,
      isChain: false,
      label: 'Rail Signal (Ore Load exit block)',
    },
    {
      gx: x0 + 2,
      gz: z0 + 24,
      preferredDir16: 12,
      elevated: false,
      isChain: false,
      label: 'Rail Signal (Ore Unload exit block)',
    },
  ];

  const stationBuilds: PlannedMachineBuild[] = [
    // Ore Load station power (4x solar = 240 kW > 4x fast_inserter peak draw, plus Main Grid tie-in when available)
    {
      kind: 'place_machine',
      gx: x0 + 10,
      gz: z0 - 5,
      dir: 0,
      machineType: 'chest',
      toolId: 'substation',
      label: 'Substation (Ore Load station power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 4,
      gz: z0 - 6,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #1 (Ore Load power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 7,
      gz: z0 - 6,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #2 (Ore Load power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 12,
      gz: z0 - 6,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #3 (Ore Load power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 15,
      gz: z0 - 6,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #4 (Ore Load power)',
    },
    // Ore Load supply chests + loading inserters (aligned to parked cargo_wagon at x0 + 8, z0)
    {
      kind: 'place_machine',
      gx: x0 + 7,
      gz: z0 - 3,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Load Buffer Chest #1',
    },
    {
      kind: 'place_machine',
      gx: x0 + 8,
      gz: z0 - 3,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Load Buffer Chest #2',
    },
    {
      kind: 'place_machine',
      gx: x0 + 9,
      gz: z0 - 3,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Load Buffer Chest #3',
    },
    {
      kind: 'place_machine',
      gx: x0 + 7,
      gz: z0 - 2,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Loader #1',
    },
    {
      kind: 'place_machine',
      gx: x0 + 8,
      gz: z0 - 2,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Loader #2',
    },
    {
      kind: 'place_machine',
      gx: x0 + 9,
      gz: z0 - 2,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Loader #3',
    },
    // Locomotive refueling chest + inserter (aligned to parked locomotive at x0 + 15, z0)
    {
      kind: 'place_machine',
      gx: x0 + 15,
      gz: z0 - 3,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Locomotive Fuel Chest (Coal)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 15,
      gz: z0 - 2,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Locomotive Refueling Inserter',
    },
    // Ore Unload station power (3x solar = 180 kW > 3x fast_inserter peak draw)
    {
      kind: 'place_machine',
      gx: x0 + 12,
      gz: z0 + 29,
      dir: 0,
      machineType: 'chest',
      toolId: 'substation',
      label: 'Substation (Ore Unload station power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 6,
      gz: z0 + 29,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #1 (Ore Unload power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 14,
      gz: z0 + 29,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #2 (Ore Unload power)',
    },
    {
      kind: 'place_machine',
      gx: x0 + 9,
      gz: z0 + 30,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Solar Panel #3 (Ore Unload power)',
    },
    // Ore Unload unloading inserters + dropoff chests (aligned to parked cargo_wagon at x0 + 10, z0 + 26)
    {
      kind: 'place_machine',
      gx: x0 + 9,
      gz: z0 + 28,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Unloader #1',
    },
    {
      kind: 'place_machine',
      gx: x0 + 10,
      gz: z0 + 28,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Unloader #2',
    },
    {
      kind: 'place_machine',
      gx: x0 + 11,
      gz: z0 + 28,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Wagon Unloader #3',
    },
    {
      kind: 'place_machine',
      gx: x0 + 9,
      gz: z0 + 29,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Unload Dropoff Chest #1',
    },
    {
      kind: 'place_machine',
      gx: x0 + 10,
      gz: z0 + 29,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Unload Dropoff Chest #2',
    },
    {
      kind: 'place_machine',
      gx: x0 + 11,
      gz: z0 + 29,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Ore Unload Dropoff Chest #3',
    },
  ];

  // Tie Load station Substation into the Main Electric Grid when available so rail stations run day & night
  const mainGridNodes = getMainGridNodes(engine);
  if (mainGridNodes.length > 0) {
    const relayReserved = new Set<string>();
    // Reserve full Radius-13 curved West/East oval footprint (x0-14..x0+32, z0-6..z0+33) + 1-tile shoulders
    reserveRect(relayReserved, x0 - 14, z0 - 6, 47, 40);
    for (const m of engine.getMachineListReadonly()) {
      const fp = engine.getMachineFootprint(m);
      reserveRect(relayReserved, m.gx, m.gz, fp.width, fp.height);
    }
    const relayPoles = planMultiTierPoleRelayOrNull(
      engine,
      { gx: x0 + 10, gz: z0 - 5, toolId: 'substation' },
      mainGridNodes,
      relayReserved
    );
    if (relayPoles && relayPoles.length > 0) {
      const allRelayOreClear = relayPoles.every((p) => {
        const dim = p.toolId === 'big_electric_pole' || p.toolId === 'substation' ? 2 : 1;
        return isRectClearOfOrePatches({ gx: p.gx, gz: p.gz, width: dim, height: dim }, oreZones, 0);
      });
      if (allRelayOreClear) {
        for (let i = 0; i < relayPoles.length; i++) {
          const p = relayPoles[i];
          stationBuilds.push({
            kind: 'place_machine',
            gx: p.gx,
            gz: p.gz,
            dir: 0,
            machineType: 'chest',
            toolId: p.toolId,
            label: `Main Grid Tie-In Pole #${i + 1} (Rail power)`,
          });
        }
      }
    }
  }

  const chestSeeds: RailStationChestSeed[] = [
    { gx: x0 + 7, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
    { gx: x0 + 8, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
    { gx: x0 + 9, gz: z0 - 3, item: RAIL_TUTORIAL_ORE_ITEM, count: 200 },
    { gx: x0 + 15, gz: z0 - 3, item: 'coal', count: 100 },
  ];

  const unloadChestCoords: GridCoord[] = [
    { gx: x0 + 9, gz: z0 + 29 },
    { gx: x0 + 10, gz: z0 + 29 },
    { gx: x0 + 11, gz: z0 + 29 },
  ];

  return {
    ok: true,
    adoptedExistingRail: false,
    origin: chosenOrigin,
    segments,
    stops,
    signals,
    stationBuilds,
    chestSeeds,
    unloadChestCoords,
    locomotiveSpawn: { gx: x0 + 14, gz: z0 },
    wagonSpawn: { gx: x0 + 8, gz: z0 },
    schedule: buildTutorialSchedule(),
  };
}
