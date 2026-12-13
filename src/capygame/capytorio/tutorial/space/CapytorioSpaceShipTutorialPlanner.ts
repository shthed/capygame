/**
 * Pure, deterministic Space Platform Interplanetary Transport Ship layout planner.
 * Zero Three.js or DOM imports; type-only imports from `space/` contracts so
 * `feature-capytorio-tutorial-spaceship` stays 100% decoupled from `feature-capytorio-space`.
 *
 * Designed as modular deck building blocks reusable by both:
 * - PR 6.1: Interplanetary Transport Ship (`capys_world <-> lava_world` & outer-planet science shuttle)
 * - PR 6.2: Booped Planet Promethium Endgame Flagship
 */

import type {
  CapytorioDirection,
  CapytorioItemId,
  CapytorioRecipeId,
} from '../../core/CapytorioData';
import type { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceRouteStop,
} from '../../space/CapytorioSpaceContracts';
import {
  adoptExistingMachineByVariant,
  findClearDryBuildPad,
} from '../planets/CapytorioPlanetTutorialBase';
import { withTutorialFreeBuild, type GridCoord } from '../CapytorioTutorialSpatialCore';

export const TRANSPORT_SHIP_DEFAULT_NAME = 'Capy Transport Ship';

export type SpaceShipBuildPhaseId =
  | 'hull_and_power'
  | 'bow_defense'
  | 'propellant_plant'
  | 'stern_thrusters'
  | 'orbital_logistics';

export interface SpaceShipEntitySpec {
  phase: SpaceShipBuildPhaseId;
  variantItemId: CapytorioItemId;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  recipeId?: CapytorioRecipeId;
  inserterFilters?: CapytorioItemId[];
  label?: string;
}

export interface SpaceShipDeckBounds {
  minGx: number;
  maxGx: number;
  minGz: number;
  maxGz: number;
}

export interface TransportShipDeckPlan {
  bounds: SpaceShipDeckBounds;
  foundationOrder: GridCoord[];
  entities: SpaceShipEntitySpec[];
  expectedCounts: {
    solarPanels: number;
    cargoBays: number;
    gunTurrets: number;
    asteroidCollectors: number;
    crushers: number;
    electricFurnaces: number;
    assemblers: number;
    chemicalPlants: number;
    thrusters: number;
    pipes: number;
  };
  platformOrbitalRequests: CapytorioOrbitalRequest[];
  landingPadOrbitalRequests: CapytorioOrbitalRequest[];
  routeStops: CapytorioSpaceRouteStop[];
}

export interface CapysWorldOrbitalPadPlan {
  siloGx: number;
  siloGz: number;
  siloAdopted: boolean;
  landingPadGx: number;
  landingPadGz: number;
  landingPadAdopted: boolean;
}

/** Canonical foundation hull bounds for the Interplanetary Transport Ship (`26x29`, 754 tiles). */
export const TRANSPORT_SHIP_BOUNDS: SpaceShipDeckBounds = {
  minGx: -11,
  maxGx: 14,
  minGz: -13,
  maxGz: 15,
};

/**
 * Generates an orthogonally connected outward expansion order from the starter `10x10`
 * platform foundation deck (`gx = -5..4, gz = -5..4`) covering `bounds`.
 * Every coordinate is guaranteed to touch an already-placed foundation tile.
 */
export function buildSpaceFoundationExpansionOrder(bounds: SpaceShipDeckBounds): GridCoord[] {
  const out: GridCoord[] = [];
  const starterMinX = -5;
  const starterMaxX = 4;
  const starterMinZ = -5;
  const starterMaxZ = 4;

  // 1. Expand North strip above starter deck row-by-row
  for (let gz = starterMinZ - 1; gz >= bounds.minGz; gz--) {
    for (let gx = starterMinX; gx <= starterMaxX; gx++) {
      out.push({ gx, gz });
    }
  }
  // 2. Expand South strip below starter deck row-by-row
  for (let gz = starterMaxZ + 1; gz <= bounds.maxGz; gz++) {
    for (let gx = starterMinX; gx <= starterMaxX; gx++) {
      out.push({ gx, gz });
    }
  }
  // 3. Expand West wing column-by-column across full North..South height
  for (let gx = starterMinX - 1; gx >= bounds.minGx; gx--) {
    for (let gz = bounds.minGz; gz <= bounds.maxGz; gz++) {
      out.push({ gx, gz });
    }
  }
  // 4. Expand East wing column-by-column across full North..South height
  for (let gx = starterMaxX + 1; gx <= bounds.maxGx; gx++) {
    for (let gz = bounds.minGz; gz <= bounds.maxGz; gz++) {
      out.push({ gx, gz });
    }
  }
  return out;
}

/**
 * Pure deterministic blueprint for the 5-phase Space Platform Interplanetary Transport Ship.
 * - Zero electric poles needed (conductive `space_platform_foundation` hull).
 * - Closed shared asteroid-chunk carousel feeding Metallic, Carbonic, and Oxide crushers.
 * - Dedicated 2x2 chunk self-recycling loop north of each crusher so 20% returned asteroid
 *   chunks loop back into the crusher with zero possibility of carousel-backpressure stall.
 * - Single Metallic crusher feeds both bow `firearm_magazine` gun-turret defense AND stern `thruster_oxidizer`.
 * - Three isolated fluid segments (Water header `gz = 6`, Fuel pipe `(-3, 10)`, Oxidizer pipe `(2, 10)`)
 *   feeding twin daisy-chained `4x5` stern thrusters with zero possibility of fluid mixing.
 */
export function planTransportShipDeck(): TransportShipDeckPlan {
  const entities: SpaceShipEntitySpec[] = [];

  // ---------------------------------------------------------------------------
  // Phase 1: Conductive Hull, 22x Solar Wings (3.96 MW @ 300% Capys) & 4x4 Cargo Bay
  // ---------------------------------------------------------------------------
  // Cargo Bay (4x4) flush against Space Platform Hub (-4..3, -4..3) West edge
  entities.push({
    phase: 'hull_and_power',
    variantItemId: 'cargo_bay',
    gx: -8,
    gz: -4,
    dir: 0,
    label: 'Port Cargo Bay',
  });

  const solarCoords: GridCoord[] = [
    // Far-West Solar Wing (9x 3x3)
    { gx: -11, gz: -13 },
    { gx: -11, gz: -10 },
    { gx: -11, gz: -7 },
    { gx: -11, gz: -4 },
    { gx: -11, gz: -1 },
    { gx: -11, gz: 2 },
    { gx: -11, gz: 5 },
    { gx: -11, gz: 8 },
    { gx: -11, gz: 11 },
    // Mid-West Solar Wing (7x 3x3, clears Cargo Bay at -8..-5, -4..-1)
    { gx: -8, gz: -10 },
    { gx: -8, gz: -7 },
    { gx: -8, gz: 0 },
    { gx: -8, gz: 3 },
    { gx: -8, gz: 6 },
    { gx: -8, gz: 9 },
    { gx: -8, gz: 12 },
    // North-East Solar Wing (2x 3x3, clears Metallic crusher 2x2 return loop at gx=6..7, gz=-11..-10)
    { gx: 8, gz: -13 },
    { gx: 11, gz: -13 },
    // South-East Solar Wing (4x 3x3)
    { gx: 8, gz: 7 },
    { gx: 11, gz: 7 },
    { gx: 8, gz: 10 },
    { gx: 11, gz: 10 },
  ];
  for (let i = 0; i < solarCoords.length; i++) {
    entities.push({
      phase: 'hull_and_power',
      variantItemId: 'solar_panel',
      gx: solarCoords[i].gx,
      gz: solarCoords[i].gz,
      dir: 0,
    });
  }

  // ---------------------------------------------------------------------------
  // Phase 2: Bow Turrets + Collectors + Shared Chunk Carousel + Metallic -> Ammo Line
  // ---------------------------------------------------------------------------
  // 3x Bow Gun Turrets (2x2) across nose gz = -13..-12
  const bowTurretXs = [-3, 0, 3];
  for (let i = 0; i < bowTurretXs.length; i++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'gun_turret',
      gx: bowTurretXs[i],
      gz: -13,
      dir: 0,
      label: `Bow Gun Turret ${i + 1}`,
    });
  }
  // Ammo feed belt along gz = -10 heading East (-3..3) + 3x North-facing fast inserters
  for (let gx = -3; gx <= 3; gx++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx,
      gz: -10,
      dir: 1,
    });
  }
  for (let i = 0; i < bowTurretXs.length; i++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_inserter',
      gx: bowTurretXs[i],
      gz: -11,
      dir: 0,
    });
  }

  // 3x Perimeter Asteroid Collectors (3x3) along East flank gx = 12..14
  const collectorZs = [-9, -3, 3];
  for (let i = 0; i < collectorZs.length; i++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'asteroid_collector',
      gx: 12,
      gz: collectorZs[i],
      dir: 0,
      label: `Asteroid Collector ${i + 1}`,
    });
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_inserter',
      gx: 11,
      gz: collectorZs[i] + 1,
      dir: 3,
    });
  }

  // Closed shared chunk carousel (gx = 9..10, gz = -9..5) so every collector feeds all 3 crushers
  for (let gz = -9; gz <= 4; gz++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx: 9,
      gz,
      dir: 2,
    });
  }
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_transport_belt',
    gx: 9,
    gz: 5,
    dir: 1,
  });
  for (let gz = 5; gz >= -8; gz--) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx: 10,
      gz,
      dir: 0,
    });
  }
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_transport_belt',
    gx: 10,
    gz: -9,
    dir: 3,
  });

  // Metallic Crusher (2x3 at 6..7, -9..-7) + 2x2 chunk self-recycling loop at (6..7, -11..-10)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'crusher',
    gx: 6,
    gz: -9,
    dir: 0,
    recipeId: 'metallic_asteroid_crushing',
    label: 'Metallic Asteroid Crusher',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 8,
    gz: -8,
    dir: 3,
  });
  // Self-recycling 20% returned metallic_asteroid_chunk loop (net -0.8 chunks/craft -> never stalls)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -10,
    dir: 0,
    inserterFilters: ['metallic_asteroid_chunk'],
  });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 6, gz: -11, dir: 1 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 7, gz: -11, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_inserter', gx: 7, gz: -10, dir: 2 });

  // Iron Ore output inserter (whitelist iron_ore so returned chunks stay on the north loop)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 5,
    gz: -8,
    dir: 3,
    inserterFilters: ['iron_ore'],
  });
  // Shared iron_ore belt running South along gx = 4 (-8..2)
  for (let gz = -8; gz <= 2; gz++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx: 4,
      gz,
      dir: 2,
    });
  }
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'electric_furnace',
    gx: 0,
    gz: -8,
    dir: 0,
    label: 'Orbital Smelter',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 3,
    gz: -7,
    dir: 3,
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'assembling_machine_2',
    gx: -4,
    gz: -8,
    dir: 0,
    recipeId: 'firearm_magazine',
    label: 'Ammo Assembler',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -1,
    gz: -7,
    dir: 3,
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -3,
    gz: -9,
    dir: 0,
  });

  // ---------------------------------------------------------------------------
  // Phase 3: Oxide & Carbonic Crushers + Propellant Chemical Plants (Zero Fluid Mixing)
  // ---------------------------------------------------------------------------
  // Carbonic Crusher (6..7, -4..-2) + 2x2 chunk self-recycling loop at (6..7, -6..-5)
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'crusher',
    gx: 6,
    gz: -4,
    dir: 0,
    recipeId: 'carbonic_asteroid_crushing',
    label: 'Carbonic Asteroid Crusher',
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 8,
    gz: -3,
    dir: 3,
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -5,
    dir: 0,
    inserterFilters: ['carbonic_asteroid_chunk'],
  });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 6, gz: -6, dir: 1 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 7, gz: -6, dir: 2 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_inserter', gx: 7, gz: -5, dir: 2 });

  // Carbon output inserter (whitelist carbon) -> belt (6,0) W -> (5,0..3) S -> (5,4..-3,4) W -> (-4,4..5) S -> (-4,6) S
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -1,
    dir: 2,
    inserterFilters: ['carbon'],
  });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 6, gz: 0, dir: 3 });
  for (let gz = 0; gz <= 3; gz++) {
    entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 5, gz, dir: 2 });
  }
  for (let gx = 5; gx >= -3; gx--) {
    entities.push({
      phase: 'propellant_plant',
      variantItemId: 'fast_transport_belt',
      gx,
      gz: 4,
      dir: 3,
    });
  }
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: -4, gz: 4, dir: 2 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: -4, gz: 5, dir: 2 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_inserter', gx: -4, gz: 6, dir: 2 });

  // Oxide Crusher (6..7, 3..5) + 2x2 chunk self-recycling loop at (6..7, 1..2) -> direct inserter (6,6) S -> ice_melting
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'crusher',
    gx: 6,
    gz: 3,
    dir: 0,
    recipeId: 'oxide_asteroid_crushing',
    label: 'Oxide Asteroid Crusher',
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 8,
    gz: 4,
    dir: 3,
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: 2,
    dir: 0,
    inserterFilters: ['oxide_asteroid_chunk'],
  });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 6, gz: 1, dir: 1 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_transport_belt', gx: 7, gz: 1, dir: 2 });
  entities.push({ phase: 'propellant_plant', variantItemId: 'fast_inserter', gx: 7, gz: 2, dir: 2 });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: 6,
    dir: 2,
    inserterFilters: ['ice'],
  });

  // Iron Ore underground hop under Carbon belt (gz = 4) and Water pipe (gz = 6): (4,3) -> (4,7) -> (4,8)
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_underground_belt',
    gx: 4,
    gz: 3,
    dir: 2,
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_underground_belt',
    gx: 4,
    gz: 7,
    dir: 2,
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_transport_belt',
    gx: 4,
    gz: 8,
    dir: 2,
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'fast_inserter',
    gx: 3,
    gz: 8,
    dir: 3,
  });

  // 3x Chemical Plants:
  // - ice_melting (dir = 0) outputs Water North into gz = 6 header at (5, 7)
  // - thruster_oxidizer (dir = 2) intakes Water North at (0,7)/(2,7), outputs Oxidizer South at (2,9)
  // - thruster_fuel (dir = 2) intakes Water North at (-3,7), outputs Fuel South at (-3,9)
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'chemical_plant',
    gx: 5,
    gz: 7,
    dir: 0,
    recipeId: 'ice_melting',
    label: 'Ice Melter',
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'chemical_plant',
    gx: 0,
    gz: 7,
    dir: 2,
    recipeId: 'thruster_oxidizer',
    label: 'Thruster Oxidizer Plant',
  });
  entities.push({
    phase: 'propellant_plant',
    variantItemId: 'chemical_plant',
    gx: -5,
    gz: 7,
    dir: 2,
    recipeId: 'thruster_fuel',
    label: 'Thruster Fuel Plant',
  });

  // Isolated Water Header Pipe along gz = 6 (-3..5)
  for (let gx = -3; gx <= 5; gx++) {
    entities.push({
      phase: 'propellant_plant',
      variantItemId: 'pipe',
      gx,
      gz: 6,
      dir: 0,
    });
  }

  // ---------------------------------------------------------------------------
  // Phase 4: Twin Daisy-Chained Stern Thrusters (4x5, dir = 0) + Isolated Fuel & Oxidizer Pipes
  // ---------------------------------------------------------------------------
  entities.push({
    phase: 'stern_thrusters',
    variantItemId: 'thruster',
    gx: -4,
    gz: 11,
    dir: 0,
    label: 'Port Stern Thruster',
  });
  entities.push({
    phase: 'stern_thrusters',
    variantItemId: 'thruster',
    gx: 0,
    gz: 11,
    dir: 0,
    label: 'Starboard Stern Thruster',
  });
  // Isolated Fuel pipe (-3, 10) -> Thruster West top fuel port (-3, 11)
  entities.push({
    phase: 'stern_thrusters',
    variantItemId: 'pipe',
    gx: -3,
    gz: 10,
    dir: 0,
  });
  // Isolated Oxidizer pipe (2, 10) -> Thruster East top oxidizer port (2, 11)
  entities.push({
    phase: 'stern_thrusters',
    variantItemId: 'pipe',
    gx: 2,
    gz: 10,
    dir: 0,
  });

  // ---------------------------------------------------------------------------
  // Phase 5: Orbital Science-Pack Requests & Round-Trip Route
  // ---------------------------------------------------------------------------
  const platformOrbitalRequests: CapytorioOrbitalRequest[] = [
    { itemId: 'space_platform_foundation', minCount: 20, importFromPlanet: 'capys_world' },
    { itemId: 'metallurgic_science_pack', minCount: 20, importFromPlanet: 'lava_world' },
    { itemId: 'electromagnetic_science_pack', minCount: 20, importFromPlanet: 'zappy_world' },
    { itemId: 'agricultural_science_pack', minCount: 20, importFromPlanet: 'swamp_world' },
    { itemId: 'cryogenic_science_pack', minCount: 20, importFromPlanet: 'penguin_world' },
  ];

  const landingPadOrbitalRequests: CapytorioOrbitalRequest[] = [
    { itemId: 'space_science_pack', minCount: 20 },
    { itemId: 'metallurgic_science_pack', minCount: 20 },
    { itemId: 'electromagnetic_science_pack', minCount: 20 },
    { itemId: 'agricultural_science_pack', minCount: 20 },
    { itemId: 'cryogenic_science_pack', minCount: 20 },
  ];

  const routeStops: CapytorioSpaceRouteStop[] = [
    { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 3 },
    { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 3 },
  ];

  return {
    bounds: TRANSPORT_SHIP_BOUNDS,
    foundationOrder: buildSpaceFoundationExpansionOrder(TRANSPORT_SHIP_BOUNDS),
    entities,
    expectedCounts: {
      solarPanels: solarCoords.length,
      cargoBays: 1,
      gunTurrets: bowTurretXs.length,
      asteroidCollectors: collectorZs.length,
      crushers: 3,
      electricFurnaces: 1,
      assemblers: 1,
      chemicalPlants: 3,
      thrusters: 2,
      pipes: 11,
    },
    platformOrbitalRequests,
    landingPadOrbitalRequests,
    routeStops,
  };
}

/**
 * Places or adopts a single ship entity on a space platform engine, preserving
 * existing identical machines on re-run and stamping `tutorialRecipeBypass` when needed.
 */
export function placeOrAdoptSpaceShipEntity(
  platformEngine: CapytorioFactoryEngine,
  spec: SpaceShipEntitySpec
): boolean {
  const applyFilters = (machine: { inserterFilterMode?: 'whitelist' | 'blacklist'; inserterFilters?: CapytorioItemId[] } | undefined) => {
    if (machine && spec.inserterFilters && spec.inserterFilters.length > 0) {
      machine.inserterFilterMode = 'whitelist';
      machine.inserterFilters = [...spec.inserterFilters];
    }
  };
  const existing = platformEngine.getMachineAt(spec.gx, spec.gz);
  if (existing && existing.variantItemId === spec.variantItemId) {
    if (spec.recipeId) {
      existing.tutorialRecipeBypass = true;
      if (existing.recipeId !== spec.recipeId) {
        withTutorialFreeBuild(platformEngine, () => {
          platformEngine.setAssemblerRecipeAt(existing.gx, existing.gz, spec.recipeId!);
        });
      }
    }
    applyFilters(existing);
    return true;
  }
  return withTutorialFreeBuild(platformEngine, () => {
    const res = platformEngine.placeMachine(
      spec.variantItemId as Parameters<CapytorioFactoryEngine['placeMachine']>[0],
      spec.gx,
      spec.gz,
      spec.dir,
      spec.recipeId
    );
    if (res.ok && spec.recipeId && res.machine && res.machine.recipeId !== spec.recipeId) {
      platformEngine.setAssemblerRecipeAt(res.machine.gx, res.machine.gz, spec.recipeId);
    }
    if (res.ok) {
      applyFilters(res.machine);
    }
    return res.ok;
  });
}

/**
 * Adopts existing `rocket_silo` (9x9) and `cargo_landing_pad` (8x8) on `capys_world`
 * with zero duplication when running sequentially after Space Science; on fresh blank
 * maps, auto-places them on a clear dry pad outside the `(0, 0)` Home Landing Pad.
 */
export function ensureCapysWorldOrbitalPad(
  capysEngine: CapytorioFactoryEngine
): CapysWorldOrbitalPadPlan | null {
  const existingSilo = adoptExistingMachineByVariant(capysEngine, 'rocket_silo', 0, 0, 140);
  const existingPad = adoptExistingMachineByVariant(capysEngine, 'cargo_landing_pad', 0, 0, 140);

  let siloGx = existingSilo ? existingSilo.gx : 0;
  let siloGz = existingSilo ? existingSilo.gz : 0;
  let siloAdopted = Boolean(existingSilo);

  let padGx = existingPad ? existingPad.gx : 0;
  let padGz = existingPad ? existingPad.gz : 0;
  let padAdopted = Boolean(existingPad);

  if (!existingSilo || !existingPad) {
    const ok = withTutorialFreeBuild(capysEngine, () => {
      if (!existingSilo) {
        const pad = findClearDryBuildPad(capysEngine, 11, 11, 20, 20, 96, { step: 2 });
        if (!pad) return false;
        const placed = capysEngine.placeMachine('rocket_silo', pad.gx + 1, pad.gz + 1, 0);
        if (!placed.ok || !placed.machine) return false;
        siloGx = placed.machine.gx;
        siloGz = placed.machine.gz;
        siloAdopted = false;
      }

      if (!existingPad) {
        const pad = findClearDryBuildPad(capysEngine, 10, 10, siloGx + 12, siloGz, 96, { step: 2 });
        if (!pad) return false;
        const placed = capysEngine.placeMachine('cargo_landing_pad', pad.gx + 1, pad.gz + 1, 0);
        if (!placed.ok || !placed.machine) return false;
        padGx = placed.machine.gx;
        padGz = placed.machine.gz;
        padAdopted = false;
      }

      return true;
    });
    if (!ok) return null;
  }

  return {
    siloGx,
    siloGz,
    siloAdopted,
    landingPadGx: padGx,
    landingPadGz: padGz,
    landingPadAdopted: padAdopted,
  };
}

/**
 * Seeds starter orbital cargo inside the Rocket Silo when empty so standalone
 * Space Ship tutorial launches always deliver live cargo to the ship's Hub.
 */
export function ensureSiloStarterCargo(
  capysEngine: CapytorioFactoryEngine,
  siloGx: number,
  siloGz: number,
  items: ReadonlyArray<{ itemId: CapytorioItemId; count: number }>
): boolean {
  const silo = capysEngine.getMachineAt(siloGx, siloGz);
  if (!silo || silo.variantItemId !== 'rocket_silo') return false;
  const siloState = capysEngine.orbitalLogistics?.ensureSiloState(silo);
  if (!siloState) return false;
  let hasAny = false;
  for (const key in siloState.cargoInventory) {
    if ((siloState.cargoInventory[key as CapytorioItemId] ?? 0) > 0) {
      hasAny = true;
      break;
    }
  }
  if (!hasAny) {
    for (let i = 0; i < items.length; i++) {
      const entry = items[i];
      siloState.cargoInventory[entry.itemId] =
        (siloState.cargoInventory[entry.itemId] ?? 0) + entry.count;
    }
  }
  return true;
}
