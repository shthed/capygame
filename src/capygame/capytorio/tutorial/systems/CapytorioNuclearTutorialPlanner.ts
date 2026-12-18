// Pure Deterministic Twin-Reactor Nuclear Power Tutorial Planner
// Plans a shoreline-fed twin flush 5x5 Nuclear Reactor plant (+100% neighbor bonus = 160 MW thermal),
// short corner/center-port Heat Pipe bus, 500°C Heat Exchangers, directly flush-coupled Steam Turbines,
// electric grid link, Uranium Processing Centrifuge, Uranium Fuel Cell Assembler (exact live recipe),
// and automated spent fuel cell extraction so reactors never stall at 50 depleted cells.
// Zero Three.js dependencies — 100% unit-testable via node:test.

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  RECIPE_BY_ID,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  isLandingPadApron,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type WorldRect,
} from '../CapytorioTutorialSpatialCore';
import {
  findShorelineOffshorePumpSites,
  getMainGridNodes,
  planMultiTierPoleRelayOrNull,
  routePipeWithUndergrounds,
} from '../CapytorioTutorialRouters';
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

export const NUCLEAR_TUTORIAL_REQUIRED_TECHS = [
  'uranium_mining',
  'uranium_processing',
  'nuclear_power',
] as const;

export interface NuclearChestSeed {
  gx: number;
  gz: number;
  items: Partial<Record<CapytorioItemId, number>>;
}

export interface NuclearTutorialPlan {
  ok: true;
  adoptedExistingPlant: boolean;
  origin: GridCoord;
  reactorPositions: [GridCoord, GridCoord];
  exchangerPositions: [GridCoord, GridCoord];
  turbinePositions: [GridCoord, GridCoord];
  pumpSite: { gx: number; gz: number; dir: 0 | 1 | 2 | 3 };
  shorelineBuilds: PlannedMachineBuild[];
  reactorBuilds: PlannedMachineBuild[];
  heatPipeBuilds: PlannedMachineBuild[];
  steamAndWaterBuilds: PlannedMachineBuild[];
  fuelWingBuilds: PlannedMachineBuild[];
  powerBuilds: PlannedMachineBuild[];
  chestSeeds: NuclearChestSeed[];
}

export interface NuclearTutorialPlanBlocked {
  ok: false;
  blockedReason: string;
}

const PLANT_W = 17;
const PLANT_H = 19;
const EMPTY_RESERVED: ReadonlySet<string> = new Set<string>();

function isPlantPadClear(
  engine: CapytorioFactoryEngine,
  ox: number,
  oz: number,
  oreZones: ReturnType<typeof detectRawOrePatchZones>,
  minOreBuffer: number,
  reservedRunways: ReadonlySet<string> = EMPTY_RESERVED
): boolean {
  const rect: WorldRect = { gx: ox, gz: oz, width: PLANT_W, height: PLANT_H };
  for (let dz = 0; dz < rect.height; dz++) {
    for (let dx = 0; dx < rect.width; dx++) {
      if (isLandingPadApron(ox + dx, oz + dz)) return false;
    }
  }
  if (!canPlaceDryRect(engine, ox, oz, PLANT_W, PLANT_H, reservedRunways)) return false;
  if (!isRectClearOfOrePatches(rect, oreZones, minOreBuffer)) return false;
  return true;
}

function buildUraniumFuelCellChestItems(): Partial<Record<CapytorioItemId, number>> {
  const recipe = RECIPE_BY_ID.get('uranium_fuel_cell');
  const items: Partial<Record<CapytorioItemId, number>> = {};
  if (recipe && recipe.ingredients.length > 0) {
    for (const ing of recipe.ingredients) {
      items[ing.item] = Math.max(items[ing.item] ?? 0, ing.count * 4);
    }
  } else {
    items.uranium_235 = 4;
    items.uranium_ore = 16;
    items.iron_plate = 40;
  }
  return items;
}

/**
 * Plans a complete shoreline-cooled twin-reactor Nuclear Power plant.
 * Cleanly returns `{ ok: false, blockedReason }` on waterless maps with zero reachable shoreline.
 */
export function planCapytorioNuclearTutorial(
  engine: CapytorioFactoryEngine
): NuclearTutorialPlan | NuclearTutorialPlanBlocked {
  const existingMachines = engine.getMachineListReadonly();
  const existingReactors = existingMachines.filter((m) => m.variantItemId === 'nuclear_reactor');

  // Idempotent adoption: if 2 flush twin nuclear reactors + heat exchangers + turbines + nearby pump already exist
  if (existingReactors.length >= 2) {
    let flushPair: [typeof existingReactors[0], typeof existingReactors[0]] | null = null;
    for (let i = 0; i < existingReactors.length && !flushPair; i++) {
      for (let j = i + 1; j < existingReactors.length; j++) {
        const a = existingReactors[i];
        const b = existingReactors[j];
        const isEwFlush = Math.abs(a.gx - b.gx) === 5 && a.gz === b.gz;
        const isNsFlush = Math.abs(a.gz - b.gz) === 5 && a.gx === b.gx;
        if (isEwFlush || isNsFlush) {
          flushPair = [a, b];
          break;
        }
      }
    }
    const existingExchangers = existingMachines.filter((m) => m.variantItemId === 'heat_exchanger');
    const existingTurbines = existingMachines.filter((m) => m.variantItemId === 'steam_turbine');
    const existingPump = flushPair
      ? existingMachines.find(
          (m) =>
            m.variantItemId === 'offshore_pump' &&
            Math.hypot(m.gx - flushPair![0].gx, m.gz - flushPair![0].gz) <= 72
        )
      : undefined;
    if (flushPair && existingExchangers.length >= 2 && existingTurbines.length >= 2 && existingPump) {
      return {
        ok: true,
        adoptedExistingPlant: true,
        origin: { gx: Math.min(flushPair[0].gx, flushPair[1].gx) - 2, gz: flushPair[0].gz - 10 },
        reactorPositions: [
          { gx: flushPair[0].gx, gz: flushPair[0].gz },
          { gx: flushPair[1].gx, gz: flushPair[1].gz },
        ],
        exchangerPositions: [
          { gx: existingExchangers[0].gx, gz: existingExchangers[0].gz },
          { gx: existingExchangers[1].gx, gz: existingExchangers[1].gz },
        ],
        turbinePositions: [
          { gx: existingTurbines[0].gx, gz: existingTurbines[0].gz },
          { gx: existingTurbines[1].gx, gz: existingTurbines[1].gz },
        ],
        pumpSite: {
          gx: existingPump.gx,
          gz: existingPump.gz,
          dir: existingPump.dir,
        },
        shorelineBuilds: [],
        reactorBuilds: [],
        heatPipeBuilds: [],
        steamAndWaterBuilds: [],
        fuelWingBuilds: [],
        powerBuilds: [],
        chestSeeds: [],
      };
    }
  }

  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 160);
  const shorelineSites = findShorelineOffshorePumpSites(
    engine,
    { gx: CAPYTORIO_LANDING_PAD_GX, gz: CAPYTORIO_LANDING_PAD_GZ },
    liveZones.hardReservedRunways,
    160,
    24
  );

  if (shorelineSites.length === 0) {
    return {
      ok: false,
      blockedReason:
        'No reachable water shoreline found for Nuclear Power cooling — generate a map with water and retry.',
    };
  }

  // Find the best (shorelinePump, dryPlantPad, waterPipeRoute) triple
  let bestChoice: {
    pumpSite: (typeof shorelineSites)[number];
    origin: GridCoord;
    waterPipeBuilds: PlannedMachineBuild[];
    score: number;
  } | null = null;

  for (const oreBuf of [4, 0]) {
    for (let sIdx = 0; sIdx < Math.min(shorelineSites.length, 10); sIdx++) {
      const pump = shorelineSites[sIdx];
      // Search compact dry pads around this shoreline pump
      const padCandidates: Array<{ ox: number; oz: number; dist: number }> = [];
      for (let dz = -44; dz <= 44; dz += 4) {
        for (let dx = -44; dx <= 44; dx += 4) {
          const ox = pump.gx + dx - 8;
          const oz = pump.gz + dz - 9;
          const plantRect: WorldRect = { gx: ox, gz: oz, width: PLANT_W, height: PLANT_H };
          let hitsSpine = false;
          for (let si = 0; si < liveZones.spineCorridorExcludeRects.length; si++) {
            if (rectsOverlap(plantRect, liveZones.spineCorridorExcludeRects[si])) {
              hitsSpine = true;
              break;
            }
          }
          if (hitsSpine) continue;
          if (!isPlantPadClear(engine, ox, oz, oreZones, oreBuf, liveZones.hardReservedRunways)) continue;
          // Ensure pump tile itself isn't swallowed by the plant pad
          if (
            pump.gx >= ox - 1 &&
            pump.gx <= ox + PLANT_W &&
            pump.gz >= oz - 1 &&
            pump.gz <= oz + PLANT_H
          ) {
            continue;
          }
          const waterTargetGx = ox + 2;
          const waterTargetGz = oz + 8;
          const pipeDist =
            Math.abs(pump.outTile.gx - waterTargetGx) + Math.abs(pump.outTile.gz - waterTargetGz);
          const originDist = Math.hypot(
            ox + PLANT_W * 0.5 - CAPYTORIO_LANDING_PAD_GX,
            oz + PLANT_H * 0.5 - CAPYTORIO_LANDING_PAD_GZ
          );
          const behindPenalty = doesRectOverlapBehindModuleStrips(
            plantRect,
            liveZones.behindModuleStrips
          )
            ? 80
            : 0;
          padCandidates.push({ ox, oz, dist: pipeDist * 1.4 + originDist * 0.4 + behindPenalty });
        }
      }

      padCandidates.sort((a, b) => a.dist - b.dist);
      for (let cIdx = 0; cIdx < Math.min(padCandidates.length, 8); cIdx++) {
        const cand = padCandidates[cIdx];
        if (bestChoice && cand.dist >= bestChoice.score) break;

        const reserved = new Set<string>();
        reserveRect(reserved, cand.ox, cand.oz, PLANT_W, PLANT_H);
        // Unreserve the West water entry channel (ox+0..2, oz+8) so the pipe router terminates cleanly at Exchanger #1
        reserved.delete(tileKey(cand.ox + 0, cand.oz + 8));
        reserved.delete(tileKey(cand.ox + 1, cand.oz + 8));
        reserved.delete(tileKey(cand.ox + 2, cand.oz + 8));
        reserved.add(tileKey(pump.gx, pump.gz));

        const pipeRoute = routePipeWithUndergrounds(
          engine,
          pump.outTile,
          { gx: cand.ox + 2, gz: cand.oz + 8 },
          reserved,
          9000,
          undefined,
          undefined,
          14,
          true,
          'water'
        );
        if (!pipeRoute || pipeRoute.path.length === 0) continue;

        const tunnelEntryByKey = new Map<string, (typeof pipeRoute.tunnels)[number]>();
        const tunnelExitByKey = new Map<string, (typeof pipeRoute.tunnels)[number]>();
        for (const t of pipeRoute.tunnels) {
          tunnelEntryByKey.set(tileKey(t.entry.gx, t.entry.gz), t);
          tunnelExitByKey.set(tileKey(t.exit.gx, t.exit.gz), t);
        }
        const waterPipeBuilds: PlannedMachineBuild[] = pipeRoute.path.map((pt) => {
          const k = tileKey(pt.gx, pt.gz);
          const tEntry = tunnelEntryByKey.get(k);
          const tExit = tunnelExitByKey.get(k);
          if (tEntry || tExit) {
            const pair = tEntry ?? tExit!;
            const dir = (tEntry ? pair.dir : (pair.dir + 2) & 3) as 0 | 1 | 2 | 3;
            return {
              kind: 'place_machine',
              gx: pt.gx,
              gz: pt.gz,
              dir,
              machineType: 'chest',
              toolId: 'pipe_to_ground',
              label: 'Cooling Water Underground Pipe',
            };
          }
          return {
            kind: 'place_machine',
            gx: pt.gx,
            gz: pt.gz,
            dir: 0,
            machineType: 'chest',
            toolId: 'pipe',
            label: 'Cooling Water Pipe',
          };
        });

        const score = cand.dist + waterPipeBuilds.length * 0.5;
        if (!bestChoice || score < bestChoice.score) {
          bestChoice = {
            pumpSite: pump,
            origin: { gx: cand.ox, gz: cand.oz },
            waterPipeBuilds,
            score,
          };
          break;
        }
      }
      if (bestChoice && bestChoice.score < 55) break;
    }
    if (bestChoice) break;
  }

  if (!bestChoice) {
    return {
      ok: false,
      blockedReason:
        'Could not route cooling water from a shoreline Offshore Pump to an open dry Nuclear plant pad on this map.',
    };
  }

  const { pumpSite, origin, waterPipeBuilds } = bestChoice;
  const ox = origin.gx;
  const oz = origin.gz;

  // Twin strictly orthogonally flush 5x5 Nuclear Reactors (dx === 5, dz === 0 -> +100% neighbor bonus)
  const reactorA: GridCoord = { gx: ox + 2, gz: oz + 10 };
  const reactorB: GridCoord = { gx: ox + 7, gz: oz + 10 };

  // Two 3x2 Heat Exchangers (dir = 0) directly North of the heat pipe bus at z = oz + 9
  const exchangerA: GridCoord = { gx: ox + 3, gz: oz + 7 };
  const exchangerB: GridCoord = { gx: ox + 8, gz: oz + 7 };

  // Two 3x5 Steam Turbines (dir = 0) directly flush North of Heat Exchangers (0 pipes -> zero fluid mixing)
  const turbineA: GridCoord = { gx: ox + 3, gz: oz + 2 };
  const turbineB: GridCoord = { gx: ox + 8, gz: oz + 2 };

  const shorelineBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: pumpSite.gx,
      gz: pumpSite.gz,
      dir: pumpSite.dir,
      machineType: 'drill',
      toolId: 'offshore_pump',
      label: 'Offshore Pump (1200/s cooling Water)',
    },
    ...waterPipeBuilds,
  ];

  const reactorBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: reactorA.gx,
      gz: reactorA.gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'nuclear_reactor',
      label: 'Nuclear Reactor #1 (5x5, +100% neighbor bonus)',
    },
    {
      kind: 'place_machine',
      gx: reactorB.gx,
      gz: reactorB.gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'nuclear_reactor',
      label: 'Nuclear Reactor #2 (5x5 flush twin, +100% neighbor bonus)',
    },
  ];

  // Short 10-tile heat_pipe bus along z = oz + 9 touching ALL 6 North reactor heat ports (offsets 0, 2, 4)
  // AND both Heat Exchanger South copper ports at (ox + 4, oz + 9) and (ox + 9, oz + 9)
  const heatPipeBuilds: PlannedMachineBuild[] = [];
  for (let gx = ox + 2; gx <= ox + 11; gx++) {
    heatPipeBuilds.push({
      kind: 'place_machine',
      gx,
      gz: oz + 9,
      dir: 0,
      machineType: 'chest',
      toolId: 'heat_pipe',
      label: 'Heat Pipe (500°C thermal bus)',
    });
  }

  const steamAndWaterBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: exchangerA.gx,
      gz: exchangerA.gz,
      dir: 0,
      machineType: 'boiler',
      toolId: 'heat_exchanger',
      label: 'Heat Exchanger #1 (500°C Steam)',
    },
    {
      kind: 'place_machine',
      gx: exchangerB.gx,
      gz: exchangerB.gz,
      dir: 0,
      machineType: 'boiler',
      toolId: 'heat_exchanger',
      label: 'Heat Exchanger #2 (500°C Steam)',
    },
    // Bridge water passthrough from Exchanger #1 East (ox+5, oz+8) to Exchanger #2 West (ox+8, oz+8)
    {
      kind: 'place_machine',
      gx: ox + 6,
      gz: oz + 8,
      dir: 0,
      machineType: 'chest',
      toolId: 'pipe',
      label: 'Cooling Water Bridge Pipe #1',
    },
    {
      kind: 'place_machine',
      gx: ox + 7,
      gz: oz + 8,
      dir: 0,
      machineType: 'chest',
      toolId: 'pipe',
      label: 'Cooling Water Bridge Pipe #2',
    },
    {
      kind: 'place_machine',
      gx: turbineA.gx,
      gz: turbineA.gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'steam_turbine',
      label: 'Steam Turbine #1 (5.82 MW @ 500°C)',
    },
    {
      kind: 'place_machine',
      gx: turbineB.gx,
      gz: turbineB.gz,
      dir: 0,
      machineType: 'generator',
      toolId: 'steam_turbine',
      label: 'Steam Turbine #2 (5.82 MW @ 500°C)',
    },
  ];

  // Reactor fuel input + spent-cell extraction inserters & chests + Uranium fuel processing wing
  const fuelWingBuilds: PlannedMachineBuild[] = [
    // Reactor #1 fuel input (chest -> inserter dir 0 -> reactor)
    {
      kind: 'place_machine',
      gx: ox + 3,
      gz: oz + 16,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Reactor #1 Fuel Cell Chest',
    },
    {
      kind: 'place_machine',
      gx: ox + 3,
      gz: oz + 15,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #1 Fuel Loader',
    },
    // Reactor #1 spent cell extraction (reactor -> inserter dir 2 -> chest)
    {
      kind: 'place_machine',
      gx: ox + 5,
      gz: oz + 15,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #1 Spent Cell Extractor',
    },
    {
      kind: 'place_machine',
      gx: ox + 5,
      gz: oz + 16,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Reactor #1 Depleted Cell Chest',
    },
    // Reactor #2 fuel input
    {
      kind: 'place_machine',
      gx: ox + 8,
      gz: oz + 16,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Reactor #2 Fuel Cell Chest',
    },
    {
      kind: 'place_machine',
      gx: ox + 8,
      gz: oz + 15,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #2 Fuel Loader',
    },
    // Reactor #2 spent cell extraction
    {
      kind: 'place_machine',
      gx: ox + 10,
      gz: oz + 15,
      dir: 2,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #2 Spent Cell Extractor',
    },
    {
      kind: 'place_machine',
      gx: ox + 10,
      gz: oz + 16,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Reactor #2 Depleted Cell Chest',
    },
    // Uranium Processing Centrifuge (3x3 at ox+13, oz+10 -> z: 10..12) + ore feeder
    {
      kind: 'place_machine',
      gx: ox + 13,
      gz: oz + 10,
      dir: 0,
      machineType: 'assembler',
      toolId: 'centrifuge',
      recipeId: 'uranium_processing',
      label: 'Centrifuge (Uranium Processing)',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 13,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Centrifuge Ore Feeder',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 14,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Uranium Ore Buffer Chest',
    },
    // Enriched U-235/U-238 output from Centrifuge -> Fuel Cell Ingredient Chest
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 9,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Centrifuge Enriched Uranium Extractor',
    },
    // Uranium Fuel Cell Assembler (3x3 at ox+13, oz+4 -> z: 4..6) + ingredient feeder + output chest
    {
      kind: 'place_machine',
      gx: ox + 13,
      gz: oz + 4,
      dir: 0,
      machineType: 'assembler',
      toolId: 'assembling_machine_2',
      recipeId: 'uranium_fuel_cell',
      label: 'Fuel Cell Assembler (Uranium Fuel Cells)',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 7,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Fuel Cell Ingredient Loader',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 8,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Fuel Cell Ingredient Chest',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 3,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Fuel Cell Unloader',
    },
    {
      kind: 'place_machine',
      gx: ox + 14,
      gz: oz + 2,
      dir: 0,
      machineType: 'chest',
      toolId: 'steel_chest',
      label: 'Fresh Uranium Fuel Cell Buffer',
    },
    // Automated Fresh Uranium Fuel Cell delivery belt: Buffer (ox+14, oz+2) -> East/South flank -> Reactor #2 & #1 Fuel Chests
    {
      kind: 'place_machine',
      gx: ox + 15,
      gz: oz + 2,
      dir: 1,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Fresh Fuel Cell Belt Feeder',
    },
    ...Array.from({ length: 17 }, (_, dz): PlannedMachineBuild => ({
      kind: 'place_machine',
      gx: ox + 16,
      gz: oz + 2 + dz,
      dir: dz === 16 ? 3 : 2,
      machineType: 'belt',
      toolId: 'fast_transport_belt',
      label: 'Fresh Fuel Cell Delivery Belt E',
    })),
    ...Array.from({ length: 13 }, (_, i): PlannedMachineBuild => ({
      kind: 'place_machine',
      gx: ox + 15 - i,
      gz: oz + 18,
      dir: 3,
      machineType: 'belt',
      toolId: 'fast_transport_belt',
      label: 'Fresh Fuel Cell Delivery Belt S',
    })),
    {
      kind: 'place_machine',
      gx: ox + 8,
      gz: oz + 17,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #2 Fuel Belt Loader',
    },
    {
      kind: 'place_machine',
      gx: ox + 3,
      gz: oz + 17,
      dir: 0,
      machineType: 'inserter',
      toolId: 'fast_inserter',
      label: 'Reactor #1 Fuel Belt Loader',
    },
  ];

  // Electric grid: twin substations (cover turbines, centrifuge, assembler, all inserters) + bootstrap solar
  const powerBuilds: PlannedMachineBuild[] = [
    {
      kind: 'place_machine',
      gx: ox + 6,
      gz: oz + 4,
      dir: 0,
      machineType: 'chest',
      toolId: 'substation',
      label: 'Substation #1 (Turbine & Fuel Wing Grid)',
    },
    {
      kind: 'place_machine',
      gx: ox + 6,
      gz: oz + 15,
      dir: 0,
      machineType: 'chest',
      toolId: 'substation',
      label: 'Substation #2 (Reactor Inserter Grid)',
    },
    {
      kind: 'place_machine',
      gx: ox + 0,
      gz: oz + 2,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Bootstrap Solar Panel #1 (Cold-Start Power)',
    },
    {
      kind: 'place_machine',
      gx: ox + 0,
      gz: oz + 5,
      dir: 0,
      machineType: 'generator',
      toolId: 'solar_panel',
      label: 'Bootstrap Solar Panel #2 (Cold-Start Power)',
    },
  ];

  // Link to existing main electric grid if present
  const existingGrid = getMainGridNodes(engine);
  if (existingGrid.length > 0) {
    const reserved = new Set<string>();
    reserveRect(reserved, ox, oz, PLANT_W, PLANT_H);
    const relay = planMultiTierPoleRelayOrNull(
      engine,
      { gx: ox + 6, gz: oz + 4, toolId: 'substation' },
      existingGrid,
      reserved
    );
    if (relay && relay.length > 0) {
      for (const p of relay) {
        powerBuilds.push({
          kind: 'place_machine',
          gx: p.gx,
          gz: p.gz,
          dir: 0,
          machineType: 'chest',
          toolId: p.toolId,
          label: 'Power Grid Tie-In Pole',
        });
      }
    }
  }

  const chestSeeds: NuclearChestSeed[] = [
    { gx: ox + 3, gz: oz + 16, items: { uranium_fuel_cell: 10 } },
    { gx: ox + 8, gz: oz + 16, items: { uranium_fuel_cell: 10 } },
    { gx: ox + 14, gz: oz + 14, items: { uranium_ore: 60 } },
    { gx: ox + 14, gz: oz + 8, items: buildUraniumFuelCellChestItems() },
  ];

  return {
    ok: true,
    adoptedExistingPlant: false,
    origin,
    reactorPositions: [reactorA, reactorB],
    exchangerPositions: [exchangerA, exchangerB],
    turbinePositions: [turbineA, turbineB],
    pumpSite: {
      gx: pumpSite.gx,
      gz: pumpSite.gz,
      dir: pumpSite.dir,
    },
    shorelineBuilds,
    reactorBuilds,
    heatPipeBuilds,
    steamAndWaterBuilds,
    fuelWingBuilds,
    powerBuilds,
    chestSeeds,
  };
}
