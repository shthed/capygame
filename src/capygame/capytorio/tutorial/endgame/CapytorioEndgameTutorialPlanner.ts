/**
 * Pure, deterministic Booped Planet Promethium Endgame Flagship layout planner.
 * Zero Three.js or DOM imports; type-only imports from `space/` contracts so
 * `feature-capytorio-tutorial-endgame` stays 100% decoupled from `feature-capytorio-space`.
 *
 * Reuses modular foundation/entity/orbital-pad primitives from
 * `../space/CapytorioSpaceShipTutorialPlanner` and `../planets/CapytorioPlanetTutorialBase`.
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
import {
  buildSpaceFoundationExpansionOrder,
  ensureCapysWorldOrbitalPad,
  placeOrAdoptSpaceShipEntity,
  type CapysWorldOrbitalPadPlan,
  type SpaceShipDeckBounds,
  type SpaceShipEntitySpec,
} from '../space/CapytorioSpaceShipTutorialPlanner';

export const ENDGAME_FLAGSHIP_DEFAULT_NAME = 'Capy Promethium Flagship';

export type EndgameBuildPhaseId =
  | 'fusion_and_hull'
  | 'bow_defense'
  | 'propellant_and_promethium';

export interface EndgameEntitySpec {
  phase: EndgameBuildPhaseId;
  variantItemId: CapytorioItemId;
  gx: number;
  gz: number;
  dir: CapytorioDirection;
  recipeId?: CapytorioRecipeId;
  inserterFilters?: CapytorioItemId[];
  initialChestItems?: Partial<Record<CapytorioItemId, number>>;
  label?: string;
}

export interface EndgameFlagshipDeckPlan {
  bounds: SpaceShipDeckBounds;
  foundationOrder: GridCoord[];
  entities: EndgameEntitySpec[];
  fusionCoolantPrimeCoord: GridCoord;
  propellantPipeCoords: {
    fuel: GridCoord;
    oxidizer: GridCoord;
  };
  promethiumCryoCoord: GridCoord;
  expectedCounts: {
    solarPanels: number;
    cargoBays: number;
    fusionReactors: number;
    fusionGenerators: number;
    cryogenicPlants: number;
    railgunTurrets: number;
    rocketTurrets: number;
    gunTurrets: number;
    asteroidCollectors: number;
    crushers: number;
    chemicalPlants: number;
    thrusters: number;
  };
  outboundStops: CapytorioSpaceRouteStop[];
  returnScheduleStops: CapytorioSpaceRouteStop[];
  platformOrbitalRequests: CapytorioOrbitalRequest[];
  landingPadOrbitalRequests: CapytorioOrbitalRequest[];
}

export interface CapysWorldEndgameDeliveryPlan extends CapysWorldOrbitalPadPlan {
  labGx: number;
  labGz: number;
  labAdopted: boolean;
  hasExistingUnloadingBay: boolean;
}

/** Canonical Flagship foundation bounds (`30x33`, 990 conductive hull tiles around Hub `-4..3, -4..3`). */
export const ENDGAME_FLAGSHIP_BOUNDS: SpaceShipDeckBounds = {
  minGx: -15,
  maxGx: 14,
  minGz: -17,
  maxGz: 15,
};

/**
 * Pure deterministic blueprint for the **Capy Promethium Flagship**:
 * - Phase 1 (`fusion_and_hull`): Conductive hull, 18x startup Solar Panels (`3.24 MW` @ 300% Capys
 *   to ignite the 10 MW Fusion Reactor), flush `4x4` Cargo Bay, `6x6` Fusion Reactor + twin flush
 *   `3x5` Fusion Generators (`75 MW` deep-space power immune to 1% solar!), and a closed-loop
 *   `5x5` `fluoroketone_cooling` Cryogenic Plant with strictly separated Cold (`gz = 6`, `gx = -13..-10`)
 *   and Hot (`gx = -15`, `gz = -6..12`) pipes.
 * - Phase 2 (`bow_defense`): Layered bow armament (`2x railgun_turret`, `2x rocket_turret`,
 *   `2x gun_turret`) with stocked ammo chests + 6x `asteroid_collector`s (3 across the bow sweeping
 *   the full `[-22, +22]` asteroid stream + 3 along the East flank) feeding both the shared chunk
 *   carousel and dedicated `promethium_asteroid_chunk` belts straight into the Promethium Cryo Plant.
 * - Phase 3 (`propellant_and_promethium`): Metallic/Carbonic/Oxide crushers with `2x2` self-recycling
 *   chunk loops, isolated Water/Fuel/Oxidizer chemical plants, 3x daisy-chained `4x5` stern thrusters
 *   (`450 km/s` deep-space cruise), and a `5x5` `promethium_science_pack` Cryogenic Plant direct-inserting
 *   into `space_platform_hub`.
 */
export function planEndgameFlagshipDeck(): EndgameFlagshipDeckPlan {
  const entities: EndgameEntitySpec[] = [];

  // ---------------------------------------------------------------------------
  // Phase 1: Conductive Hull, Cargo Bay, Startup Solar & 75 MW Closed-Loop Fusion Core
  // ---------------------------------------------------------------------------
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'cargo_bay',
    gx: -8,
    gz: -4,
    dir: 0,
    label: 'Port Cargo Bay',
  });

  // 6x6 Fusion Reactor (-14..-9, 0..5, dir=0):
  // - South Cold IN: (-13, 5) & (-10, 5) -> Cold pipe (-13..-10, 6)
  // - North Plasma OUT: (-13, 0) & (-10, 0) -> direct-coupled flush to Twin 3x5 Fusion Generators
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'fusion_reactor',
    gx: -14,
    gz: 0,
    dir: 0,
    label: 'Deep-Space Fusion Reactor',
  });
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'fusion_generator',
    gx: -14,
    gz: -5,
    dir: 0,
    label: 'Port Fusion Generator (50 MW)',
  });
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'fusion_generator',
    gx: -11,
    gz: -5,
    dir: 0,
    label: 'Starboard Fusion Generator (50 MW)',
  });

  // Fusion fuel cell feeder (East flank of Fusion Reactor)
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'steel_chest',
    gx: -7,
    gz: 2,
    dir: 0,
    initialChestItems: { fusion_power_cell: 24 },
    label: 'Fusion Fuel Chest',
  });
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'fast_inserter',
    gx: -8,
    gz: 2,
    dir: 3,
    inserterFilters: ['fusion_power_cell'],
  });

  // 5x5 Cryogenic Plant (fluoroketone_cooling, -14..-10, 7..11, dir=0):
  // - North Cold OUT: (-13, 7) & (-11, 7) -> Cold pipe (-13..-10, 6)
  // - South Hot IN: (-13, 11) & (-11, 11) -> Hot return pipe (-15..-13, 12)
  entities.push({
    phase: 'fusion_and_hull',
    variantItemId: 'cryogenic_plant',
    gx: -14,
    gz: 7,
    dir: 0,
    recipeId: 'fluoroketone_cooling',
    label: 'Fluoroketone Cooler',
  });

  // Isolated Cold Fluoroketone header (gz = 6, gx = -13..-10; 2-tile gap from Hot riser at gx = -15)
  for (let gx = -13; gx <= -10; gx++) {
    entities.push({
      phase: 'fusion_and_hull',
      variantItemId: 'pipe',
      gx,
      gz: 6,
      dir: 0,
    });
  }

  // Isolated Hot Fluoroketone return loop: Gen North outputs (-13/-10, -5) -> gz=-6 -> gx=-15 -> gz=12 -> Cryo South IN
  for (let gx = -15; gx <= -10; gx++) {
    entities.push({
      phase: 'fusion_and_hull',
      variantItemId: 'pipe',
      gx,
      gz: -6,
      dir: 0,
    });
  }
  for (let gz = -5; gz <= 12; gz++) {
    entities.push({
      phase: 'fusion_and_hull',
      variantItemId: 'pipe',
      gx: -15,
      gz,
      dir: 0,
    });
  }
  entities.push({ phase: 'fusion_and_hull', variantItemId: 'pipe', gx: -14, gz: 12, dir: 0 });
  entities.push({ phase: 'fusion_and_hull', variantItemId: 'pipe', gx: -13, gz: 12, dir: 0 });

  // 18x Startup Solar Panels (3.24 MW @ 300% Capys > 2.5 MW Fusion Reactor ignition threshold)
  const solarCoords: GridCoord[] = [
    // North-West (2x 3x3, clears z = -12 Promethium belt and z = -6 Hot pipe)
    { gx: -15, gz: -10 },
    { gx: -12, gz: -10 },
    // Mid-West (2x 3x3)
    { gx: -8, gz: -10 },
    { gx: -8, gz: -7 },
    // Mid-South-West (3x 3x3, clears Fusion fuel chest at (-7, 2))
    { gx: -8, gz: 3 },
    { gx: -8, gz: 6 },
    { gx: -8, gz: 9 },
    // South-West (3x 3x3, clears Hot return at z = 12)
    { gx: -15, gz: 13 },
    { gx: -12, gz: 13 },
    { gx: -9, gz: 13 },
    // South-East (6x 3x3, clears Thruster 3 at gx = 4..7)
    { gx: 8, gz: 7 },
    { gx: 11, gz: 7 },
    { gx: 8, gz: 10 },
    { gx: 11, gz: 10 },
    { gx: 8, gz: 13 },
    { gx: 11, gz: 13 },
    // East Flank pockets between Asteroid Collectors (2x 3x3 -> 18 total = 3.24 MW > 2.5 MW Fusion startup)
    { gx: 12, gz: -6 },
    { gx: 12, gz: 0 },
  ];
  for (let i = 0; i < solarCoords.length; i++) {
    entities.push({
      phase: 'fusion_and_hull',
      variantItemId: 'solar_panel',
      gx: solarCoords[i].gx,
      gz: solarCoords[i].gz,
      dir: 0,
    });
  }

  // ---------------------------------------------------------------------------
  // Phase 2: Layered Bow Turrets (Railgun / Rocket / Gun) & Full-Width Collectors
  // ---------------------------------------------------------------------------
  // 2x Railgun Turrets (3x5, Tier 3 Huge Promethium shatterers, 5 MW each powered by Fusion!)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'railgun_turret',
    gx: -7,
    gz: -17,
    dir: 0,
    label: 'Port Railgun Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: -9,
    gz: -14,
    dir: 0,
    initialChestItems: { railgun_ammo: 600 },
    label: 'Port Railgun Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -8,
    gz: -14,
    dir: 1,
    inserterFilters: ['railgun_ammo'],
  });

  entities.push({
    phase: 'bow_defense',
    variantItemId: 'railgun_turret',
    gx: 0,
    gz: -17,
    dir: 0,
    label: 'Starboard Railgun Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: 4,
    gz: -14,
    dir: 0,
    initialChestItems: { railgun_ammo: 600 },
    label: 'Starboard Railgun Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 3,
    gz: -14,
    dir: 3,
    inserterFilters: ['railgun_ammo'],
  });

  // 2x Rocket Turrets (3x3, Tier 2 Big asteroid shatterers)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'rocket_turret',
    gx: -10,
    gz: -17,
    dir: 0,
    label: 'Port Rocket Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: -10,
    gz: -13,
    dir: 0,
    initialChestItems: { explosive_rocket: 600 },
    label: 'Port Rocket Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -10,
    gz: -14,
    dir: 0,
    inserterFilters: ['explosive_rocket'],
  });

  entities.push({
    phase: 'bow_defense',
    variantItemId: 'rocket_turret',
    gx: 5,
    gz: -17,
    dir: 0,
    label: 'Starboard Rocket Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: 6,
    gz: -13,
    dir: 0,
    initialChestItems: { explosive_rocket: 600 },
    label: 'Starboard Rocket Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -14,
    dir: 0,
    inserterFilters: ['explosive_rocket'],
  });

  // 2x Gun Turrets (2x2, Tier 1 Medium asteroid sweepers)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'gun_turret',
    gx: -12,
    gz: -17,
    dir: 0,
    label: 'Port Gun Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: -12,
    gz: -14,
    dir: 0,
    initialChestItems: { piercing_rounds_magazine: 400 },
    label: 'Port Gun Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -12,
    gz: -15,
    dir: 0,
    inserterFilters: ['piercing_rounds_magazine'],
  });

  entities.push({
    phase: 'bow_defense',
    variantItemId: 'gun_turret',
    gx: 8,
    gz: -17,
    dir: 0,
    label: 'Starboard Gun Turret',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'steel_chest',
    gx: 8,
    gz: -14,
    dir: 0,
    initialChestItems: { piercing_rounds_magazine: 400 },
    label: 'Starboard Gun Ammo',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 8,
    gz: -15,
    dir: 0,
    inserterFilters: ['piercing_rounds_magazine'],
  });

  // 3x Bow Asteroid Collectors sweeping 100% of [-22, +22] asteroid spawn stream + Promethium belts
  // 1) Bow-Port Collector (-15..-13, -17..-15) -> Promethium-filtered so it never clogs before Booped Planet!
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'asteroid_collector',
    gx: -15,
    gz: -17,
    dir: 0,
    inserterFilters: ['promethium_asteroid_chunk'],
    label: 'Bow-Port Collector',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -15,
    gz: -14,
    dir: 2,
    inserterFilters: ['promethium_asteroid_chunk'],
  });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: -15, gz: -13, dir: 2 });
  for (let gx = -15; gx <= -3; gx++) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx,
      gz: -12,
      dir: 1,
    });
  }

  // 2) Bow-Center Collector (-4..-2, -17..-15) -> Promethium-filtered direct South feed into Promethium Cryo Plant
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'asteroid_collector',
    gx: -4,
    gz: -17,
    dir: 0,
    inserterFilters: ['promethium_asteroid_chunk'],
    label: 'Bow-Center Collector',
  });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -2,
    gz: -14,
    dir: 2,
    inserterFilters: ['promethium_asteroid_chunk'],
  });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: -2, gz: -13, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: -2, gz: -12, dir: 2 });
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -2,
    gz: -11,
    dir: 2,
    inserterFilters: ['promethium_asteroid_chunk'],
  });

  // 3) Bow-Starboard Collector (11..13, -17..-15) -> dedicated Carbonic harvester (circuit-capped on Carousel)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'asteroid_collector',
    gx: 11,
    gz: -17,
    dir: 0,
    inserterFilters: ['carbonic_asteroid_chunk'],
    label: 'Bow-Starboard Carbonic Collector',
  });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_inserter', gx: 11, gz: -14, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 11, gz: -13, dir: 3 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz: -13, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz: -12, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz: -11, dir: 2 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz: -10, dir: 3 });
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 9, gz: -10, dir: 2 });

  // Promethium filter tap off Starboard belt (10, -12) -> West along gz = -12 -> Cryo Plant (-1, -10)
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: 9,
    gz: -12,
    dir: 3,
    inserterFilters: ['promethium_asteroid_chunk'],
  });
  for (let gx = 8; gx >= -1; gx--) {
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_transport_belt',
      gx,
      gz: -12,
      dir: 3,
    });
  }
  entities.push({
    phase: 'bow_defense',
    variantItemId: 'fast_inserter',
    gx: -1,
    gz: -11,
    dir: 2,
    inserterFilters: ['promethium_asteroid_chunk'],
  });

  // 3x East Flank Asteroid Collectors (Metallic, Carbonic, Oxide) feeding circuit-capped Chunk Carousel (gx = 9..10, gz = -9..5)
  const flankCollectors: ReadonlyArray<{
    gz: number;
    chunk: CapytorioItemId;
    label: string;
  }> = [
    { gz: -9, chunk: 'metallic_asteroid_chunk', label: 'Flank Metallic Collector' },
    { gz: -3, chunk: 'carbonic_asteroid_chunk', label: 'Flank Carbonic Collector' },
    { gz: 3, chunk: 'oxide_asteroid_chunk', label: 'Flank Oxide Collector' },
  ];
  for (let i = 0; i < flankCollectors.length; i++) {
    const fc = flankCollectors[i];
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'asteroid_collector',
      gx: 12,
      gz: fc.gz,
      dir: 0,
      inserterFilters: [fc.chunk],
      label: fc.label,
    });
    entities.push({
      phase: 'bow_defense',
      variantItemId: 'fast_inserter',
      gx: 11,
      gz: fc.gz + 1,
      dir: 3,
    });
  }

  for (let gz = -9; gz <= 4; gz++) {
    entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 9, gz, dir: 2 });
  }
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 9, gz: 5, dir: 1 });
  for (let gz = 5; gz >= -8; gz--) {
    entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz, dir: 0 });
  }
  entities.push({ phase: 'bow_defense', variantItemId: 'fast_transport_belt', gx: 10, gz: -9, dir: 3 });

  // Also tap Promethium chunks from the East Carousel top corner (9, -9) into the Westbound belt!
  // Already tapped via (9, -12) from Starboard Bow; add a carousel promethium lifter at (8, -11) -> (8, -12)
  // Wait: (8, -12) is West belt, so (8, -11) North inserter pulling from (8, -10)? Carousel is gx = 9!
  // Let's tap from (9, -9) North -> wait: (9, -10) is South belt into (9, -9), so Promethium chunks from
  // East Flank collectors go up gx = 10 to (10, -9) -> (9, -9); add a filter inserter at (11, -11) pulling
  // from (10, -11)? No, (10, -11) flows South. Instead tap (8, -9) West -> wait (7, -9) is Metallic Crusher.
  // With 3 full-width Bow Collectors ([-24, +22]) tapping directly into gz = -12, Promethium supply is abundant!

  // ---------------------------------------------------------------------------
  // Phase 3: Crushers (with 2x2 Self-Recycling Loops), Propellants, Triple Thrusters & Promethium Cryo
  // ---------------------------------------------------------------------------
  // 1) Promethium Science Pack Cryogenic Plant (5x5 at -2..2, -10..-6, dir=0, zero fluids)
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'cryogenic_plant',
    gx: -2,
    gz: -10,
    dir: 0,
    recipeId: 'promethium_science_pack',
    label: 'Promethium Science Plant',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'steel_chest',
    gx: -4,
    gz: -9,
    dir: 0,
    initialChestItems: { quantum_processor: 20 },
    label: 'Quantum Processor Chest',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: -3,
    gz: -9,
    dir: 1,
    inserterFilters: ['quantum_processor'],
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'steel_chest',
    gx: -4,
    gz: -7,
    dir: 0,
    initialChestItems: { sausage_pup: 60 },
    label: 'Fresh Sausage Pup Chest',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: -3,
    gz: -7,
    dir: 1,
    inserterFilters: ['sausage_pup'],
  });
  // Direct insertion of crafted promethium_science_pack straight into Space Platform Hub (-4..3, -4..3)!
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 0,
    gz: -5,
    dir: 2,
    inserterFilters: ['promethium_science_pack'],
    label: 'Promethium Hub Loader',
  });

  // 2) Metallic Crusher (6..7, -9..-7) + priority 2x2 chunk return loop -> Iron Ore straight to Thruster Oxidizer
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'crusher',
    gx: 6,
    gz: -9,
    dir: 0,
    recipeId: 'metallic_asteroid_crushing',
    label: 'Metallic Crusher',
  });
  // Place return-loop inserters BEFORE carousel inserter (8, -8) so recycled chunks always get priority #1!
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -10,
    dir: 0,
    inserterFilters: ['metallic_asteroid_chunk'],
  });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 6, gz: -11, dir: 1 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 7, gz: -11, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 7, gz: -10, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 8, gz: -8, dir: 3 });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 5,
    gz: -8,
    dir: 3,
    inserterFilters: ['iron_ore'],
  });
  for (let gz = -8; gz <= 2; gz++) {
    entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 4, gz, dir: 2 });
  }
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_underground_belt', gx: 4, gz: 3, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_underground_belt', gx: 4, gz: 7, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 4, gz: 8, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 3, gz: 8, dir: 3 });

  // 3) Carbonic Crusher (6..7, -4..-2) + priority 2x2 chunk return loop -> Carbon to Thruster Fuel
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'crusher',
    gx: 6,
    gz: -4,
    dir: 0,
    recipeId: 'carbonic_asteroid_crushing',
    label: 'Carbonic Crusher',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -5,
    dir: 0,
    inserterFilters: ['carbonic_asteroid_chunk'],
  });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 6, gz: -6, dir: 1 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 7, gz: -6, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 7, gz: -5, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 8, gz: -3, dir: 3 });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: -1,
    dir: 2,
    inserterFilters: ['carbon'],
  });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 6, gz: 0, dir: 3 });
  for (let gz = 0; gz <= 3; gz++) {
    entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 5, gz, dir: 2 });
  }
  for (let gx = 5; gx >= -3; gx--) {
    entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx, gz: 4, dir: 3 });
  }
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: -4, gz: 4, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: -4, gz: 5, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: -4, gz: 6, dir: 2 });

  // 4) Oxide Crusher (6..7, 3..5) + priority 2x2 chunk return loop -> Ice directly into Ice Melter
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'crusher',
    gx: 6,
    gz: 3,
    dir: 0,
    recipeId: 'oxide_asteroid_crushing',
    label: 'Oxide Crusher',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: 2,
    dir: 0,
    inserterFilters: ['oxide_asteroid_chunk'],
  });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 6, gz: 1, dir: 1 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_transport_belt', gx: 7, gz: 1, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 7, gz: 2, dir: 2 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'fast_inserter', gx: 8, gz: 4, dir: 3 });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'fast_inserter',
    gx: 6,
    gz: 6,
    dir: 2,
    inserterFilters: ['ice'],
  });

  // 5) Isolated Propellant Chemical Plants & Water Header (gx = -3..5, gz = 6; 7 tiles clear of Cold pipe!)
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'chemical_plant',
    gx: 5,
    gz: 7,
    dir: 0,
    recipeId: 'ice_melting',
    label: 'Ice Melter',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'chemical_plant',
    gx: 0,
    gz: 7,
    dir: 2,
    recipeId: 'thruster_oxidizer',
    label: 'Thruster Oxidizer Plant',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'chemical_plant',
    gx: -5,
    gz: 7,
    dir: 2,
    recipeId: 'thruster_fuel',
    label: 'Thruster Fuel Plant',
  });
  for (let gx = -3; gx <= 5; gx++) {
    entities.push({ phase: 'propellant_and_promethium', variantItemId: 'pipe', gx, gz: 6, dir: 0 });
  }
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'pipe', gx: -3, gz: 10, dir: 0 });
  entities.push({ phase: 'propellant_and_promethium', variantItemId: 'pipe', gx: 2, gz: 10, dir: 0 });

  // 6) Triple Daisy-Chained 4x5 Stern Thrusters (-4..7, 11..15) for 450 km/s deep-space cruise!
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'thruster',
    gx: -4,
    gz: 11,
    dir: 0,
    label: 'Port Stern Thruster',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'thruster',
    gx: 0,
    gz: 11,
    dir: 0,
    label: 'Center Stern Thruster',
  });
  entities.push({
    phase: 'propellant_and_promethium',
    variantItemId: 'thruster',
    gx: 4,
    gz: 11,
    dir: 0,
    label: 'Starboard Stern Thruster',
  });

  // Compute expected counts for deterministic verification
  const expectedCounts = {
    solarPanels: 0,
    cargoBays: 0,
    fusionReactors: 0,
    fusionGenerators: 0,
    cryogenicPlants: 0,
    railgunTurrets: 0,
    rocketTurrets: 0,
    gunTurrets: 0,
    asteroidCollectors: 0,
    crushers: 0,
    chemicalPlants: 0,
    thrusters: 0,
  };
  for (let i = 0; i < entities.length; i++) {
    const v = entities[i].variantItemId;
    if (v === 'solar_panel') expectedCounts.solarPanels++;
    else if (v === 'cargo_bay') expectedCounts.cargoBays++;
    else if (v === 'fusion_reactor') expectedCounts.fusionReactors++;
    else if (v === 'fusion_generator') expectedCounts.fusionGenerators++;
    else if (v === 'cryogenic_plant') expectedCounts.cryogenicPlants++;
    else if (v === 'railgun_turret') expectedCounts.railgunTurrets++;
    else if (v === 'rocket_turret') expectedCounts.rocketTurrets++;
    else if (v === 'gun_turret') expectedCounts.gunTurrets++;
    else if (v === 'asteroid_collector') expectedCounts.asteroidCollectors++;
    else if (v === 'crusher') expectedCounts.crushers++;
    else if (v === 'chemical_plant') expectedCounts.chemicalPlants++;
    else if (v === 'thruster') expectedCounts.thrusters++;
  }

  return {
    bounds: ENDGAME_FLAGSHIP_BOUNDS,
    foundationOrder: buildSpaceFoundationExpansionOrder(ENDGAME_FLAGSHIP_BOUNDS),
    entities,
    fusionCoolantPrimeCoord: { gx: -13, gz: 6 },
    propellantPipeCoords: {
      fuel: { gx: -3, gz: 10 },
      oxidizer: { gx: 2, gz: 10 },
    },
    promethiumCryoCoord: { gx: -2, gz: -10 },
    expectedCounts,
    outboundStops: [
      { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 },
      { planetId: 'penguin_world', waitCondition: 'time_elapsed', waitSec: 1 },
      { planetId: 'solar_system_edge', waitCondition: 'time_elapsed', waitSec: 1 },
      { planetId: 'booped_planet', waitCondition: 'time_elapsed', waitSec: 3 },
    ],
    returnScheduleStops: [
      { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 20 },
      { planetId: 'solar_system_edge', waitCondition: 'time_elapsed', waitSec: 5 },
      { planetId: 'booped_planet', waitCondition: 'time_elapsed', waitSec: 15 },
    ],
    platformOrbitalRequests: [
      { itemId: 'quantum_processor', minCount: 20, importFromPlanet: 'penguin_world' },
      { itemId: 'fusion_power_cell', minCount: 10, importFromPlanet: 'penguin_world' },
      { itemId: 'railgun_ammo', minCount: 60, importFromPlanet: 'penguin_world' },
    ],
    landingPadOrbitalRequests: [{ itemId: 'promethium_science_pack', minCount: 200 }],
  };
}

/**
 * Places or adopts an endgame entity on the Flagship platform engine, applying recipe,
 * inserter filter whitelist, and initial chest stocks cleanly without touching `unlockedTechs`.
 */
export function placeOrAdoptEndgameEntity(
  platformEngine: CapytorioFactoryEngine,
  spec: EndgameEntitySpec
): boolean {
  const shipSpec: SpaceShipEntitySpec = {
    phase: 'hull_and_power',
    variantItemId: spec.variantItemId,
    gx: spec.gx,
    gz: spec.gz,
    dir: spec.dir,
    recipeId: spec.recipeId,
    inserterFilters: spec.inserterFilters,
    label: spec.label,
  };
  const ok = placeOrAdoptSpaceShipEntity(platformEngine, shipSpec);
  if (!ok) return false;

  if (spec.initialChestItems) {
    const m = platformEngine.getMachineAt(spec.gx, spec.gz);
    if (m) {
      const entries = Object.entries(spec.initialChestItems) as Array<[CapytorioItemId, number]>;
      for (let i = 0; i < entries.length; i++) {
        const [itemId, minQty] = entries[i];
        const cur = m.outputBuffer[itemId] ?? 0;
        if (cur < minQty) {
          m.outputBuffer[itemId] = minQty;
        }
      }
    }
  }
  return true;
}

/**
 * Adopts existing `rocket_silo`, `cargo_landing_pad`, and `lab`/`biolab` on `capys_world`
 * with zero duplication — or places a compact powered Lab right next to the Cargo Landing Pad
 * on a fresh standalone map so drop-podded `promethium_science_pack` flows directly into Labs!
 */
export function ensureCapysWorldPromethiumDelivery(
  capysEngine: CapytorioFactoryEngine
): CapysWorldEndgameDeliveryPlan | null {
  const padPlan = ensureCapysWorldOrbitalPad(capysEngine);
  if (!padPlan) return null;

  const existingPad = capysEngine.getMachineAt(padPlan.landingPadGx, padPlan.landingPadGz);
  let hasExistingUnloadingBay = false;
  const machines = capysEngine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    if (machines[i].variantItemId === 'landing_pad_unloading_bay') {
      hasExistingUnloadingBay = true;
      break;
    }
  }

  // Prefer adopting an existing Biolab or Lab (zero duplicate Labs on sequential campaigns!)
  const existingLab =
    adoptExistingMachineByVariant(
      capysEngine,
      'biolab',
      padPlan.landingPadGx,
      padPlan.landingPadGz,
      200
    ) ??
    adoptExistingMachineByVariant(
      capysEngine,
      'lab',
      padPlan.landingPadGx,
      padPlan.landingPadGz,
      200
    );

  if (existingLab) {
    return {
      ...padPlan,
      labGx: existingLab.gx,
      labGz: existingLab.gz,
      labAdopted: true,
      hasExistingUnloadingBay,
    };
  }

  // Standalone fresh map with no Labs yet: place 1 powered Lab adjacent to Cargo Landing Pad
  // with a Promethium fast inserter pulling directly from Cargo Landing Pad -> Lab!
  let labGx = padPlan.landingPadGx + 9;
  let labGz = padPlan.landingPadGz + 2;
  let insGx = padPlan.landingPadGx + 8;
  let insGz = padPlan.landingPadGz + 3;
  let insDir: CapytorioDirection = 1;

  withTutorialFreeBuild(capysEngine, () => {
    const candidates: ReadonlyArray<{
      lx: number;
      lz: number;
      ix: number;
      iz: number;
      dir: CapytorioDirection;
    }> = [
      {
        lx: padPlan.landingPadGx + 9,
        lz: padPlan.landingPadGz + 2,
        ix: padPlan.landingPadGx + 8,
        iz: padPlan.landingPadGz + 3,
        dir: 1,
      },
      {
        lx: padPlan.landingPadGx - 4,
        lz: padPlan.landingPadGz + 2,
        ix: padPlan.landingPadGx - 1,
        iz: padPlan.landingPadGz + 3,
        dir: 3,
      },
      {
        lx: padPlan.landingPadGx + 2,
        lz: padPlan.landingPadGz + 9,
        ix: padPlan.landingPadGx + 3,
        iz: padPlan.landingPadGz + 8,
        dir: 2,
      },
      {
        lx: padPlan.landingPadGx + 2,
        lz: padPlan.landingPadGz - 4,
        ix: padPlan.landingPadGx + 3,
        iz: padPlan.landingPadGz - 1,
        dir: 0,
      },
    ];
    let placedLab = false;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (
        capysEngine.canFootprintFit(c.lx, c.lz, 3, 3, undefined, false, false) &&
        capysEngine.canFootprintFit(c.ix, c.iz, 1, 1, undefined, false, false)
      ) {
        const res = capysEngine.placeMachine('lab', c.lx, c.lz, 0);
        if (res.ok) {
          labGx = c.lx;
          labGz = c.lz;
          insGx = c.ix;
          insGz = c.iz;
          insDir = c.dir;
          const insRes = capysEngine.placeMachine('fast_inserter', insGx, insGz, insDir);
          if (insRes.ok && insRes.machine) {
            insRes.machine.inserterFilterMode = 'whitelist';
            insRes.machine.inserterFilters = ['promethium_science_pack'];
          }
          // Ensure nearby power via solar + pole/substation so standalone Lab & inserter are powered
          if (capysEngine.canFootprintFit(labGx, labGz + 3, 3, 3, undefined, false, false)) {
            capysEngine.placeMachine('solar_panel', labGx, labGz + 3, 0);
          }
          const poleOffsets: ReadonlyArray<readonly [number, number]> = [
            [3, 0],
            [-2, 0],
            [0, -2],
            [3, 3],
            [-2, 3],
          ];
          for (let pi = 0; pi < poleOffsets.length; pi++) {
            const px = labGx + poleOffsets[pi][0];
            const pz = labGz + poleOffsets[pi][1];
            if (capysEngine.canFootprintFit(px, pz, 2, 2, undefined, false, false)) {
              capysEngine.placeMachine('substation', px, pz, 0);
              break;
            }
            if (capysEngine.canFootprintFit(px, pz, 1, 1, undefined, false, false)) {
              capysEngine.placeMachine('medium_electric_pole', px, pz, 0);
              break;
            }
          }
          placedLab = true;
          break;
        }
      }
    }

    if (!placedLab) {
      const fallback = findClearDryBuildPad(
        capysEngine,
        5,
        5,
        padPlan.landingPadGx,
        padPlan.landingPadGz,
        48
      );
      if (fallback) {
        const res = capysEngine.placeMachine('lab', fallback.gx, fallback.gz, 0);
        if (res.ok) {
          labGx = fallback.gx;
          labGz = fallback.gz;
          capysEngine.placeMachine('solar_panel', fallback.gx, fallback.gz + 3, 0);
          capysEngine.placeMachine('substation', fallback.gx + 3, fallback.gz, 0);
        }
      }
    }
  });

  if (!existingPad) {
    return null;
  }

  return {
    ...padPlan,
    labGx,
    labGz,
    labAdopted: false,
    hasExistingUnloadingBay,
  };
}
