// Wave C Advanced Mastery & Tooling Autopilot Planners
// Pure DAG leaf in `feature-capytorio-tutorial-advanced` (ZERO runtime imports from `three`,
// `rail/`, `space/`, `dogs/`, or `planets/`).

import {
  CAPYTORIO_LANDING_PAD_GX,
  CAPYTORIO_LANDING_PAD_GZ,
  type CapytorioDirection,
  type CapytorioItemId,
} from '../../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import {
  isLandingPadApron,
  reserveRect,
  tileKey,
  type GridCoord,
  type PlannedMachineBuild,
  type WorldRect,
} from '../CapytorioTutorialSpatialCore';
import { getMainGridNodes, planMultiTierPoleRelayOrNull } from '../CapytorioTutorialRouters';
import {
  attachLiveSpineExclusionsToZoneMap,
  isRectClearOfOrePatches,
} from '../CapytorioTutorialSpinePlanner';
import {
  detectLiveFactoryZones,
  detectRawOrePatchZones,
  doesRectOverlapBehindModuleStrips,
  rectsOverlap,
} from '../CapytorioTutorialZonePlanner';

export interface AdvancedSiteResult {
  origin: GridCoord;
  width: number;
  height: number;
}

function isRectDryCliffAndExclusionFree(
  engine: CapytorioFactoryEngine,
  gx: number,
  gz: number,
  width: number,
  height: number,
  excludedTiles: ReadonlySet<string>
): boolean {
  for (let dz = 0; dz < height; dz++) {
    for (let dx = 0; dx < width; dx++) {
      const tx = gx + dx;
      const tz = gz + dz;
      if (isLandingPadApron(tx, tz)) return false;
      if (excludedTiles.has(tileKey(tx, tz))) return false;
      if (engine.isTileWater(tx, tz) || engine.hasCliffAt(tx, tz)) return false;
      if (engine.getMachineAt(tx, tz)) return false;
    }
  }
  return true;
}

/**
 * Spirals outward from the player/factory anchor to find a clean, dry, cliff-free, ore-free,
 * spine-safe and runway-safe rectangular site for an Advanced Mastery tutorial bay.
 */
export function findClearAdvancedTutorialSite(
  engine: CapytorioFactoryEngine,
  width: number,
  height: number,
  minOreBuffer = 1
): AdvancedSiteResult | null {
  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 140);

  const searchOrigin: GridCoord = {
    gx: CAPYTORIO_LANDING_PAD_GX,
    gz: CAPYTORIO_LANDING_PAD_GZ,
  };
  const machines = engine.getMachineListReadonly();
  if (machines.length > 0) {
    let sumX = 0;
    let sumZ = 0;
    for (let i = 0; i < machines.length; i++) {
      sumX += machines[i].gx;
      sumZ += machines[i].gz;
    }
    searchOrigin.gx = Math.round(sumX / machines.length);
    searchOrigin.gz = Math.round(sumZ / machines.length);
  }

  for (let pass = 0; pass < 2; pass++) {
    const activeRunways = pass === 0 ? liveZones.hardReservedRunways : new Set<string>();
    const activeOreBuf = pass === 0 ? minOreBuffer : 0;
    const checkBehind = pass === 0;
    for (let radius = 14; radius <= 130; radius += 4) {
      const candidates: GridCoord[] = [];
      for (let step = -radius; step <= radius; step += 4) {
        candidates.push(
          { gx: searchOrigin.gx + step, gz: searchOrigin.gz + radius },
          { gx: searchOrigin.gx + step, gz: searchOrigin.gz - radius },
          { gx: searchOrigin.gx + radius, gz: searchOrigin.gz + step },
          { gx: searchOrigin.gx - radius, gz: searchOrigin.gz + step }
        );
      }
      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
        const rect: WorldRect = { gx: cand.gx, gz: cand.gz, width, height };
        let hitsSpine = false;
        for (let si = 0; si < liveZones.spineCorridorExcludeRects.length; si++) {
          if (rectsOverlap(rect, liveZones.spineCorridorExcludeRects[si])) {
            hitsSpine = true;
            break;
          }
        }
        if (hitsSpine) continue;
        if (checkBehind && doesRectOverlapBehindModuleStrips(rect, liveZones.behindModuleStrips)) {
          continue;
        }
        if (!isRectClearOfOrePatches(rect, oreZones, activeOreBuf)) continue;
        if (
          !isRectDryCliffAndExclusionFree(
            engine,
            cand.gx,
            cand.gz,
            width,
            height,
            activeRunways
          )
        ) {
          continue;
        }
        return { origin: cand, width, height };
      }
    }
  }
  return null;
}

function buildMainGridTieInPoles(
  engine: CapytorioFactoryEngine,
  anchor: { gx: number; gz: number; toolId: 'substation' | 'medium_electric_pole' },
  districtRect: AdvancedSiteResult,
  labelPrefix: string
): PlannedMachineBuild[] {
  const mainGridNodes = getMainGridNodes(engine);
  if (mainGridNodes.length === 0) return [];
  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 140);
  const relayReserved = new Set<string>();
  reserveRect(
    relayReserved,
    districtRect.origin.gx - 1,
    districtRect.origin.gz - 1,
    districtRect.width + 2,
    districtRect.height + 2
  );
  for (let i = 0; i < liveZones.spineCorridorExcludeRects.length; i++) {
    const r = liveZones.spineCorridorExcludeRects[i];
    reserveRect(relayReserved, r.gx, r.gz, r.width, r.height);
  }
  for (const key of liveZones.hardReservedRunways) {
    relayReserved.add(key);
  }
  for (const m of engine.getMachineListReadonly()) {
    const fp = engine.getMachineFootprint(m);
    reserveRect(relayReserved, m.gx, m.gz, fp.width, fp.height);
  }
  const relayPoles = planMultiTierPoleRelayOrNull(engine, anchor, mainGridNodes, relayReserved);
  if (!relayPoles || relayPoles.length === 0) return [];
  const allOreClear = relayPoles.every((p) => {
    const dim = p.toolId === 'big_electric_pole' || p.toolId === 'substation' ? 2 : 1;
    return isRectClearOfOrePatches({ gx: p.gx, gz: p.gz, width: dim, height: dim }, oreZones, 0);
  });
  if (!allOreClear) return [];
  return relayPoles.map((p, idx) => ({
    kind: 'place_machine',
    gx: p.gx,
    gz: p.gz,
    dir: 0 as CapytorioDirection,
    machineType: 'chest',
    toolId: p.toolId,
    label: `${labelPrefix} Main Grid Pole #${idx + 1}`,
    thought: 'Relay power from your Main Electric Grid so this showcase bay stays energized 24/7.',
  }));
}

function makeBuild(
  machineType: PlannedMachineBuild['machineType'],
  toolId: CapytorioItemId,
  gx: number,
  gz: number,
  dir: CapytorioDirection,
  label: string,
  thought: string,
  extra?: Partial<PlannedMachineBuild>
): PlannedMachineBuild {
  return {
    kind: 'place_machine',
    machineType,
    toolId,
    gx,
    gz,
    dir,
    label,
    thought,
    ...extra,
  };
}

// ============================================================================
// 1. Circuits & Combinators Lab (`circuits_lab`)
// ============================================================================

export interface CircuitsLabPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  origin: GridCoord;
  powerBuilds: PlannedMachineBuild[];
  valveBuilds: PlannedMachineBuild[];
  combinatorBuilds: PlannedMachineBuild[];
  reactorBuilds: PlannedMachineBuild[];
  // Key coordinates for circuit wiring & configuration
  tankPos: GridCoord;
  pumpPos: GridCoord;
  constPos: GridCoord;
  arithPos: GridCoord;
  deciderPos: GridCoord;
  selectorPos: GridCoord;
  lampPos: GridCoord;
  displayPos: GridCoord;
  speakerPos: GridCoord;
  accumPos: GridCoord;
  switchPos: GridCoord;
  reactorPos: GridCoord;
  reactorInsPos: GridCoord;
  fuelChestPos: GridCoord;
}

export function buildCircuitsLabPlan(engine: CapytorioFactoryEngine): CircuitsLabPlan {
  const machines = engine.getMachineListReadonly();
  const hasConst = machines.find((m) => m.variantItemId === 'constant_combinator');
  const hasArith = machines.find((m) => m.variantItemId === 'arithmetic_combinator');
  const hasDecider = machines.find((m) => m.variantItemId === 'decider_combinator');
  const hasSelector = machines.find((m) => m.variantItemId === 'selector_combinator');
  const hasSwitch = machines.find((m) => m.variantItemId === 'power_switch');
  if (hasConst && hasArith && hasDecider && hasSelector && hasSwitch) {
    const origin = { gx: hasConst.gx, gz: hasConst.gz };
    return {
      ok: true,
      adopted: true,
      origin,
      powerBuilds: [],
      valveBuilds: [],
      combinatorBuilds: [],
      reactorBuilds: [],
      tankPos: origin,
      pumpPos: origin,
      constPos: origin,
      arithPos: origin,
      deciderPos: origin,
      selectorPos: origin,
      lampPos: origin,
      displayPos: origin,
      speakerPos: origin,
      accumPos: origin,
      switchPos: origin,
      reactorPos: origin,
      reactorInsPos: origin,
      fuelChestPos: origin,
    };
  }

  const site = findClearAdvancedTutorialSite(engine, 18, 15, 1);
  if (!site) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear dry 18x15 site for the Circuits & Combinators Lab.',
      origin: { gx: 0, gz: 0 },
      powerBuilds: [],
      valveBuilds: [],
      combinatorBuilds: [],
      reactorBuilds: [],
      tankPos: { gx: 0, gz: 0 },
      pumpPos: { gx: 0, gz: 0 },
      constPos: { gx: 0, gz: 0 },
      arithPos: { gx: 0, gz: 0 },
      deciderPos: { gx: 0, gz: 0 },
      selectorPos: { gx: 0, gz: 0 },
      lampPos: { gx: 0, gz: 0 },
      displayPos: { gx: 0, gz: 0 },
      speakerPos: { gx: 0, gz: 0 },
      accumPos: { gx: 0, gz: 0 },
      switchPos: { gx: 0, gz: 0 },
      reactorPos: { gx: 0, gz: 0 },
      reactorInsPos: { gx: 0, gz: 0 },
      fuelChestPos: { gx: 0, gz: 0 },
    };
  }

  const ox = site.origin.gx;
  const oz = site.origin.gz;

  // Power core (center-top: Substation + Solar Panels + Accumulator + Power Switch)
  const subPos = { gx: ox + 7, gz: oz + 5 };
  const accumPos = { gx: ox + 1, gz: oz + 1 };
  const switchPos = { gx: ox + 4, gz: oz + 1 };
  const powerBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'substation', subPos.gx, subPos.gz, 0, 'Circuits Lab Substation', 'Power every combinator, pump, lamp, display panel, and speaker across the 18x18 supply zone.'),
    makeBuild('generator', 'solar_panel', ox + 10, oz + 1, 0, 'Lab Solar Panel #1', 'Dedicated daytime power for the Circuits & Combinators showcase.'),
    makeBuild('generator', 'solar_panel', ox + 13, oz + 1, 0, 'Lab Solar Panel #2', 'Extra solar headroom to keep the lab energized and charge the breaker Accumulator.'),
    makeBuild('generator', 'accumulator', accumPos.gx, accumPos.gz, 0, 'Charge-Sensor Accumulator', 'Outputs battery charge % on signal A so the Power Switch can trip backup generators automatically.'),
    makeBuild('chest', 'power_switch', switchPos.gx, switchPos.gz, 0, 'Backup Power Switch Breaker', 'Wired to the Accumulator (enable when A < 20) to isolate backup steam when batteries are healthy.'),
    ...buildMainGridTieInPoles(engine, { gx: subPos.gx, gz: subPos.gz, toolId: 'substation' }, site, 'Circuits Lab'),
  ];

  // Fluid Cracking Valve Demo (West bay: Storage Tank -> Pump)
  const tankPos = { gx: ox + 1, gz: oz + 5 };
  const pumpPos = { gx: ox + 4, gz: oz + 7 };
  const valveBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'storage_tank', tankPos.gx, tankPos.gz, 0, 'Heavy Oil Buffer Tank', 'Reads fluid level onto the red circuit wire (Read Contents) to control cracking.'),
    makeBuild('chest', 'pump', pumpPos.gx, pumpPos.gz, 1, 'Circuit-Controlled Cracking Pump', 'Enables only when Heavy oil > 5,000 so Lubricant plants never starve.'),
  ];

  // Combinator & Visual/Audio Telemetry Chain (Center-East row)
  const constPos = { gx: ox + 1, gz: oz + 10 };
  const arithPos = { gx: ox + 3, gz: oz + 10 };
  const deciderPos = { gx: ox + 6, gz: oz + 10 };
  const selectorPos = { gx: ox + 9, gz: oz + 10 };
  const lampPos = { gx: ox + 12, gz: oz + 10 };
  const displayPos = { gx: ox + 14, gz: oz + 10 };
  const speakerPos = { gx: ox + 16, gz: oz + 10 };
  const combinatorBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'constant_combinator', constPos.gx, constPos.gz, 1, 'Constant Combinator (Targets)', 'Broadcasts reference target signals (Iron plate = 100, Copper plate = 60, Signal Green = 1).'),
    makeBuild('chest', 'arithmetic_combinator', arithPos.gx, arithPos.gz, 1, 'Arithmetic Combinator (Multiply)', 'Scales Iron plate × 2 onto Signal S so downstream logic can compute surplus thresholds.'),
    makeBuild('chest', 'decider_combinator', deciderPos.gx, deciderPos.gz, 1, 'Decider Combinator 2.0 (Multi-Condition)', 'Evaluates Factorio 2.0 multi-condition logic (S > 150 AND Copper plate >= 50 -> Signal Green).'),
    makeBuild('chest', 'selector_combinator', selectorPos.gx, selectorPos.gz, 1, 'Selector Combinator (Sort Max)', 'Picks the highest-count signal on the wire automatically for dynamic recipe or priority control.'),
    makeBuild('chest', 'small_lamp', lampPos.gx, lampPos.gz, 0, 'RGB Circuit Indicator Lamp', 'Lights up in green when the Decider Combinator confirms factory stock targets are met.'),
    makeBuild('chest', 'display_panel', displayPos.gx, displayPos.gz, 0, 'Live Display Panel Signboard', 'Renders a live in-world status signboard directly on the 3D panel face.'),
    makeBuild('chest', 'programmable_speaker', speakerPos.gx, speakerPos.gz, 0, 'Programmable Alert Speaker', 'Fires a gentle melodic alert whenever a monitored circuit condition triggers.'),
  ];

  // Reactor Temperature Fuel-Saver Demo (East-North bay)
  const reactorPos = { gx: ox + 11, gz: oz + 4 };
  const reactorInsPos = { gx: ox + 10, gz: oz + 6 };
  const fuelChestPos = { gx: ox + 9, gz: oz + 6 };
  const reactorBuilds: PlannedMachineBuild[] = [
    makeBuild('generator', 'nuclear_reactor', reactorPos.gx, reactorPos.gz, 0, 'Circuit-Monitored Nuclear Reactor', 'Outputs live core temperature on signal T (Read Temperature) to eliminate wasted fuel cells.'),
    makeBuild('chest', 'steel_chest', fuelChestPos.gx, fuelChestPos.gz, 0, 'Uranium Fuel Cell Reserve Chest', 'Holds fresh Uranium fuel cells staged for smart temperature-gated insertion.'),
    makeBuild('inserter', 'fast_inserter', reactorInsPos.gx, reactorInsPos.gz, 1, 'Smart Fuel-Saver Inserter (T < 550°C)', 'Inserts a single fuel cell only when reactor temperature drops below 550°C.'),
  ];

  return {
    ok: true,
    adopted: false,
    origin: site.origin,
    powerBuilds,
    valveBuilds,
    combinatorBuilds,
    reactorBuilds,
    tankPos,
    pumpPos,
    constPos,
    arithPos,
    deciderPos,
    selectorPos,
    lampPos,
    displayPos,
    speakerPos,
    accumPos,
    switchPos,
    reactorPos,
    reactorInsPos,
    fuelChestPos,
  };
}

// ============================================================================
// 2. Perimeter Defense, Sausage Dogs & Vehicles (`defense_vehicles`)
// ============================================================================

export interface DefenseVehiclesPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  origin: GridCoord;
  wallBuilds: PlannedMachineBuild[];
  turretBuilds: PlannedMachineBuild[];
  vehicleBuilds: PlannedMachineBuild[];
  gunTurretPos: GridCoord;
  artilleryPos: GridCoord;
}

export function buildDefenseVehiclesPlan(engine: CapytorioFactoryEngine): DefenseVehiclesPlan {
  const machines = engine.getMachineListReadonly();
  const hasWall = machines.some((m) => m.variantItemId === 'stone_wall');
  const hasGate = machines.some((m) => m.variantItemId === 'gate');
  const hasLaser = machines.some((m) => m.variantItemId === 'laser_turret');
  const hasArtillery = machines.some((m) => m.variantItemId === 'artillery_turret');
  if (hasWall && hasGate && hasLaser && hasArtillery) {
    const first = machines.find((m) => m.variantItemId === 'gate') ?? machines[0];
    return {
      ok: true,
      adopted: true,
      origin: { gx: first.gx, gz: first.gz },
      wallBuilds: [],
      turretBuilds: [],
      vehicleBuilds: [],
      gunTurretPos: { gx: first.gx, gz: first.gz },
      artilleryPos: { gx: first.gx, gz: first.gz },
    };
  }

  const site = findClearAdvancedTutorialSite(engine, 20, 15, 1);
  if (!site) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear dry 20x15 site for the Defense & Vehicles Fort.',
      origin: { gx: 0, gz: 0 },
      wallBuilds: [],
      turretBuilds: [],
      vehicleBuilds: [],
      gunTurretPos: { gx: 0, gz: 0 },
      artilleryPos: { gx: 0, gz: 0 },
    };
  }

  const ox = site.origin.gx;
  const oz = site.origin.gz;

  // Phase 0: Perimeter Wall (z = oz + 3), Auto-Opening Gates (x = ox+9..10), and Land Mines (z = oz + 1)
  const wallBuilds: PlannedMachineBuild[] = [];
  for (let dx = 1; dx <= 18; dx++) {
    if (dx === 9 || dx === 10) {
      wallBuilds.push(
        makeBuild('chest', 'gate', ox + dx, oz + 3, 1, `Auto-Opening Perimeter Gate #${dx - 8}`, 'Gates auto-tile seamlessly into Stone Walls and open automatically when your Capybara or vehicles approach.')
      );
    } else {
      wallBuilds.push(
        makeBuild('chest', 'stone_wall', ox + dx, oz + 3, 0, `Fortified Stone Wall #${dx}`, 'Auto-tiling Stone Walls shield turrets and slow down overly enthusiastic Sausage Dogs.')
      );
    }
  }
  for (const mx of [3, 6, 13, 16]) {
    wallBuilds.push(
      makeBuild('chest', 'land_mine', ox + mx, oz + 1, 0, 'Perimeter Land Mine', 'Arms in 2 seconds outside the wall to gently boop intruders back before they reach the perimeter.')
    );
  }

  // Phase 1: Power + Full Turret Battery (all footprints strictly disjoint:
  // gun 2x2 @2..3, laser 2x2 @5..6, flamethrower 2x3 @8..9/5..7, tesla 4x4 @11..14/5..8, artillery 3x3 @16..18/5..7)
  const subPos = { gx: ox + 9, gz: oz + 9 };
  const gunTurretPos = { gx: ox + 2, gz: oz + 5 };
  const artilleryPos = { gx: ox + 16, gz: oz + 5 };
  const turretBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'substation', subPos.gx, subPos.gz, 0, 'Defense Fort Substation', 'Supplies high-voltage surge power for Laser and Tesla turrets.'),
    makeBuild('generator', 'solar_panel', ox + 1, gzOffset(oz, 11), 0, 'Fort Solar Panel #1', 'Dedicated renewable power for the fortified defense line.'),
    makeBuild('generator', 'solar_panel', ox + 4, gzOffset(oz, 11), 0, 'Fort Solar Panel #2', 'Charges the perimeter Accumulators for Laser and Tesla bursts.'),
    makeBuild('generator', 'accumulator', ox + 7, gzOffset(oz, 11), 0, 'Turret Surge Accumulator #1', 'Buffers sudden Laser and Tesla turret firing spikes.'),
    makeBuild('generator', 'accumulator', ox + 9, gzOffset(oz, 11), 0, 'Turret Surge Accumulator #2', 'Keeps perimeter shields online all night long.'),
    makeBuild('chest', 'gun_turret', gunTurretPos.gx, gunTurretPos.gz, 0, 'Gun Turret (Ammo-Fed)', 'Classic physical turret — stock with Piercing rounds magazines for zero-power defense.'),
    makeBuild('chest', 'laser_turret', ox + 5, oz + 5, 0, 'Laser Turret (Electric)', 'Fires instant electric beams with zero ammunition logistics required.'),
    makeBuild('chest', 'flamethrower_turret', ox + 8, oz + 5, 0, 'Flamethrower Turret (Fluid)', 'Covers a wide arc in front of the wall when piped with Crude or Light oil.'),
    makeBuild('chest', 'tesla_turret', ox + 11, oz + 5, 0, 'Tesla Turret (Zappy Chain-Arc)', 'Chains stunning lightning arcs across multiple targets — unlocked via Zappy World science.'),
    makeBuild('chest', 'artillery_turret', artilleryPos.gx, artilleryPos.gz, 0, 'Artillery Turret (Long-Range)', 'Long-range strategic defense with manual targeting remote and automatic kennel clearing.'),
    ...buildMainGridTieInPoles(engine, { gx: subPos.gx, gz: subPos.gz, toolId: 'substation' }, site, 'Defense Fort'),
  ];

  // Phase 2: Drivable Motor Pool (Car, Tank, Capytron)
  const vehicleBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'car', ox + 12, oz + 11, 0, 'Scout Car ([Enter] to Drive)', 'Fast factory cruiser — walk beside it and press [Enter] to hop in and drive through the auto-gates.'),
    makeBuild('chest', 'tank', ox + 15, oz + 11, 0, 'Armored Tank ([Enter] to Drive)', 'Heavy tracked vehicle with its own Equipment Grid for Personal Beeports and Energy Shields.'),
    makeBuild('chest', 'capytron', ox + 18, oz + 11, 0, 'All-Terrain Capytron ([Enter] to Drive)', 'Multi-legged walker that steps cleanly right over belts, pipes, walls, and water.'),
  ];

  return {
    ok: true,
    adopted: false,
    origin: site.origin,
    wallBuilds,
    turretBuilds,
    vehicleBuilds,
    gunTurretPos,
    artilleryPos,
  };
}

function gzOffset(oz: number, delta: number): number {
  return oz + delta;
}

// ============================================================================
// 3. Quality Upcycling, Modules & Beacons (`quality_beacons`)
// ============================================================================

export interface QualityBeaconsPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  origin: GridCoord;
  powerBuilds: PlannedMachineBuild[];
  upcycleBuilds: PlannedMachineBuild[];
  beaconBuilds: PlannedMachineBuild[];
  inputChestPos: GridCoord;
  showcaseChestPos: GridCoord;
  qualityAsmPos: GridCoord;
  recyclerPos: GridCoord;
  beaconAsmPos: GridCoord;
  beacon1Pos: GridCoord;
  beacon2Pos: GridCoord;
  beaconChestPos: GridCoord;
}

export function buildQualityBeaconsPlan(engine: CapytorioFactoryEngine): QualityBeaconsPlan {
  const machines = engine.getMachineListReadonly();
  const hasBeacon = machines.some((m) => m.variantItemId === 'beacon');
  const hasRecycler = machines.some((m) => m.variantItemId === 'recycler');
  const hasQualityMod = machines.some((m) =>
    (m.modules ?? []).some((mod) => mod.startsWith('quality_module'))
  );
  if (hasBeacon && hasRecycler && hasQualityMod) {
    const first = machines.find((m) => m.variantItemId === 'beacon') ?? machines[0];
    const p = { gx: first.gx, gz: first.gz };
    return {
      ok: true,
      adopted: true,
      origin: p,
      powerBuilds: [],
      upcycleBuilds: [],
      beaconBuilds: [],
      inputChestPos: p,
      showcaseChestPos: p,
      qualityAsmPos: p,
      recyclerPos: p,
      beaconAsmPos: p,
      beacon1Pos: p,
      beacon2Pos: p,
      beaconChestPos: p,
    };
  }

  const site = findClearAdvancedTutorialSite(engine, 18, 15, 1);
  if (!site) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear dry 18x15 site for the Quality & Beacons Lab.',
      origin: { gx: 0, gz: 0 },
      powerBuilds: [],
      upcycleBuilds: [],
      beaconBuilds: [],
      inputChestPos: { gx: 0, gz: 0 },
      showcaseChestPos: { gx: 0, gz: 0 },
      qualityAsmPos: { gx: 0, gz: 0 },
      recyclerPos: { gx: 0, gz: 0 },
      beaconAsmPos: { gx: 0, gz: 0 },
      beacon1Pos: { gx: 0, gz: 0 },
      beacon2Pos: { gx: 0, gz: 0 },
      beaconChestPos: { gx: 0, gz: 0 },
    };
  }

  const ox = site.origin.gx;
  const oz = site.origin.gz;

  const subPos = { gx: ox + 8, gz: oz + 6 };
  const powerBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'substation', subPos.gx, subPos.gz, 0, 'Quality Lab Substation', 'Powers the Quality Upcycling loop, Recycler, and 2.0 Beacon showcase.'),
    makeBuild('generator', 'solar_panel', ox + 1, oz + 1, 0, 'Quality Lab Solar Panel #1', 'Clean energy for high-draw Beacons and Assembling Machine 3.'),
    makeBuild('generator', 'solar_panel', ox + 4, oz + 1, 0, 'Quality Lab Solar Panel #2', 'Supplies extra power headroom for Speed-beacond assemblers.'),
    makeBuild('generator', 'accumulator', ox + 7, oz + 1, 0, 'Quality Lab Accumulator', 'Bridges night cycles so Quality upcycling keeps rolling.'),
    ...buildMainGridTieInPoles(engine, { gx: subPos.gx, gz: subPos.gz, toolId: 'substation' }, site, 'Quality Lab'),
  ];

  // Quality Upcycling Loop (South-West bay):
  // Seeded Chest -> Quality Assembler 3 (electronic_circuit) -> Belt -> Priority/Filtered Splitter ->
  //   East (leftOut, Uncommon+) -> Quality Showcase Chest
  //   West (rightOut, normal electronic_circuit) -> Recycler (4x Quality Module 2) -> Return Belt -> Assembler!
  const inputChestPos = { gx: ox + 1, gz: oz + 6 };
  const qualityAsmPos = { gx: ox + 3, gz: oz + 5 };
  const recyclerPos = { gx: ox + 3, gz: oz + 11 };
  const showcaseChestPos = { gx: ox + 7, gz: oz + 11 };
  const upcycleBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'steel_chest', inputChestPos.gx, inputChestPos.gz, 0, 'Quality Ingredients Chest', 'Staged with Iron plates and Copper cables for continuous Quality upcycling rolls.'),
    makeBuild('inserter', 'fast_inserter', ox + 2, oz + 6, 1, 'Quality Assembler Feed Inserter', 'Feeds Iron plates and Copper cables into the 4-slot Assembling Machine 3.'),
    makeBuild('assembler', 'assembling_machine_3', qualityAsmPos.gx, qualityAsmPos.gz, 0, 'Quality Upcycling Assembler 3', 'Loaded with 4x Quality Module 2 to roll Uncommon, Rare, Epic, and Legendary circuits.', { recipeId: 'electronic_circuit' }),
    makeBuild('inserter', 'fast_inserter', ox + 6, oz + 6, 1, 'Quality Output Inserter', 'Drops crafted circuits onto the sorting lane toward the filtered Splitter.'),
    makeBuild('belt', 'fast_transport_belt', ox + 7, oz + 6, 2, 'Sorting Lane Belt #1', 'Carries finished circuits down into the priority sorting Splitter.'),
    makeBuild('belt', 'fast_transport_belt', ox + 7, oz + 7, 2, 'Sorting Lane Belt #2', 'Feeds directly into the Quality Splitter intake.'),
    makeBuild('splitter', 'fast_splitter', ox + 6, oz + 8, 2, 'Quality Overflow Splitter', 'Filters normal electronic circuits West into the Recycler while routing Uncommon+ outputs East to the Showcase Chest.', {
      splitterConfig: { outputPriority: 'right', filterItem: 'electronic_circuit' },
    }),
    makeBuild('belt', 'fast_transport_belt', ox + 7, oz + 9, 2, 'Quality Keeper Belt', 'Delivers Uncommon/Rare+ circuits down to the Quality Showcase Chest.'),
    makeBuild('inserter', 'fast_inserter', ox + 7, oz + 10, 2, 'Quality Keeper Inserter', 'Collects higher-tier Quality circuits from the keeper lane into the Showcase Chest.'),
    makeBuild('chest', 'steel_chest', showcaseChestPos.gx, showcaseChestPos.gz, 0, 'Quality Showcase Chest', 'Inspect this chest to view rolled Uncommon/Rare+ Quality tier badges.'),
    makeBuild('belt', 'fast_transport_belt', ox + 6, oz + 9, 2, 'Recycle Feed Belt #1', 'Routes normal circuits South toward the Quality Recycler for a second quality roll on disassembly.'),
    makeBuild('belt', 'fast_transport_belt', ox + 6, oz + 10, 2, 'Recycle Feed Belt #2', 'Feeds normal circuits into the Recycler pickup lane.'),
    makeBuild('belt', 'fast_transport_belt', ox + 6, oz + 11, 2, 'Recycle Feed Belt #3', 'Delivers normal circuits right beside the Recycler Feed Inserter.'),
    makeBuild('inserter', 'fast_inserter', ox + 5, oz + 11, 3, 'Recycler Feed Inserter', 'Loads normal circuits west into the 4x Quality Module 2 Recycler.'),
    makeBuild('assembler', 'recycler', recyclerPos.gx, recyclerPos.gz, 0, 'Quality Upcycling Recycler (4x Quality 2)', 'Salvages 25% of ingredients with another Quality roll — higher-tier ingredients guarantee higher-tier outputs!'),
    makeBuild('inserter', 'fast_inserter', ox + 3, oz + 10, 0, 'Recycled Ingredient Return Inserter', 'Extracts salvaged plates and cables north out of the Recycler onto the return lane.'),
    makeBuild('belt', 'fast_transport_belt', ox + 3, oz + 9, 0, 'Recycled Return Belt', 'Loops salvaged materials north back to the Quality Assembler.'),
    makeBuild('inserter', 'fast_inserter', ox + 3, oz + 8, 0, 'Recycled Ingredient Reload Inserter', 'Feeds recycled materials straight back into the Assembling Machine 3.'),
  ];

  // 2.0 Beacon Diminishing-Return Showcase (East bay)
  const beacon1Pos = { gx: ox + 12, gz: oz + 2 };
  const beaconAsmPos = { gx: ox + 12, gz: oz + 6 };
  const beacon2Pos = { gx: ox + 12, gz: oz + 10 };
  const beaconChestPos = { gx: ox + 16, gz: oz + 6 };
  const beaconBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'beacon', beacon1Pos.gx, beacon1Pos.gz, 0, 'Speed Beacon #1 (2x Speed 2)', 'Factorio 2.0 Beacons scale by sqrt(N) — the first Beacon gives a huge 1.5x distribution boost!'),
    makeBuild('chest', 'beacon', beacon2Pos.gx, beacon2Pos.gz, 0, 'Speed Beacon #2 (2x Speed 2)', 'A second Beacon boosts speed further with gentle diminishing returns instead of requiring 8-beacon boxes.'),
    makeBuild('assembler', 'assembling_machine_3', beaconAsmPos.gx, beaconAsmPos.gz, 0, 'Beacon-Boosted Gear Assembler', 'Flanked by two Speed Beacons — click to inspect the live Beacon speed multiplier.', { recipeId: 'iron_gear_wheel' }),
    makeBuild('inserter', 'fast_inserter', ox + 15, oz + 6, 3, 'Beacon Assembler Feed Inserter', 'Feeds Iron plates from the Beacon supply chest west into the Beacond Assembler.'),
    makeBuild('chest', 'steel_chest', beaconChestPos.gx, beaconChestPos.gz, 0, 'Beacon Supply Chest', 'Seeded with Iron plates so you can watch the Beacond Assembler sprint live.'),
  ];

  return {
    ok: true,
    adopted: false,
    origin: site.origin,
    powerBuilds,
    upcycleBuilds,
    beaconBuilds,
    inputChestPos,
    showcaseChestPos,
    qualityAsmPos,
    recyclerPos,
    beaconAsmPos,
    beacon1Pos,
    beacon2Pos,
    beaconChestPos,
  };
}

// ============================================================================
// 4. Advanced Railways: Elevated Overpass, Fluid Wagons & Interrupts (`advanced_rail`)
// ============================================================================

export interface AdvancedRailSegmentSpec {
  gx: number;
  gz: number;
  dir16: number;
  kind: 'straight' | 'curved_a' | 'curved_b';
  curveEndDir16?: number;
  elevated: boolean;
}

export interface AdvancedRailStopSpec {
  gx: number;
  gz: number;
  dir16: number;
  name: string;
}

export interface AdvancedRailSignalSpec {
  gx: number;
  gz: number;
  dir16: number;
  elevated: boolean;
  isChain: boolean;
}

export interface AdvancedRailRampSpec {
  gx: number;
  gz: number;
  dir16: number;
}

export interface AdvancedRailPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  origin: GridCoord;
  stationBuilds: PlannedMachineBuild[];
  groundSegments: AdvancedRailSegmentSpec[];
  elevatedSegments: AdvancedRailSegmentSpec[];
  ramps: AdvancedRailRampSpec[];
  supports: GridCoord[];
  stops: AdvancedRailStopSpec[];
  signals: AdvancedRailSignalSpec[];
  groundTrackY: number;
  elevatedOverpassX: number;
  loadStopPos: GridCoord;
  unloadStopPos: GridCoord;
  loadTankPos: GridCoord;
  unloadTankPos: GridCoord;
  locoSpawnPos: GridCoord;
  fluidWagonSpawnPos: GridCoord;
}

// Factorio 2.1 Radius-13 90-degree CW curve step deltas (inline constant table so
// feature-capytorio-tutorial-advanced NEVER statically imports feature-capytorio-rails)
const ADV_EAST_TO_WEST_UTURN: ReadonlyArray<{
  fromDir16: number;
  toDir16: number;
  kind: 'curved_a' | 'curved_b';
  dx: number;
  dz: number;
}> = [
  { fromDir16: 4, toDir16: 5, kind: 'curved_a', dx: 5, dz: 1 },
  { fromDir16: 5, toDir16: 6, kind: 'curved_b', dx: 4, dz: 3 },
  { fromDir16: 6, toDir16: 7, kind: 'curved_b', dx: 3, dz: 4 },
  { fromDir16: 7, toDir16: 8, kind: 'curved_a', dx: 1, dz: 5 },
  { fromDir16: 8, toDir16: 9, kind: 'curved_a', dx: -1, dz: 5 },
  { fromDir16: 9, toDir16: 10, kind: 'curved_b', dx: -3, dz: 4 },
  { fromDir16: 10, toDir16: 11, kind: 'curved_b', dx: -4, dz: 3 },
  { fromDir16: 11, toDir16: 12, kind: 'curved_a', dx: -5, dz: 1 },
];

const ADV_WEST_TO_EAST_UTURN: ReadonlyArray<{
  fromDir16: number;
  toDir16: number;
  kind: 'curved_a' | 'curved_b';
  dx: number;
  dz: number;
}> = [
  { fromDir16: 12, toDir16: 13, kind: 'curved_a', dx: -5, dz: -1 },
  { fromDir16: 13, toDir16: 14, kind: 'curved_b', dx: -4, dz: -3 },
  { fromDir16: 14, toDir16: 15, kind: 'curved_b', dx: -3, dz: -4 },
  { fromDir16: 15, toDir16: 0, kind: 'curved_a', dx: -1, dz: -5 },
  { fromDir16: 0, toDir16: 1, kind: 'curved_a', dx: 1, dz: -5 },
  { fromDir16: 1, toDir16: 2, kind: 'curved_b', dx: 3, dz: -4 },
  { fromDir16: 2, toDir16: 3, kind: 'curved_b', dx: 4, dz: -3 },
  { fromDir16: 3, toDir16: 4, kind: 'curved_a', dx: 5, dz: -1 },
];

function buildAdvancedOvalSegments(x0: number, z0: number): AdvancedRailSegmentSpec[] {
  const segs: AdvancedRailSegmentSpec[] = [];
  let cx = x0;
  let cz = z0;
  for (let i = 0; i < 9; i++) {
    segs.push({ gx: cx, gz: cz, dir16: 4, kind: 'straight', elevated: false });
    cx += 2;
  }
  for (const step of ADV_EAST_TO_WEST_UTURN) {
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
  for (let i = 0; i < 9; i++) {
    segs.push({ gx: cx, gz: cz, dir16: 12, kind: 'straight', elevated: false });
    cx -= 2;
  }
  for (const step of ADV_WEST_TO_EAST_UTURN) {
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

function getAdvSegEnd(seg: AdvancedRailSegmentSpec): GridCoord {
  if (seg.kind === 'straight') {
    if (seg.dir16 === 4) return { gx: seg.gx + 2, gz: seg.gz };
    if (seg.dir16 === 12) return { gx: seg.gx - 2, gz: seg.gz };
    if (seg.dir16 === 0) return { gx: seg.gx, gz: seg.gz - 2 };
    return { gx: seg.gx, gz: seg.gz + 2 };
  }
  for (const s of ADV_EAST_TO_WEST_UTURN) {
    if (s.fromDir16 === seg.dir16 && s.toDir16 === seg.curveEndDir16) {
      return { gx: seg.gx + s.dx, gz: seg.gz + s.dz };
    }
  }
  for (const s of ADV_WEST_TO_EAST_UTURN) {
    if (s.fromDir16 === seg.dir16 && s.toDir16 === seg.curveEndDir16) {
      return { gx: seg.gx + s.dx, gz: seg.gz + s.dz };
    }
  }
  return { gx: seg.gx, gz: seg.gz };
}

function isAdvancedRailSiteValid(
  engine: CapytorioFactoryEngine,
  x0: number,
  z0: number,
  oreZones: ReturnType<typeof detectRawOrePatchZones>,
  oreBuffer: number,
  hardReservedRunways: ReadonlySet<string>,
  spineExcludes: readonly WorldRect[]
): boolean {
  const fullRect: WorldRect = { gx: x0 - 14, gz: z0 - 21, width: 47, height: 55 };
  for (let i = 0; i < spineExcludes.length; i++) {
    if (rectsOverlap(fullRect, spineExcludes[i])) return false;
  }

  const tileClear = (gx: number, gz: number): boolean => {
    if (isLandingPadApron(gx, gz)) return false;
    if (hardReservedRunways.has(tileKey(gx, gz))) return false;
    if (engine.isTileWater(gx, gz) || engine.hasCliffAt(gx, gz)) return false;
    if (engine.getMachineAt(gx, gz) != null) return false;
    return true;
  };

  // Validate oval track segments (with 1-tile shoulder)
  const segs = buildAdvancedOvalSegments(x0, z0);
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    const end = getAdvSegEnd(seg);
    const samples = seg.kind === 'straight' ? 3 : 6;
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      const sx = Math.round(seg.gx + (end.gx - seg.gx) * t);
      const sz = Math.round(seg.gz + (end.gz - seg.gz) * t);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!tileClear(sx + dx, sz + dz)) return false;
        }
      }
    }
  }

  // Validate North-South Elevated Rail overpass corridor (ramps at z0-20 & z0+20, elevated across z0)
  for (let gz = z0 - 21; gz <= z0 + 21; gz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!tileClear(x0 + 2 + dx, gz)) return false;
    }
  }

  // Validate Fluid Load pad (North), Fluid Unload pad (South), Stop/Signal pads, and center relay pole
  const pads: WorldRect[] = [
    { gx: x0 + 5, gz: z0 - 7, width: 12, height: 6 }, // Load tank, pump, substation, solar
    { gx: x0 + 13, gz: z0 + 1, width: 5, height: 3 }, // Load stop + rail signal
    { gx: x0 - 1, gz: z0 + 1, width: 3, height: 3 }, // Chain signal before overpass
    { gx: x0 + 1, gz: z0 + 23, width: 6, height: 3 }, // Unload stop + rail signal
    { gx: x0 + 11, gz: z0 + 27, width: 12, height: 7 }, // Unload pump, tank, substation, solar
    { gx: x0 + 11, gz: z0 + 11, width: 4, height: 4 }, // Center Big Electric Pole relay
  ];
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!isRectClearOfOrePatches(p, oreZones, oreBuffer)) return false;
    for (let dz = 0; dz < p.height; dz++) {
      for (let dx = 0; dx < p.width; dx++) {
        if (!tileClear(p.gx + dx, p.gz + dz)) return false;
      }
    }
  }

  return true;
}

export function buildAdvancedRailPlan(engine: CapytorioFactoryEngine): AdvancedRailPlan {
  // Idempotent adoption if Fluid Load & Fluid Unload already exist on the attached RailNetwork
  const existingStops = engine.railNetwork?.getAllTrainStops?.() ?? [];
  const hasLoad = existingStops.find((s) => s.name === 'Fluid Load');
  const hasUnload = existingStops.find((s) => s.name === 'Fluid Unload');
  if (hasLoad && hasUnload) {
    const origin = { gx: hasLoad.gx, gz: hasLoad.gz };
    return {
      ok: true,
      adopted: true,
      origin,
      stationBuilds: [],
      groundSegments: [],
      elevatedSegments: [],
      ramps: [],
      supports: [],
      stops: [],
      signals: [],
      groundTrackY: origin.gz - 2,
      elevatedOverpassX: origin.gx - 12,
      loadStopPos: origin,
      unloadStopPos: { gx: hasUnload.gx, gz: hasUnload.gz },
      loadTankPos: origin,
      unloadTankPos: { gx: hasUnload.gx, gz: hasUnload.gz },
      locoSpawnPos: origin,
      fluidWagonSpawnPos: origin,
    };
  }

  const liveZones = detectLiveFactoryZones(engine);
  attachLiveSpineExclusionsToZoneMap(engine, liveZones);
  const oreZones = detectRawOrePatchZones(CAPYTORIO_LANDING_PAD_GX, CAPYTORIO_LANDING_PAD_GZ, 160);

  let chosen = null as GridCoord | null;
  let bestScore = Infinity;
  let bestBehindPenalty = Infinity;

  for (const oreBuf of [3, 0]) {
    for (let radius = 14; radius <= 136; radius += 6) {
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
          const ovalRect: WorldRect = { gx: x0 - 14, gz: z0 - 21, width: 47, height: 55 };
          const behindPenalty = doesRectOverlapBehindModuleStrips(
            ovalRect,
            liveZones.behindModuleStrips
          )
            ? 80
            : 0;
          const dist = Math.hypot(
            x0 + 9 - CAPYTORIO_LANDING_PAD_GX,
            z0 + 13 - CAPYTORIO_LANDING_PAD_GZ
          );
          const score = dist + behindPenalty;
          if (score >= bestScore) continue;
          if (
            !isAdvancedRailSiteValid(
              engine,
              x0,
              z0,
              oreZones,
              oreBuf,
              liveZones.hardReservedRunways,
              liveZones.spineCorridorExcludeRects
            )
          ) {
            continue;
          }
          bestScore = score;
          bestBehindPenalty = behindPenalty;
          chosen = { gx: x0, gz: z0 };
        }
      }
      if (chosen && (bestBehindPenalty === 0 || radius >= 66)) break;
    }
    if (chosen && bestBehindPenalty === 0) break;
  }

  if (!chosen) {
    return {
      ok: false,
      adopted: false,
      blockedReason:
        'Could not find a clear dry site for the Advanced Railways 16-Direction Fluid Loop & Elevated Overpass.',
      origin: { gx: 0, gz: 0 },
      stationBuilds: [],
      groundSegments: [],
      elevatedSegments: [],
      ramps: [],
      supports: [],
      stops: [],
      signals: [],
      groundTrackY: 0,
      elevatedOverpassX: 0,
      loadStopPos: { gx: 0, gz: 0 },
      unloadStopPos: { gx: 0, gz: 0 },
      loadTankPos: { gx: 0, gz: 0 },
      unloadTankPos: { gx: 0, gz: 0 },
      locoSpawnPos: { gx: 0, gz: 0 },
      fluidWagonSpawnPos: { gx: 0, gz: 0 },
    };
  }

  const x0 = chosen.gx;
  const z0 = chosen.gz;
  const groundTrackY = z0;
  const elevatedOverpassX = x0 + 2;

  // Closed clockwise 16-direction oval loop:
  //   North leg: gz = z0 (Eastbound dir16 = 4) -> Fluid Load at (x0 + 14, z0 + 2)
  //   South leg: gz = z0 + 26 (Westbound dir16 = 12) -> Fluid Unload at (x0 + 4, z0 + 24)
  const groundSegments = buildAdvancedOvalSegments(x0, z0);

  // Non-colliding North-South Elevated Rail Overpass crossing cleanly OVER the North leg (gz = z0):
  //   North Ramp at (x0+2, z0-20, dir16=8 South): ground 0..9 -> z0-20..z0-11, elevated port at z0-4
  //   South Ramp at (x0+2, z0+20, dir16=0 North): ground 0..9 -> z0+20..z0+11, elevated port at z0+4 (6 tiles North of South leg z0+26!)
  //   Elevated straight bridge spans z0-4..z0+4, flanked by Rail Supports at z0-4 and z0+4.
  const ramps: AdvancedRailRampSpec[] = [
    { gx: elevatedOverpassX, gz: z0 - 20, dir16: 8 },
    { gx: elevatedOverpassX, gz: z0 + 20, dir16: 0 },
  ];
  const supports: GridCoord[] = [
    { gx: elevatedOverpassX, gz: z0 - 4 },
    { gx: elevatedOverpassX, gz: z0 + 4 },
  ];
  const elevatedSegments: AdvancedRailSegmentSpec[] = [];
  for (let gz = z0 - 4; gz <= z0 + 4; gz += 2) {
    elevatedSegments.push({
      gx: elevatedOverpassX,
      gz,
      dir16: 0,
      kind: 'straight',
      elevated: true,
    });
  }

  const loadStopPos = { gx: x0 + 14, gz: z0 + 2 };
  const unloadStopPos = { gx: x0 + 4, gz: z0 + 24 };
  const stops: AdvancedRailStopSpec[] = [
    { gx: loadStopPos.gx, gz: loadStopPos.gz, dir16: 4, name: 'Fluid Load' },
    { gx: unloadStopPos.gx, gz: unloadStopPos.gz, dir16: 12, name: 'Fluid Unload' },
  ];
  const signals: AdvancedRailSignalSpec[] = [
    { gx: x0, gz: z0 + 2, dir16: 4, elevated: false, isChain: true },
    { gx: x0 + 16, gz: z0 + 2, dir16: 4, elevated: false, isChain: false },
    { gx: x0 + 2, gz: z0 + 24, dir16: 12, elevated: false, isChain: false },
  ];

  // Exact Storage Tank corner-flange -> 1x2 Pump -> Fluid Wagon alignment:
  //   North Load: Wagon parks centered at (x0+6, z0). Pump at (x0+7, z0-3, dir=2) -> outlet (x0+7, z0-1) docks wagon,
  //     inlet (x0+7, z0-4) mates with Load Tank (3x3 at x0+5, z0-6) South-East flange (x0+7, z0-4)!
  //   South Unload: Wagon parks centered at (x0+12, z0+26). Pump at (x0+12, z0+28, dir=2) -> inlet (x0+12, z0+27) docks wagon,
  //     outlet (x0+12, z0+30) mates with Unload Tank (3x3 at x0+12, z0+30) North-West flange (x0+12, z0+30)!
  const loadTankPos = { gx: x0 + 5, gz: z0 - 6 };
  const unloadTankPos = { gx: x0 + 12, gz: z0 + 30 };
  const northSubPos = { gx: x0 + 10, gz: z0 - 4 };
  const southSubPos = { gx: x0 + 16, gz: z0 + 28 };
  const districtBounds: AdvancedSiteResult = {
    origin: { gx: x0 - 14, gz: z0 - 20 },
    width: 47,
    height: 54,
  };

  const stationBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'substation', northSubPos.gx, northSubPos.gz, 0, 'Fluid Load Terminal Substation', 'Powers the North Crude Oil loading pump and connects to your Main Electric Grid.'),
    makeBuild('generator', 'solar_panel', x0 + 13, z0 - 6, 0, 'Fluid Load Solar Panel', 'Energizes the North Fluid Wagon loading pump.'),
    makeBuild('chest', 'storage_tank', loadTankPos.gx, loadTankPos.gz, 0, 'Crude Oil Load Storage Tank', 'Staged with 10,000 Crude oil flanged straight into the Load Pump.'),
    makeBuild('chest', 'pump', x0 + 7, z0 - 3, 2, 'Fluid Wagon Load Pump', 'Snaps directly onto the parked Fluid Wagon port at Fluid Load (1,200 fluid/s).'),
    makeBuild('chest', 'big_electric_pole', x0 + 12, z0 + 12, 0, 'Rail Loop Power Bridge Pole', 'Links the North Load and South Unload terminal substations cleanly across the loop.'),
    makeBuild('chest', 'substation', southSubPos.gx, southSubPos.gz, 0, 'Fluid Unload Terminal Substation', 'Powers the South Crude Oil unloading pump.'),
    makeBuild('generator', 'solar_panel', x0 + 19, z0 + 28, 0, 'Fluid Unload Solar Panel', 'Supplies dedicated energy for the South unloading terminal.'),
    makeBuild('chest', 'storage_tank', unloadTankPos.gx, unloadTankPos.gz, 0, 'Crude Oil Unload Storage Tank', 'Receives delivered Crude oil from the automated Fluid Shuttle.'),
    makeBuild('chest', 'pump', x0 + 12, z0 + 28, 2, 'Fluid Wagon Unload Pump', 'Extracts Crude oil south out of the Fluid Wagon straight into the Unload Storage Tank.'),
    ...buildMainGridTieInPoles(
      engine,
      { gx: northSubPos.gx, gz: northSubPos.gz, toolId: 'substation' },
      districtBounds,
      'Advanced Rail'
    ),
  ];

  return {
    ok: true,
    adopted: false,
    origin: { gx: x0, gz: z0 },
    stationBuilds,
    groundSegments,
    elevatedSegments,
    ramps,
    supports,
    stops,
    signals,
    groundTrackY,
    elevatedOverpassX,
    loadStopPos,
    unloadStopPos,
    loadTankPos,
    unloadTankPos,
    locoSpawnPos: { gx: x0 + 14, gz: z0 },
    fluidWagonSpawnPos: { gx: x0 + 8, gz: z0 },
  };
}

// ============================================================================
// 5. Blueprints, Belt Planner, Upgrade Planner & Terraforming (`blueprints_planning`)
// ============================================================================

export interface BlueprintsPlanningPlan {
  ok: boolean;
  adopted: boolean;
  blockedReason?: string;
  origin: GridCoord;
  concreteTiles: GridCoord[];
  stampBuilds: PlannedMachineBuild[];
  twinOrigin: GridCoord;
  upgradeBox: { minGx: number; minGz: number; maxGx: number; maxGz: number };
}

export function buildBlueprintsPlanningPlan(engine: CapytorioFactoryEngine): BlueprintsPlanningPlan {
  // Idempotent adoption if the Blueprints & Upgrade Planner plaza already has marked twin Gear assemblers
  const existingMarked = engine
    .getMachineListReadonly()
    .filter((m) => m.variantItemId === 'assembling_machine_1' && m.recipeId === 'iron_gear_wheel' && Boolean(m.markedUpgradeVariant));
  if (existingMarked.length >= 2) {
    const first = existingMarked[0];
    return {
      ok: true,
      adopted: true,
      origin: { gx: first.gx, gz: first.gz },
      concreteTiles: [],
      stampBuilds: [],
      twinOrigin: { gx: first.gx + 7, gz: first.gz },
      upgradeBox: { minGx: first.gx, minGz: first.gz, maxGx: first.gx + 10, maxGz: first.gz + 6 },
    };
  }

  const site = findClearAdvancedTutorialSite(engine, 18, 12, 1);
  if (!site) {
    return {
      ok: false,
      adopted: false,
      blockedReason: 'Could not find a clear dry 18x12 site for the Blueprints & Terraforming Plaza.',
      origin: { gx: 0, gz: 0 },
      concreteTiles: [],
      stampBuilds: [],
      twinOrigin: { gx: 0, gz: 0 },
      upgradeBox: { minGx: 0, minGz: 0, maxGx: 0, maxGz: 0 },
    };
  }

  const ox = site.origin.gx;
  const oz = site.origin.gz;

  // Crisp 14x8 Refined Concrete factory plaza
  const concreteTiles: GridCoord[] = [];
  for (let dz = 1; dz <= 8; dz++) {
    for (let dx = 1; dx <= 14; dx++) {
      concreteTiles.push({ gx: ox + dx, gz: oz + dz });
    }
  }

  // Compact 5x5 Gear Stamp (West half of plaza: x = ox+2..ox+6, z = oz+2..oz+7, center = ox+4, oz+5)
  const stampBuilds: PlannedMachineBuild[] = [
    makeBuild('chest', 'medium_electric_pole', ox + 4, oz + 2, 0, 'Blueprint Stamp Power Pole', 'Included inside the stamp so every pasted copy auto-wires cleanly.'),
    makeBuild('belt', 'transport_belt', ox + 2, oz + 3, 1, 'Stamp Input Belt #1', 'Yellow starter belt — our Upgrade Planner step will mark this entire line for Red Fast Belt upgrade!'),
    makeBuild('belt', 'transport_belt', ox + 3, oz + 3, 1, 'Stamp Input Belt #2', 'Carries Iron plates past the Gear Assembler.'),
    makeBuild('belt', 'transport_belt', ox + 4, oz + 3, 1, 'Stamp Input Belt #3', 'Continues the input lane ready for tiling copies side-by-side.'),
    makeBuild('inserter', 'inserter', ox + 3, oz + 4, 2, 'Stamp Feed Inserter', 'Feeds Iron plates into the Gear Assembler.'),
    makeBuild('assembler', 'assembling_machine_1', ox + 2, oz + 5, 0, 'Stamp Gear Assembler', 'Crafts Iron gear wheels — also targeted by the Upgrade Planner for tier-up to Assembling Machine 2.', { recipeId: 'iron_gear_wheel' }),
    makeBuild('inserter', 'inserter', ox + 5, oz + 6, 1, 'Stamp Output Inserter', 'Drops gears onto the output lane.'),
    makeBuild('belt', 'transport_belt', ox + 6, oz + 6, 1, 'Stamp Output Belt', 'Outputs Iron gear wheels ready for Blueprint tiling.'),
  ];

  // `captureBlueprint` centers entries around the bounding-box center (ox+4, oz+5).
  // Pasting at (ox+11, oz+5) places the twin side-by-side at x = ox+9..ox+13, z = oz+2..oz+7,
  // 100% inside the 14x8 Refined Concrete plaza and upgradeBox!
  return {
    ok: true,
    adopted: false,
    origin: site.origin,
    concreteTiles,
    stampBuilds,
    twinOrigin: { gx: ox + 11, gz: oz + 5 },
    upgradeBox: {
      minGx: ox,
      minGz: oz,
      maxGx: ox + 17,
      maxGz: oz + 11,
    },
  };
}
