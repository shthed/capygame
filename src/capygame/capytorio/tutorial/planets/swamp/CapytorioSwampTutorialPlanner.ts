// Swamp World (swamp_world) Autopilot Tutorial Planner — Agricultural Science Pack
// Pure DAG leaf in `feature-capytorio-tutorial-planet-swamp` (ZERO runtime imports from
// `planets/`, `space/`, `rail/`, or `three`).

import {
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioMachineType,
  type CapytorioRecipeId,
} from '../../../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../../../core/CapytorioLogisticsMath';
import {
  isCapytorioWaterTerrain,
  sampleCapytorioCliffAt,
  sampleCapytorioTerrainDetail,
} from '../../../mapgen/CapytorioTerrainGen';
import type { CapytorioFactoryEngine } from '../../../sim/CapytorioFactoryEngine';
import {
  canPlaceDryRect,
  isRectAvailable,
  isSolidOreTile,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type PlannedTunnelPair,
} from '../../CapytorioTutorialSpatialCore';
import {
  compactStraightPipeRunWithUndergrounds,
  reservePipeTunnelSpans,
  routePipeWithUndergrounds,
} from '../../CapytorioTutorialRouters';
import {
  findClearBuildPadWithLandfill,
  findClearDryBuildPad,
  findNearestPlanetaryShorelineSite,
  type PlanetTutorialStepAction,
} from '../CapytorioPlanetTutorialBase';
import {
  buildPlanetMachine as buildMachine,
  type PlanetCircuitLinkSpec,
  type PlanetInitialStockSpec,
  type PlanetInserterConfigSpec,
} from '../CapytorioPlanetBuildHelpers';

export const SWAMP_WORLD_REQUIRED_TECHS: readonly string[] = [
  'planet_discovery_swamp_world',
  'agriculture',
  'yuzu_melon',
  'lotus_nut',
  'biochamber',
  'bio_nectar',
  'bio_nectar_processing',
  'artificial_soil',
  'heating_tower',
  'agricultural_science_pack',
];

export type SwampInserterConfigSpec = PlanetInserterConfigSpec;
export type SwampCircuitLinkSpec = PlanetCircuitLinkSpec;
export type SwampInitialStockSpec = PlanetInitialStockSpec;

export interface SwampWorldTutorialPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  actions: PlanetTutorialStepAction[];
  batches: Map<string, PlannedMachineBuild[]>;
  inserterConfigs: SwampInserterConfigSpec[];
  circuitLinks: SwampCircuitLinkSpec[];
  initialStocks: SwampInitialStockSpec[];
  scienceChestPos?: GridCoord;
  scienceBiochamberPos?: GridCoord;
  heatExchangerPos?: GridCoord;
  steamTurbinePositions: GridCoord[];
  biochamberPositions: GridCoord[];
  agTowerPositions: GridCoord[];
}

const SWAMP_PAD_W = 38;
const SWAMP_PAD_H = 25;
const MARSH_TERRAINS: ReadonlySet<string> = new Set([
  'marsh',
  'water',
  'deepwater',
  'shallow_water',
  'wetland-light-dead-skin',
  'wetland-dead-skin',
  'wetland-green-slime',
  'wetland-blue-slime',
  'wetland-red-tentacle',
  'wetland-pink-tentacle',
  'wetland-yuzu-melon',
  'wetland-lotus-nut',
]);

function appendPipeSegmentBuilds(
  path: GridCoord[],
  tunnels: PlannedTunnelPair[],
  out: PlannedMachineBuild[]
): void {
  const tunnelTileKeys = new Set<string>();
  for (let i = 0; i < tunnels.length; i++) {
    const t = tunnels[i];
    const dx = CAPYTORIO_DIR_DX[t.dir];
    const dz = CAPYTORIO_DIR_DZ[t.dir];
    const span = Math.abs(t.exit.gx - t.entry.gx) + Math.abs(t.exit.gz - t.entry.gz);
    for (let s = 0; s <= span; s++) {
      tunnelTileKeys.add(tileKey(t.entry.gx + dx * s, t.entry.gz + dz * s));
    }
    out.push(buildMachine('pipe', 'pipe_to_ground', t.entry.gx, t.entry.gz, t.dir));
    const exitDir = ((t.dir + 2) & 3) as CapytorioDirection;
    out.push(buildMachine('pipe', 'pipe_to_ground', t.exit.gx, t.exit.gz, exitDir));
  }
  for (let i = 0; i < path.length; i++) {
    if (tunnelTileKeys.has(tileKey(path[i].gx, path[i].gz))) continue;
    out.push(buildMachine('pipe', 'pipe', path[i].gx, path[i].gz, 0));
  }
}

function findMarshShorelineWithDryOutput(
  engine: CapytorioFactoryEngine,
  reserved: ReadonlySet<string>,
  centerGx: number,
  centerGz: number,
  maxRadius: number
): { pumpGx: number; pumpGz: number; pumpDir: CapytorioDirection; pipeStart: GridCoord } | null {
  const site = findNearestPlanetaryShorelineSite(engine, {
    centerGx,
    centerGz,
    maxRadius,
    liquidTerrains: MARSH_TERRAINS,
    reservedKeys: reserved,
  });
  if (site) {
    const outGx = site.pumpGx + CAPYTORIO_DIR_DX[site.pumpDir];
    const outGz = site.pumpGz + CAPYTORIO_DIR_DZ[site.pumpDir];
    if (
      !isSolidOreTile(site.pumpGx, site.pumpGz) &&
      canPlaceDryRect(engine, outGx, outGz, 1, 1, reserved, true) &&
      sampleCapytorioCliffAt(outGx, outGz) <= 0
    ) {
      return {
        pumpGx: site.pumpGx,
        pumpGz: site.pumpGz,
        pumpDir: site.pumpDir,
        pipeStart: { gx: outGx, gz: outGz },
      };
    }
  }

  const cx = Math.floor(centerGx);
  const cz = Math.floor(centerGz);
  const cardinals: ReadonlyArray<{ dx: number; dz: number; outDir: CapytorioDirection }> = [
    { dx: 0, dz: -1, outDir: 2 },
    { dx: 1, dz: 0, outDir: 3 },
    { dx: 0, dz: 1, outDir: 0 },
    { dx: -1, dz: 0, outDir: 1 },
  ];
  const isMarsh = (gx: number, gz: number): boolean => {
    const d = sampleCapytorioTerrainDetail(gx, gz);
    return (
      d.isWater ||
      (d.factorioTileName ? MARSH_TERRAINS.has(d.factorioTileName) : false) ||
      (d.liquidKind ? MARSH_TERRAINS.has(d.liquidKind) : false)
    );
  };

  for (let r = 1; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const dz of [-r, r]) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (isMarsh(gx, gz) || sampleCapytorioCliffAt(gx, gz) > 0) continue;
        if (!isRectAvailable(engine, reserved, gx, gz, 1, 1, true)) continue;
        for (let c = 0; c < cardinals.length; c++) {
          const step = cardinals[c];
          if (!isMarsh(gx + step.dx, gz + step.dz)) continue;
          const outGx = gx + CAPYTORIO_DIR_DX[step.outDir];
          const outGz = gz + CAPYTORIO_DIR_DZ[step.outDir];
          if (isMarsh(outGx, outGz) || sampleCapytorioCliffAt(outGx, outGz) > 0) continue;
          if (!isRectAvailable(engine, reserved, outGx, outGz, 1, 1, true)) continue;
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
        if (isMarsh(gx, gz) || sampleCapytorioCliffAt(gx, gz) > 0) continue;
        if (!isRectAvailable(engine, reserved, gx, gz, 1, 1, true)) continue;
        for (let c = 0; c < cardinals.length; c++) {
          const step = cardinals[c];
          if (!isMarsh(gx + step.dx, gz + step.dz)) continue;
          const outGx = gx + CAPYTORIO_DIR_DX[step.outDir];
          const outGz = gz + CAPYTORIO_DIR_DZ[step.outDir];
          if (isMarsh(outGx, outGz) || sampleCapytorioCliffAt(outGx, outGz) > 0) continue;
          if (!isRectAvailable(engine, reserved, outGx, outGz, 1, 1, true)) continue;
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
  return null;
}

function tryAdoptExistingSwampFactory(
  engine: CapytorioFactoryEngine
): SwampWorldTutorialPlan | null {
  const machines = engine.getMachineListReadonly();
  let sciBio: GridCoord | null = null;
  let hasPupBio = false;
  let hasTower = false;
  let heatExchangerPos: GridCoord | undefined;
  const steamTurbinePositions: GridCoord[] = [];
  const biochamberPositions: GridCoord[] = [];
  const agTowerPositions: GridCoord[] = [];

  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const v = m.variantItemId ?? '';
    if (v === 'biochamber') {
      biochamberPositions.push({ gx: m.gx, gz: m.gz });
      if (m.recipeId === 'agricultural_science_pack') {
        sciBio = { gx: m.gx, gz: m.gz };
      } else if (m.recipeId === 'swamp_pup') {
        hasPupBio = true;
      }
    } else if (v === 'heating_tower') {
      hasTower = true;
    } else if (v === 'heat_exchanger') {
      heatExchangerPos = { gx: m.gx, gz: m.gz };
    } else if (v === 'steam_turbine') {
      steamTurbinePositions.push({ gx: m.gx, gz: m.gz });
    } else if (v === 'agricultural_tower') {
      agTowerPositions.push({ gx: m.gx, gz: m.gz });
    }
  }

  if (!sciBio || !hasPupBio || !hasTower || agTowerPositions.length < 2) {
    return null;
  }

  let scienceChestPos: GridCoord | undefined;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.variantItemId !== 'steel_chest') continue;
    if ((m.outputBuffer.agricultural_science_pack ?? 0) > 0) {
      scienceChestPos = { gx: m.gx, gz: m.gz };
      break;
    }
  }
  if (!scienceChestPos) {
    for (let i = 0; i < machines.length; i++) {
      const m = machines[i];
      if (m.variantItemId !== 'steel_chest') continue;
      const dx = m.gx - sciBio.gx;
      const dz = m.gz - sciBio.gz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= 36 && d2 < bestDistSq) {
        bestDistSq = d2;
        scienceChestPos = { gx: m.gx, gz: m.gz };
      }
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
    scienceBiochamberPos: sciBio,
    heatExchangerPos,
    steamTurbinePositions,
    biochamberPositions,
    agTowerPositions,
  };
}

export function buildSwampWorldTutorialPlan(
  engine: CapytorioFactoryEngine
): SwampWorldTutorialPlan {
  const emptyFail = (blockedReason: string): SwampWorldTutorialPlan => ({
    ok: false,
    adopted: false,
    blockedReason,
    actions: [],
    batches: new Map(),
    inserterConfigs: [],
    circuitLinks: [],
    initialStocks: [],
    steamTurbinePositions: [],
    biochamberPositions: [],
    agTowerPositions: [],
  });

  if (engine.surfaceId !== 'swamp_world') {
    return emptyFail(
      `Swamp World tutorial requires surface 'swamp_world', active surface is '${engine.surfaceId}'.`
    );
  }

  const adopted = tryAdoptExistingSwampFactory(engine);
  if (adopted) return adopted;

  const reserved = new Set<string>();

  // 1. Locate marsh shoreline for water extraction
  const shoreProbe = findMarshShorelineWithDryOutput(engine, reserved, 0, 0, 140);
  if (!shoreProbe) {
    return emptyFail('Unable to locate a marsh water shoreline on Swamp World within 140 tiles.');
  }

  // 2. Find a clear 38x25 dry, cliff-free, stone-free pad biased slightly toward the marsh shore,
  //    preferring a 2-tile outward Biochamber expansion halo first and falling back to minimal
  //    conditional `landfill` when marsh lakes constrain dry land (protecting the offshore pump apron).
  const protectedMarshWater = new Set<string>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      protectedMarshWater.add(tileKey(shoreProbe.pumpGx + dx, shoreProbe.pumpGz + dz));
    }
  }
  const padLandfillTiles: GridCoord[] = [];
  const biasGx = Math.round(shoreProbe.pumpGx * 0.3 - SWAMP_PAD_W * 0.5);
  const biasGz = Math.round(shoreProbe.pumpGz * 0.3 - SWAMP_PAD_H * 0.5);
  const expandedPad = findClearDryBuildPad(
    engine,
    SWAMP_PAD_W + 4,
    SWAMP_PAD_H + 4,
    biasGx - 2,
    biasGz - 2,
    72,
    {
      avoidSolidOres: true,
      reservedKeys: reserved,
    }
  );
  let padOrigin: GridCoord | null = expandedPad
    ? { gx: expandedPad.gx + 2, gz: expandedPad.gz + 2 }
    : findClearDryBuildPad(engine, SWAMP_PAD_W, SWAMP_PAD_H, biasGx, biasGz, 88, {
        avoidSolidOres: true,
        reservedKeys: reserved,
      }) ??
      findClearDryBuildPad(
        engine,
        SWAMP_PAD_W,
        SWAMP_PAD_H,
        -Math.floor(SWAMP_PAD_W / 2),
        -Math.floor(SWAMP_PAD_H / 2),
        96,
        {
          avoidSolidOres: true,
          reservedKeys: reserved,
        }
      );
  if (!padOrigin) {
    const pavedPad = findClearBuildPadWithLandfill(
      engine,
      SWAMP_PAD_W,
      SWAMP_PAD_H,
      biasGx,
      biasGz,
      96,
      {
        avoidSolidOres: true,
        reservedKeys: reserved,
        maxLandfillTiles: 96,
        protectedWaterTiles: protectedMarshWater,
      }
    );
    if (pavedPad) {
      padOrigin = { gx: pavedPad.gx, gz: pavedPad.gz };
      for (let i = 0; i < pavedPad.paveTiles.length; i++) {
        padLandfillTiles.push(pavedPad.paveTiles[i]);
      }
    }
  }

  if (!padOrigin) {
    return emptyFail(
      `Unable to find a clear ${SWAMP_PAD_W}x${SWAMP_PAD_H} dry build pad on Swamp World.`
    );
  }

  const ox = padOrigin.gx;
  const oz = padOrigin.gz;
  reserveRect(reserved, ox, oz, SWAMP_PAD_W, SWAMP_PAD_H);

  // Re-find nearest marsh shoreline relative to the pad's west water intake `(ox, oz + 12)`
  const waterIntakeTarget: GridCoord = { gx: ox, gz: oz + 12 };
  const shore =
    findMarshShorelineWithDryOutput(
      engine,
      reserved,
      waterIntakeTarget.gx - 4,
      waterIntakeTarget.gz,
      150
    ) ?? shoreProbe;

  const routeReserved = new Set<string>(reserved);
  routeReserved.delete(tileKey(ox, oz + 12));
  routeReserved.delete(tileKey(shore.pipeStart.gx, shore.pipeStart.gz));
  let waterRoute = routePipeWithUndergrounds(
    engine,
    shore.pipeStart,
    waterIntakeTarget,
    routeReserved,
    6000,
    10,
    undefined,
    14,
    true,
    'water'
  );
  const marshPipeLandfillTiles: GridCoord[] = [];
  if (!waterRoute) {
    // Fallback: route straight across shallow marsh/wetlands with genuine `landfill` paving (avoids cliffs, solid ore & reserved pad!)
    const startKey = tileKey(shore.pipeStart.gx, shore.pipeStart.gz);
    const goalKey = tileKey(waterIntakeTarget.gx, waterIntakeTarget.gz);
    const open: Array<{ gx: number; gz: number; g: number; f: number }> = [
      {
        gx: shore.pipeStart.gx,
        gz: shore.pipeStart.gz,
        g: 0,
        f:
          Math.abs(waterIntakeTarget.gx - shore.pipeStart.gx) +
          Math.abs(waterIntakeTarget.gz - shore.pipeStart.gz),
      },
    ];
    const cameFrom = new Map<string, GridCoord>();
    const bestG = new Map<string, number>([[startKey, 0]]);
    const minGx = Math.min(shore.pipeStart.gx, waterIntakeTarget.gx) - 36;
    const maxGx = Math.max(shore.pipeStart.gx, waterIntakeTarget.gx) + 36;
    const minGz = Math.min(shore.pipeStart.gz, waterIntakeTarget.gz) - 36;
    const maxGz = Math.max(shore.pipeStart.gz, waterIntakeTarget.gz) + 36;
    const pumpWaterKey = tileKey(
      shore.pumpGx - CAPYTORIO_DIR_DX[shore.pumpDir],
      shore.pumpGz - CAPYTORIO_DIR_DZ[shore.pumpDir]
    );
    let foundPath: GridCoord[] | null = null;
    let exp = 0;
    while (open.length > 0 && exp < 32000) {
      exp++;
      let bi = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bi].f) bi = i;
      }
      const cur = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      const ck = tileKey(cur.gx, cur.gz);
      if (ck === goalKey) {
        const rev: GridCoord[] = [];
        let t: GridCoord | undefined = waterIntakeTarget;
        while (t) {
          rev.push(t);
          const tk = tileKey(t.gx, t.gz);
          if (tk === startKey) break;
          t = cameFrom.get(tk);
        }
        rev.reverse();
        foundPath = rev;
        break;
      }
      if (cur.g > (bestG.get(ck) ?? Infinity)) continue;
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + CAPYTORIO_DIR_DX[d];
        const nz = cur.gz + CAPYTORIO_DIR_DZ[d];
        if (nx < minGx || nx > maxGx || nz < minGz || nz > maxGz) continue;
        const nk = tileKey(nx, nz);
        if (nk === pumpWaterKey) continue;
        if (
          nk !== goalKey &&
          (routeReserved.has(nk) ||
            isSolidOreTile(nx, nz) ||
            sampleCapytorioCliffAt(nx, nz) > 0 ||
            engine.getMachineAt(nx, nz))
        ) {
          continue;
        }
        const td = sampleCapytorioTerrainDetail(nx, nz);
        const stepCost = td.isWater || isCapytorioWaterTerrain(td.type) ? 1.8 : 1.0;
        const ng = cur.g + stepCost;
        if (ng < (bestG.get(nk) ?? Infinity)) {
          bestG.set(nk, ng);
          cameFrom.set(nk, { gx: cur.gx, gz: cur.gz });
          open.push({
            gx: nx,
            gz: nz,
            g: ng,
            f: ng + Math.abs(waterIntakeTarget.gx - nx) + Math.abs(waterIntakeTarget.gz - nz),
          });
        }
      }
    }
    if (!foundPath) {
      return emptyFail(
        `Unable to route marsh water pipe from (${shore.pumpGx},${shore.pumpGz}) to Heat exchanger intake (${waterIntakeTarget.gx},${waterIntakeTarget.gz}).`
      );
    }
    const rawMarshFill: GridCoord[] = [];
    for (let i = 0; i < foundPath.length; i++) {
      const p = foundPath[i];
      const td = sampleCapytorioTerrainDetail(p.gx, p.gz);
      if (td.isWater || isCapytorioWaterTerrain(td.type)) {
        rawMarshFill.push(p);
      }
    }
    const compactedMarsh = compactStraightPipeRunWithUndergrounds(
      engine,
      { path: foundPath, tunnels: [], landfillTiles: rawMarshFill },
      routeReserved,
      10,
      'water'
    );
    waterRoute = compactedMarsh;
    if (compactedMarsh.landfillTiles) {
      for (let i = 0; i < compactedMarsh.landfillTiles.length; i++) {
        marshPipeLandfillTiles.push(compactedMarsh.landfillTiles[i]);
      }
    }
  }
  reservePipeTunnelSpans(reserved, waterRoute.tunnels);
  for (let i = 0; i < waterRoute.path.length; i++) {
    reserved.add(tileKey(waterRoute.path[i].gx, waterRoute.path[i].gz));
  }
  reserved.add(tileKey(shore.pumpGx, shore.pumpGz));

  const batches = new Map<string, PlannedMachineBuild[]>();
  const inserterConfigs: SwampInserterConfigSpec[] = [];
  const circuitLinks: SwampCircuitLinkSpec[] = [];
  const initialStocks: SwampInitialStockSpec[] = [];
  const actions: PlanetTutorialStepAction[] = [];

  const addInsCfg = (
    gx: number,
    gz: number,
    filters: CapytorioItemId[],
    spoilPriority?: 'none' | 'spoiled_first' | 'freshest_first'
  ): void => {
    inserterConfigs.push({
      gx,
      gz,
      filterMode: 'whitelist',
      filters,
      spoilPriority,
    });
  };

  // ---------------------------------------------------------------------------
  // Phase 0: Marsh Water, Substations, 50% Solar Bootstrap & Heating Tower Power
  // ---------------------------------------------------------------------------
  const powerBatch: PlannedMachineBuild[] = [];
  // 5 Substations forming 1 connected grid covering 100% of the 38x25 pad (including ox+15 spoilage purger!)
  powerBatch.push(buildMachine('pole', 'substation', ox + 6, oz + 4, 0));
  powerBatch.push(buildMachine('pole', 'substation', ox + 0, oz + 18, 0));
  powerBatch.push(buildMachine('pole', 'substation', ox + 16, oz + 17, 0));
  powerBatch.push(buildMachine('pole', 'substation', ox + 25, oz + 8, 0));
  powerBatch.push(buildMachine('pole', 'substation', ox + 34, oz + 17, 0));

  // 18 Solar panels (0.54 MW at 50% Swamp World solar) for cold-start during thermal warm-up
  for (let i = 0; i < 12; i++) {
    powerBatch.push(buildMachine('generator', 'solar_panel', ox + 1 + i * 3, oz + 22, 0));
  }
  for (let i = 0; i < 3; i++) {
    powerBatch.push(buildMachine('generator', 'solar_panel', ox + 27 + i * 3, oz + 1, 0));
    powerBatch.push(buildMachine('generator', 'solar_panel', ox + 27 + i * 3, oz + 4, 0));
  }

  // Marsh offshore pump + routed water pipe to heat_exchanger intake (ox, oz + 12)
  powerBatch.push(buildMachine('drill', 'offshore_pump', shore.pumpGx, shore.pumpGz, shore.pumpDir));
  appendPipeSegmentBuilds(waterRoute.path, waterRoute.tunnels, powerBatch);

  // Steam turbines (11.64 MW) + Heat exchanger (10 MW) + single Heat pipe + Power Boiler Heating Tower
  const steamTurbinePositions: GridCoord[] = [
    { gx: ox + 1, gz: oz + 1 },
    { gx: ox + 1, gz: oz + 6 },
  ];
  const heatExchangerPos: GridCoord = { gx: ox + 1, gz: oz + 11 };
  powerBatch.push(buildMachine('generator', 'steam_turbine', ox + 1, oz + 1, 0));
  powerBatch.push(buildMachine('generator', 'steam_turbine', ox + 1, oz + 6, 0));
  powerBatch.push(buildMachine('boiler', 'heat_exchanger', ox + 1, oz + 11, 0));
  powerBatch.push(buildMachine('pipe', 'heat_pipe', ox + 2, oz + 13, 0));
  powerBatch.push(buildMachine('generator', 'heating_tower', ox + 1, oz + 14, 0)); // Power Boiler
  powerBatch.push(buildMachine('inserter', 'fast_inserter', ox + 2, oz + 17, 0)); // Chest -> Power Boiler
  powerBatch.push(buildMachine('chest', 'steel_chest', ox + 2, oz + 18, 0)); // Rocket Fuel Chest
  powerBatch.push(buildMachine('inserter', 'fast_inserter', ox + 2, oz + 19, 0)); // Rocket Fuel Belt -> Chest
  addInsCfg(ox + 2, oz + 19, ['rocket_fuel']);

  // Separate Spoilage Incinerator Heating Tower (1-tile gap at x=4 so it never steals Boiler warm-up heat)
  powerBatch.push(buildMachine('generator', 'heating_tower', ox + 5, oz + 14, 0)); // Spoilage Incinerator
  powerBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 6, oz + 17, 0)); // Spoilage Hub -> Incinerator
  addInsCfg(ox + 6, oz + 17, ['spoilage']);
  powerBatch.push(buildMachine('chest', 'steel_chest', ox + 6, oz + 18, 0)); // Spoilage Hub Chest
  powerBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 5, oz + 18, 1)); // West Spoilage Belt -> Hub
  addInsCfg(ox + 5, oz + 18, ['spoilage']);
  powerBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 6, oz + 19, 0)); // South Spoilage Belt -> Hub
  addInsCfg(ox + 6, oz + 19, ['spoilage']);

  // Circuit-gate Spoilage Incinerator inserter to `spoilage > 260` so electric bootstrap always retains >= 26 nutrients reserve
  circuitLinks.push({
    sourceGx: ox + 6,
    sourceGz: oz + 18,
    targetGx: ox + 6,
    targetGz: oz + 17,
    signal: 'spoilage',
    comparator: '>',
    constant: 260,
  });

  // Pad internal water manifold from heat_exchanger East port (ox+3, oz+12) to Biochambers:
  // ptg (4,12)->(7,12) -> corner (8,12) -> ptg (8,13)->(8,15) -> corner (8,16) ->
  // ptg (9,16)->(17,16) [span 8] -> (18,16)->(18,17) -> ptg (19,17)->(25,17) [span 6] ->
  // (26,17)->(26,16) [swamp_pup] -> (25,16)->(24,16) [rocket_fuel]
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 4, oz + 12, 1));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 7, oz + 12, 3));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 8, oz + 12, 0));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 8, oz + 13, 2));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 8, oz + 15, 0));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 8, oz + 16, 0));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 9, oz + 16, 1));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 17, oz + 16, 3));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 18, oz + 16, 0));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 18, oz + 17, 0));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 19, oz + 17, 1));
  powerBatch.push(buildMachine('pipe', 'pipe_to_ground', ox + 25, oz + 17, 3));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 26, oz + 17, 0));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 26, oz + 16, 0));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 25, oz + 16, 0));
  powerBatch.push(buildMachine('pipe', 'pipe', ox + 24, oz + 16, 0));

  // Initial thermal & spoilage reserve stock (one-time build setup)
  initialStocks.push({ gx: ox + 2, gz: oz + 18, buffer: 'output', items: { rocket_fuel: 30 } });
  initialStocks.push({ gx: ox + 6, gz: oz + 18, buffer: 'output', items: { spoilage: 340 } });

  batches.set('swamp_power_and_water', powerBatch);
  actions.push({
    kind: 'seed_imports',
    phaseIndex: 0,
    label: 'Stage Swamp World starter seeds, Swamp pups & fuel',
    thought:
      'Starter Yuzu/Lotus seeds, 4 Swamp pups, and initial Rocket fuel kick off the self-sustaining bio-economy.',
    gx: ox + 6,
    gz: oz + 18,
    importItems: {
      yuzu_melon_seed: 20,
      lotus_nut_seed: 20,
      swamp_pup: 4,
      spoilage: 160,
      yuzu_melon: 30,
      lotus_nut: 30,
      rocket_fuel: 24,
    },
  });
  const allSwampLandfillTiles: GridCoord[] = [];
  const seenSwampFill = new Set<string>();
  for (const ft of [...padLandfillTiles, ...marshPipeLandfillTiles]) {
    const fk = tileKey(ft.gx, ft.gz);
    if (seenSwampFill.has(fk)) continue;
    seenSwampFill.add(fk);
    allSwampLandfillTiles.push(ft);
  }
  for (let i = 0; i < allSwampLandfillTiles.length; i++) {
    actions.push({
      kind: 'place_overlay',
      phaseIndex: 0,
      label: 'Lay Landfill across marsh channel for pad & water line',
      thought: 'Landfill bridges shallow Swamp World wetlands so our pad and marsh water pipe stay clear and ore-free.',
      gx: allSwampLandfillTiles[i].gx,
      gz: allSwampLandfillTiles[i].gz,
      overlayTileId: 'landfill',
    });
  }
  actions.push({
    kind: 'custom',
    phaseIndex: 0,
    label: 'Build Marsh water line, 50% Solar bootstrap & twin Heating towers',
    thought:
      'A dedicated Power Boiler warms the Heat exchanger to 500 C for 11.6 MW Steam turbines, while a circuit-gated Spoilage Incinerator burns excess spoilage above 260.',
    gx: ox + 2,
    gz: oz + 14,
    customTag: 'swamp_power_and_water',
  });

  // ---------------------------------------------------------------------------
  // Phase 1: Artificial Soil Overlays, 4x Agricultural Towers & Closed Seed Loops
  // ---------------------------------------------------------------------------
  for (let lx = 8; lx <= 14; lx++) {
    for (let lz = 2; lz <= 4; lz++) {
      actions.push({
        kind: 'place_overlay',
        phaseIndex: 1,
        label: 'Lay Artificial yuzu soil orchard plots',
        thought:
          'Artificial yuzu soil guarantees fertile Yuzu melon plots beneath our Agricultural towers.',
        gx: ox + lx,
        gz: oz + lz,
        overlayTileId: 'artificial_yuzu_soil',
      });
    }
  }
  for (let lx = 18; lx <= 24; lx++) {
    for (let lz = 2; lz <= 4; lz++) {
      actions.push({
        kind: 'place_overlay',
        phaseIndex: 1,
        label: 'Lay Artificial lotus soil orchard plots',
        thought:
          'Artificial lotus soil guarantees fertile Lotus nut plots for Jelly and Bio-nectar production.',
        gx: ox + lx,
        gz: oz + lz,
        overlayTileId: 'artificial_lotus_soil',
      });
    }
  }

  const orchardBatch: PlannedMachineBuild[] = [];
  const agTowerPositions: GridCoord[] = [
    { gx: ox + 8, gz: oz + 2 },
    { gx: ox + 12, gz: oz + 2 },
    { gx: ox + 18, gz: oz + 2 },
    { gx: ox + 22, gz: oz + 2 },
  ];
  const biochamberPositions: GridCoord[] = [];

  // North Spoilage Purge Belt (z=0, x=26..5 West) + West Spoilage Return Belt (x=4, z=0..18 South)
  for (let lx = 26; lx >= 5; lx--) {
    orchardBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 0, 3));
  }
  for (let lz = 0; lz <= 10; lz++) {
    orchardBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 4, oz + lz, 2));
  }
  orchardBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 4, oz + 11, 2));
  orchardBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 4, oz + 13, 2));
  for (let lz = 14; lz <= 18; lz++) {
    orchardBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 4, oz + lz, 2));
  }

  // 4x Agricultural Towers + spoilage purgers + direct fruit/seed inserters + 4x Fruit Biochambers
  const yuzuPairs = [8, 12];
  for (let i = 0; i < yuzuPairs.length; i++) {
    const lx = yuzuPairs[i];
    orchardBatch.push(buildMachine('assembler', 'agricultural_tower', ox + lx, oz + 2, 0));
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 1, oz + 1, 0));
    addInsCfg(ox + lx + 1, oz + 1, ['spoilage']);
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 1, oz + 5, 2));
    addInsCfg(ox + lx + 1, oz + 5, ['yuzu_melon']);
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 2, oz + 5, 0));
    addInsCfg(ox + lx + 2, oz + 5, ['yuzu_melon_seed']);
    orchardBatch.push(
      buildMachine('assembler', 'biochamber', ox + lx, oz + 6, 0, 'yuzu_melon_processing')
    );
    biochamberPositions.push({ gx: ox + lx, gz: oz + 6 });
    initialStocks.push({
      gx: ox + lx,
      gz: oz + 2,
      buffer: 'input',
      items: { yuzu_melon_seed: 10 },
    });
    initialStocks.push({
      gx: ox + lx,
      gz: oz + 2,
      buffer: 'output',
      items: { yuzu_melon: 15 },
    });
  }

  const lotusPairs = [18, 22];
  for (let i = 0; i < lotusPairs.length; i++) {
    const lx = lotusPairs[i];
    orchardBatch.push(buildMachine('assembler', 'agricultural_tower', ox + lx, oz + 2, 0));
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 1, oz + 1, 0));
    addInsCfg(ox + lx + 1, oz + 1, ['spoilage']);
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 1, oz + 5, 2));
    addInsCfg(ox + lx + 1, oz + 5, ['lotus_nut']);
    orchardBatch.push(buildMachine('inserter', 'fast_inserter', ox + lx + 2, oz + 5, 0));
    addInsCfg(ox + lx + 2, oz + 5, ['lotus_nut_seed']);
    orchardBatch.push(
      buildMachine('assembler', 'biochamber', ox + lx, oz + 6, 0, 'lotus_nut_processing')
    );
    biochamberPositions.push({ gx: ox + lx, gz: oz + 6 });
    initialStocks.push({
      gx: ox + lx,
      gz: oz + 2,
      buffer: 'input',
      items: { lotus_nut_seed: 10 },
    });
    initialStocks.push({
      gx: ox + lx,
      gz: oz + 2,
      buffer: 'output',
      items: { lotus_nut: 15 },
    });
  }

  batches.set('swamp_orchards_and_fruit', orchardBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 1,
    label: 'Build Yuzu & Lotus Agricultural towers, closed seed loops & Fruit Biochambers',
    thought:
      'Biochamber +50% productivity turns every 50 harvested fruit into 1.50 seeds on average, keeping all 4 orchards permanently self-seeding.',
    gx: ox + 14,
    gz: oz + 4,
    customTag: 'swamp_orchards_and_fruit',
  });

  // ---------------------------------------------------------------------------
  // Phase 2: Spoilage Bootstrap, Mash Nutrient Amplifier, Bio-Nectar & Rocket Fuel
  // ---------------------------------------------------------------------------
  const bioCoreBatch: PlannedMachineBuild[] = [];

  // Mash Belt (z=10, x=8..15 East) & Jelly Belt (z=10, x=24..16 West)
  for (let lx = 8; lx <= 15; lx++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 10, 1));
  }
  for (let lx = 24; lx >= 16; lx--) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 10, 3));
  }
  // Dedicated Center Spoilage Belt (x=16, z=8..1 North -> North Spoilage Belt (16,0))
  // plus tail drains from Mash (15,10) & Jelly (16,10) and direct non-blocking purgers from all 4 Fruit Biochambers!
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 15, oz + 9, 0));
  addInsCfg(ox + 15, oz + 9, ['spoilage']);
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 15, oz + 8, 1));
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 16, oz + 9, 0));
  addInsCfg(ox + 16, oz + 9, ['spoilage']);
  for (let lz = 8; lz >= 1; lz--) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 16, oz + lz, 0));
  }
  // Yuzu #1 dedicated spoilage purge West -> West Spoilage Belt (4,7)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 7, oz + 7, 3));
  addInsCfg(ox + 7, oz + 7, ['spoilage']);
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 6, oz + 7, 3));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 5, oz + 7, 3));
  // Yuzu #2 dedicated spoilage purge East -> Center Spoilage Belt (16,6) (uncontested with Lotus #3 at (16,7)!)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 15, oz + 6, 1));
  addInsCfg(ox + 15, oz + 6, ['spoilage']);
  // Lotus #3 dedicated spoilage purge West -> Center Spoilage Belt (16,7)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 17, oz + 7, 3));
  addInsCfg(ox + 17, oz + 7, ['spoilage']);
  // Lotus #4 dedicated spoilage purge East -> (26,7..1) North -> North Spoilage Belt (26,0)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 25, oz + 7, 1));
  addInsCfg(ox + 25, oz + 7, ['spoilage']);
  for (let lz = 7; lz >= 1; lz--) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 26, oz + lz, 0));
  }

  // Row 3 Fruit Biochamber output + nutrient fuel inserters (z=9)
  // Yuzu #1 (8..10, 6..8): mash at (8,9), nutrient fuel at (9,9) picking splitter left lane (9,11)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 8, oz + 9, 2));
  addInsCfg(ox + 8, oz + 9, ['yuzu_mash']);
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 9, oz + 9, 0));
  addInsCfg(ox + 9, oz + 9, ['nutrients']);

  // Yuzu #2 (12..14, 6..8): nutrient fuel at (12,9), mash at (13,9)
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 12, oz + 9, 0));
  addInsCfg(ox + 12, oz + 9, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 13, oz + 9, 2));
  addInsCfg(ox + 13, oz + 9, ['yuzu_mash']);

  // Lotus #3 (18..20, 6..8): nutrient fuel at (18,9), jelly at (19,9)
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 18, oz + 9, 0));
  addInsCfg(ox + 18, oz + 9, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 19, oz + 9, 2));
  addInsCfg(ox + 19, oz + 9, ['lotus_jelly']);

  // Lotus #4 (22..24, 6..8): nutrient fuel at (22,9), jelly at (23,9)
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 22, oz + 9, 0));
  addInsCfg(ox + 22, oz + 9, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 23, oz + 9, 2));
  addInsCfg(ox + 23, oz + 9, ['lotus_jelly']);

  // Shared Nutrient Distribution Belt:
  // `(ox+9, oz+11)` dead-end pocket for Yuzu #1 (splitter left output); `(ox+10..34, oz+11)` East (splitter right output)!
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 9, oz + 11, 3));
  for (let lx = 10; lx <= 34; lx++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 11, 1));
  }
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 35, oz + 11, 1));
  addInsCfg(ox + 35, oz + 11, ['spoilage']);
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 36, oz + 11, 1));
  for (let lz = 11; lz <= 20; lz++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 37, oz + lz, 2));
  }
  // South Spoilage Purge Belt (z=20, x=36..6 West)
  for (let lx = 36; lx >= 6; lx--) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 20, 3));
  }

  // Non-Circular Electric Bootstrap Assembling Machine 3 (`nutrients_from_spoilage`, 0 nutrients required!)
  bioCoreBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 7, oz + 18, 1)); // Spoilage Hub -> AM3
  addInsCfg(ox + 7, oz + 18, ['spoilage']);
  bioCoreBatch.push(
    buildMachine('assembler', 'assembling_machine_3', ox + 8, oz + 17, 0, 'nutrients_from_spoilage')
  );
  // 50/50 Splitter at `(ox+9, oz+12)` (dir=0 North, 2x1: x=9..10) sends Nutrient #1 to Yuzu #1 `(9,11)`
  // and Nutrient #2 to `nutrients_from_yuzu_mash` `(10..12,11)` -> total 2 bootstrap nutrients (20 spoilage)
  // ignite the entire factory, and `nutrients_from_yuzu_mash` loops back into `(9,14)->(9,13)` to auto-halt AM3!
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 9, oz + 15, 0));
  addInsCfg(ox + 9, oz + 15, ['nutrients']);
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 9, oz + 14, 0));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 9, oz + 13, 0));
  bioCoreBatch.push(buildMachine('splitter', 'fast_splitter', ox + 9, oz + 12, 0));

  // Biochamber #5: `nutrients_from_yuzu_mash` Bootstrap Amplifier (11..13, 13..15)
  bioCoreBatch.push(
    buildMachine('assembler', 'biochamber', ox + 11, oz + 13, 0, 'nutrients_from_yuzu_mash')
  );
  biochamberPositions.push({ gx: ox + 11, gz: oz + 13 });
  bioCoreBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 10, oz + 14, 3)); // 4.5/s nutrients -> (9,14) saturates splitter & halts AM3!
  addInsCfg(ox + 10, oz + 14, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 11, oz + 12, 2)); // self-fuel FIRST on splitter right lane (11,11)
  addInsCfg(ox + 11, oz + 12, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 12, oz + 12, 2)); // mash (12,10)
  addInsCfg(ox + 12, oz + 12, ['yuzu_mash']);
  // Spoilage purge -> South Spoilage Belt (11,20)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 11, oz + 16, 2));
  addInsCfg(ox + 11, oz + 16, ['spoilage']);
  for (let lz = 17; lz <= 19; lz++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 11, oz + lz, 2));
  }

  // Biochamber #6: `bio_nectar` (14..16, 13..15)
  bioCoreBatch.push(
    buildMachine('assembler', 'biochamber', ox + 14, oz + 13, 0, 'bio_nectar')
  );
  biochamberPositions.push({ gx: ox + 14, gz: oz + 13 });
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 14, oz + 12, 2)); // mash (14,10)
  addInsCfg(ox + 14, oz + 12, ['yuzu_mash']);
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 15, oz + 12, 2)); // nutrients (15,11)
  addInsCfg(ox + 15, oz + 12, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 16, oz + 12, 2)); // jelly (16,10)
  addInsCfg(ox + 16, oz + 12, ['lotus_jelly']);
  // Bio-nectar spoilage purge (14,16) -> (14,17..19) -> South Spoilage Belt (14,20)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 14, oz + 16, 2));
  addInsCfg(ox + 14, oz + 16, ['spoilage']);
  for (let lz = 17; lz <= 19; lz++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 14, oz + lz, 2));
  }
  // Bio-nectar feed South -> East along z=19 to `rocket_fuel_from_lotus_jelly` (22,13) & Science (32,13)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 15, oz + 16, 2));
  addInsCfg(ox + 15, oz + 16, ['bio_nectar']);
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 15, oz + 17, 2));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 15, oz + 18, 2));
  for (let lx = 15; lx <= 18; lx++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 19, 1));
  }
  // Jump over `nutrients_from_bio_nectar` spoilage chute at (20,19)
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 19, oz + 19, 1));
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 21, oz + 19, 1));
  // Step North to z=18 at x=22 so `rocket_fuel_from_lotus_jelly` picks via long_handed_inserter (22,16)
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 22, oz + 19, 0));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 22, oz + 18, 1));
  // Jump over rocket_fuel output (23,18) & step cleanly into (26,18) turning South to (26,19)
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 23, oz + 18, 1));
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 25, oz + 18, 1));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 26, oz + 18, 2));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 26, oz + 19, 1));
  // Jump over `swamp_pup` spoilage chute at (28,19)
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 27, oz + 19, 1));
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 29, oz + 19, 1));
  for (let lx = 30; lx <= 31; lx++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 19, 1));
  }
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 32, oz + 19, 0));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 32, oz + 18, 0));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 32, oz + 17, 0));

  // Direct bio_nectar East -> `nutrients_from_bio_nectar` (18..20, 13..15) for instant 60/s nutrient flood!
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 17, oz + 14, 1));
  addInsCfg(ox + 17, oz + 14, ['bio_nectar']);

  // Biochamber #7: `nutrients_from_bio_nectar` High-Output Supply (18..20, 13..15)
  bioCoreBatch.push(
    buildMachine('assembler', 'biochamber', ox + 18, oz + 13, 0, 'nutrients_from_bio_nectar')
  );
  biochamberPositions.push({ gx: ox + 18, gz: oz + 13 });
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 18, oz + 12, 2)); // fuel from (18,11)
  addInsCfg(ox + 18, oz + 12, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 19, oz + 12, 0)); // 60/s nutrients -> (19,11)
  addInsCfg(ox + 19, oz + 12, ['nutrients']);
  // Spoilage purge -> (20,17..19) -> South Spoilage Belt (20,20)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 20, oz + 16, 2));
  addInsCfg(ox + 20, oz + 16, ['spoilage']);
  for (let lz = 17; lz <= 19; lz++) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 20, oz + lz, 2));
  }

  // Biochamber #8: `rocket_fuel_from_lotus_jelly` (22..24, 13..15, dir=0, water connected at (24,16))
  bioCoreBatch.push(
    buildMachine('assembler', 'biochamber', ox + 22, oz + 13, 0, 'rocket_fuel_from_lotus_jelly')
  );
  biochamberPositions.push({ gx: ox + 22, gz: oz + 13 });
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 22, oz + 12, 2)); // nutrients (22,11)
  addInsCfg(ox + 22, oz + 12, ['nutrients']);
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 23, oz + 12, 2)); // jelly (23,10)
  addInsCfg(ox + 23, oz + 12, ['lotus_jelly']);
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 24, oz + 12, 0)); // spoilage -> Jelly Belt (24,10) -> purged at (16,9)
  addInsCfg(ox + 24, oz + 12, ['spoilage']);
  // Bio-nectar in from (22,18) via long_handed_inserter (22,16)
  bioCoreBatch.push(buildMachine('inserter', 'long_handed_inserter', ox + 22, oz + 16, 0));
  addInsCfg(ox + 22, oz + 16, ['bio_nectar']);
  // Rocket fuel out -> underground (23,17)->(23,21) -> Rocket Fuel Belt z=21 West to (2,21)->(2,20)
  bioCoreBatch.push(buildMachine('inserter', 'fast_inserter', ox + 23, oz + 16, 2));
  addInsCfg(ox + 23, oz + 16, ['rocket_fuel']);
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 23, oz + 17, 2));
  bioCoreBatch.push(buildMachine('tunnel', 'fast_underground_belt', ox + 23, oz + 21, 2));
  for (let lx = 22; lx >= 3; lx--) {
    bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + lx, oz + 21, 3));
  }
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 2, oz + 21, 0));
  bioCoreBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 2, oz + 20, 0));

  batches.set('swamp_bio_core', bioCoreBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 2,
    label: 'Build Spoilage nutrient bootstrap, Bio-nectar core & Rocket fuel loop',
    thought:
      'Electric Nutrients-from-spoilage + Yuzu-mash nutrient amplification guarantee instant recovery from zero nutrients, while Bio-nectar floods 60 nutrients/s for Swamp pup breeding.',
    gx: ox + 15,
    gz: oz + 14,
    customTag: 'swamp_bio_core',
  });

  // ---------------------------------------------------------------------------
  // Phase 3: Closed-Loop Swamp Pup Breeder & Fresh Agricultural Science Pack
  // ---------------------------------------------------------------------------
  const scienceBatch: PlannedMachineBuild[] = [];

  // Biochamber #9: `swamp_pup` Breeder (26..28, 13..15, dir=0, water connected at (26,16))
  scienceBatch.push(buildMachine('assembler', 'biochamber', ox + 26, oz + 13, 0, 'swamp_pup'));
  biochamberPositions.push({ gx: ox + 26, gz: oz + 13 });
  // Twin bulk_inserters for 4.25/s nutrient demand (30 nutrients/7.5s + 0.25/s fuel)
  scienceBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 26, oz + 12, 2));
  addInsCfg(ox + 26, oz + 12, ['nutrients']);
  scienceBatch.push(buildMachine('inserter', 'bulk_inserter', ox + 27, oz + 12, 2));
  addInsCfg(ox + 27, oz + 12, ['nutrients']);
  // Spoilage purge -> South Spoilage Belt (28,20)
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 28, oz + 16, 2));
  addInsCfg(ox + 28, oz + 16, ['spoilage']);
  for (let lz = 17; lz <= 19; lz++) {
    scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 28, oz + lz, 2));
  }

  // Pup Relay Chest (30,15) with unconditional self-seeding, breeder cap < 6, and science guard > 1
  scienceBatch.push(buildMachine('chest', 'steel_chest', ox + 30, oz + 15, 0));
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 29, oz + 15, 1)); // Breeder -> Relay Chest
  addInsCfg(ox + 29, oz + 15, ['swamp_pup']);
  // Unconditional self-seed loop: Relay Chest (30,15) -> (30,14) N -> belt (30,13) W -> (29,13) W -> Breeder (28,13)
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 30, oz + 14, 0));
  addInsCfg(ox + 30, oz + 14, ['swamp_pup']);
  scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 30, oz + 13, 3));
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 29, oz + 13, 3));
  addInsCfg(ox + 29, oz + 13, ['swamp_pup']);
  // Circuit-guarded Science feed (`swamp_pup > 1`, `spoiled_first` so pups never sit long enough to hatch!)
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 31, oz + 15, 1));
  addInsCfg(ox + 31, oz + 15, ['swamp_pup'], 'spoiled_first');
  // Spoilage purge on Pup Relay Chest -> (30,17) W -> (29,17) W -> (28,17) spoilage chute
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 30, oz + 16, 2));
  addInsCfg(ox + 30, oz + 16, ['spoilage']);
  scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 30, oz + 17, 3));
  scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 29, oz + 17, 3));

  circuitLinks.push({
    sourceGx: ox + 30,
    sourceGz: oz + 15,
    targetGx: ox + 26,
    targetGz: oz + 13,
    signal: 'swamp_pup',
    comparator: '<',
    constant: 6,
  });
  circuitLinks.push({
    sourceGx: ox + 30,
    sourceGz: oz + 15,
    targetGx: ox + 31,
    targetGz: oz + 15,
    signal: 'swamp_pup',
    comparator: '>',
    constant: 1,
  });
  initialStocks.push({ gx: ox + 30, gz: oz + 15, buffer: 'output', items: { swamp_pup: 4 } });

  // Biochamber #10: `agricultural_science_pack` (32..34, 13..15)
  const scienceBiochamberPos: GridCoord = { gx: ox + 32, gz: oz + 13 };
  const scienceChestPos: GridCoord = { gx: ox + 36, gz: oz + 14 };
  scienceBatch.push(
    buildMachine('assembler', 'biochamber', ox + 32, oz + 13, 0, 'agricultural_science_pack')
  );
  biochamberPositions.push(scienceBiochamberPos);
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 32, oz + 12, 2)); // nutrients (32,11)
  addInsCfg(ox + 32, oz + 12, ['nutrients']);
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 32, oz + 16, 0)); // bio_nectar (32,17)
  addInsCfg(ox + 32, oz + 16, ['bio_nectar']);
  // Science Biochamber spoilage purge -> (33,17..19) -> South Spoilage Belt (33,20)
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 33, oz + 16, 2));
  addInsCfg(ox + 33, oz + 16, ['spoilage']);
  for (let lz = 17; lz <= 19; lz++) {
    scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 33, oz + lz, 2));
  }
  // Science Output -> Science Chest (36,14) via Swamp-unlocked Stack Inserter + spoilage purge -> East Spoilage Return Belt (37,16)
  scienceBatch.push(buildMachine('inserter', 'stack_inserter', ox + 35, oz + 14, 1));
  addInsCfg(ox + 35, oz + 14, ['agricultural_science_pack']);
  scienceBatch.push(buildMachine('chest', 'steel_chest', ox + 36, oz + 14, 0));
  scienceBatch.push(buildMachine('inserter', 'fast_inserter', ox + 36, oz + 15, 2));
  addInsCfg(ox + 36, oz + 15, ['spoilage']);
  scienceBatch.push(buildMachine('belt', 'fast_transport_belt', ox + 36, oz + 16, 1));

  batches.set('swamp_pup_and_science', scienceBatch);
  actions.push({
    kind: 'custom',
    phaseIndex: 3,
    label: 'Build circuit-guarded Swamp pup breeder & Agricultural science Biochamber',
    thought:
      'Swamp pups self-seed unconditionally while surplus pups (> 1) flow spoiled-first into Agricultural science packs via a Stack Inserter — ship packs home to a Capys World Biolab for 50% science drain!',
    gx: scienceBiochamberPos.gx,
    gz: scienceBiochamberPos.gz,
    customTag: 'swamp_pup_and_science',
  });

  // Compact Export Rocket Silo east of scienceChestPos (ox+36, oz+14) fed via long_handed_inserter over the East Spoilage Return Belt
  const hasExistingSwampSilo = engine
    .getMachineListReadonly()
    .some((m) => m.variantItemId === 'rocket_silo');
  if (!hasExistingSwampSilo) {
    const canPlaceOrLandfillRect = (
      gx: number,
      gz: number,
      w: number,
      h: number,
      outFill: GridCoord[]
    ): boolean => {
      for (let dx = 0; dx < w; dx++) {
        for (let dz = 0; dz < h; dz++) {
          const tx = gx + dx;
          const tz = gz + dz;
          if (reserved.has(tileKey(tx, tz))) return false;
          if (engine.getMachineAt(tx, tz)) return false;
          if (sampleCapytorioCliffAt(tx, tz) > 0) return false;
          if (isSolidOreTile(tx, tz)) return false;
          // Protect shoreline offshore pump 3x3 halo from landfill
          if (Math.abs(tx - shore.pumpGx) <= 2 && Math.abs(tz - shore.pumpGz) <= 2) return false;
          const det = sampleCapytorioTerrainDetail(tx, tz);
          const isWater = det.isWater || isCapytorioWaterTerrain(det.type);
          if (isWater) {
            outFill.push({ gx: tx, gz: tz });
          }
        }
      }
      return true;
    };

    const siloLandfill: GridCoord[] = [];
    const exportSiloBuilds: PlannedMachineBuild[] = [];
    const directSiloGx = ox + 39;
    const directSiloGz = oz + 10;
    const directInsGx = ox + 38;
    const directInsGz = oz + 14;
    const directSubGx = ox + 38;
    const directSubGz = oz + 19;
    if (
      canPlaceOrLandfillRect(directSiloGx, directSiloGz, 9, 9, siloLandfill) &&
      canPlaceOrLandfillRect(directInsGx, directInsGz, 1, 1, siloLandfill) &&
      canPlaceOrLandfillRect(directSubGx, directSubGz, 2, 2, siloLandfill)
    ) {
      reserveRect(reserved, directSiloGx, directSiloGz, 9, 9);
      reserveRect(reserved, directInsGx, directInsGz, 1, 1);
      reserveRect(reserved, directSubGx, directSubGz, 2, 2);
      exportSiloBuilds.push(
        buildMachine('assembler', 'rocket_silo', directSiloGx, directSiloGz, 0, 'rocket_part'),
        buildMachine('inserter', 'long_handed_inserter', directInsGx, directInsGz, 1),
        buildMachine('pole', 'substation', directSubGx, directSubGz, 0)
      );
      addInsCfg(directInsGx, directInsGz, ['agricultural_science_pack']);
    } else {
      // Multi-seed fallback if cliffs, ore, or offshore pump halo occupy the direct east slot
      const fallbackSlots: ReadonlyArray<{ sx: number; sz: number; subX: number; subZ: number }> = [
        { sx: ox + 39, sz: oz + 0, subX: ox + 38, subZ: oz + 9 },
        { sx: ox + 39, sz: oz + 18, subX: ox + 38, subZ: oz + 16 },
        { sx: ox + 26, sz: oz - 10, subX: ox + 26, subZ: oz - 1 },
        { sx: ox + 14, sz: oz - 10, subX: ox + 14, subZ: oz - 1 },
        { sx: ox - 11, sz: oz + 8, subX: ox - 2, subZ: oz + 8 },
      ];
      for (const slot of fallbackSlots) {
        siloLandfill.length = 0;
        if (
          canPlaceOrLandfillRect(slot.sx, slot.sz, 9, 9, siloLandfill) &&
          canPlaceOrLandfillRect(slot.subX, slot.subZ, 2, 2, siloLandfill)
        ) {
          reserveRect(reserved, slot.sx, slot.sz, 9, 9);
          reserveRect(reserved, slot.subX, slot.subZ, 2, 2);
          exportSiloBuilds.push(
            buildMachine('assembler', 'rocket_silo', slot.sx, slot.sz, 0, 'rocket_part'),
            buildMachine('pole', 'substation', slot.subX, slot.subZ, 0)
          );
          break;
        }
      }
      if (exportSiloBuilds.length === 0) siloLandfill.length = 0;
    }

    if (exportSiloBuilds.length > 0) {
      const seenFill = new Set<string>();
      for (const ft of siloLandfill) {
        const fk = tileKey(ft.gx, ft.gz);
        if (seenFill.has(fk)) continue;
        seenFill.add(fk);
        actions.push({
          kind: 'place_overlay',
          phaseIndex: 3,
          label: 'Lay Landfill for Swamp World Export Rocket Silo',
          thought: 'Paving dry ground next to our Agricultural Science bay for the orbital export launchpad.',
          gx: ft.gx,
          gz: ft.gz,
          overlayTileId: 'landfill',
        });
      }
      batches.set('export_rocket_silo', exportSiloBuilds);
      actions.push({
        kind: 'custom',
        phaseIndex: 3,
        label: 'Stage Export Rocket Silo for Agricultural Science',
        thought:
          'Load fresh Agricultural science packs straight into an efficiency-tuned Rocket Silo for rapid shipment to Capys World Labs.',
        gx: directSiloGx,
        gz: directSiloGz,
        customTag: 'export_rocket_silo',
      });
    }
  }

  actions.push({
    kind: 'custom',
    phaseIndex: 3,
    label: 'Configure spoilage filters, circuit reserves & starter bio-stocks',
    thought:
      'Whitelisted spoilage purgers, circuit-gated incineration (> 260), and Pup Relay controls keep the entire Swamp World loop deadlock-free.',
    gx: ox + 18,
    gz: oz + 14,
    customTag: 'configure_swamp_controls',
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
    scienceBiochamberPos,
    heatExchangerPos,
    steamTurbinePositions,
    biochamberPositions,
    agTowerPositions,
  };
}
