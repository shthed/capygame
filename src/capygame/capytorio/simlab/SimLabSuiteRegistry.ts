/**
 * Registry of all 24 Capytorio 3D simulation unit-test suites runnable inside
 * the in-game Sim Lab, plus optional curated display titles, plain-English
 * summaries, and camera hints for featured showcase tests.
 *
 * Each suite uses a dedicated dynamic `import()` so Vite emits an isolated
 * lazy chunk (`simlab-suite-<id>-*.js`, 0 KB cold-boot impact, <= 500 KB each).
 */

export type SimLabSuiteCategory =
  | 'core'
  | 'power_fluid_heat'
  | 'automation_rails'
  | 'wildlife'
  | 'space_age'
  | 'blueprints_worldgen'
  | 'tutorials';

export type SimLabRequiredTier = 'rails' | 'space' | 'planets';

export interface SimLabSuiteDescriptor {
  id: string;
  title: string;
  shortTitle: string;
  category: SimLabSuiteCategory;
  summary: string;
  sourceFile: string;
  requiredTiers: readonly SimLabRequiredTier[];
  isHeavyTutorial?: boolean;
  load: () => Promise<unknown>;
}

export interface SimLabCuratedHighlight {
  id: string;
  suiteId: string;
  /** Case-insensitive substring matched against the real `test(...)` name in the suite. */
  matchNameSubstr: string;
  title: string;
  summary: string;
  badge: string;
  cameraZoomDist?: number;
}

export const SIMLAB_CATEGORY_LABELS: Readonly<Record<SimLabSuiteCategory, string>> = {
  core: 'Core Factory & Logistics',
  power_fluid_heat: 'Power, Fluids & Thermal',
  automation_rails: 'Circuits, Bots & Railways',
  wildlife: 'Sausage Dogs & Trees',
  space_age: 'Space Age & Orbital',
  blueprints_worldgen: 'Blueprints & MapGen',
  tutorials: 'Autopilot Tutorials',
};

export const SIMLAB_SUITES: readonly SimLabSuiteDescriptor[] = [
  // --- Core Factory & Logistics ---
  {
    id: 'factory-core',
    title: 'Core Factory Engine',
    shortTitle: 'Factory Core',
    category: 'core',
    summary: 'Drills, transport belts, undergrounds, splitters, inserters, furnaces, assemblers, labs, beacons, and modules.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts',
    requiredTiers: ['rails', 'space', 'planets'],
    load: () => import('../sim/CapytorioFactoryEngine.test.ts'),
  },
  {
    id: 'phase-0b',
    title: 'Multi-Surface Universe & Hydration',
    shortTitle: 'Multi-Surface',
    category: 'core',
    summary: 'Multi-surface CapytorioUniverseManager switching, serialization, and factory state hydration.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioPhase0B.test.ts',
    requiredTiers: ['rails', 'space', 'planets'],
    load: () => import('../sim/CapytorioPhase0B.test.ts'),
  },
  {
    id: 'qol',
    title: 'QoL, Smart-Drag & Pathfinder',
    shortTitle: 'QoL & Smart-Drag',
    category: 'core',
    summary: 'Smart-drag placement, hero pathfinding, underground belt transit, and planet kernel interactions.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts',
    requiredTiers: ['planets'],
    load: () => import('../sim/CapytorioQolImprovements.test.ts'),
  },
  {
    id: 'ups-opt',
    title: 'UPS Scheduler & Active Chunks',
    shortTitle: 'UPS & Opt',
    category: 'core',
    summary: 'Fixed 60 UPS time-budgeted scheduling, spatial hash queries, and multi-surface throughput.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts',
    requiredTiers: ['rails'],
    load: () => import('../sim/CapytorioUpsAndOptimization.test.ts'),
  },
  {
    id: 'pollution',
    title: 'Pollution Grid & Diffusion',
    shortTitle: 'Pollution',
    category: 'core',
    summary: 'Chunk-level pollution emission, neighbor diffusion, and tree/terrain absorption stepping.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioPollutionGrid.test.ts',
    requiredTiers: [],
    load: () => import('../sim/CapytorioPollutionGrid.test.ts'),
  },
  {
    id: 'stats-history',
    title: 'Production & Power Telemetry',
    shortTitle: 'Stats History',
    category: 'core',
    summary: 'Ring-buffer production, consumption, fluid, and electric power graphs driven by live machines.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts',
    requiredTiers: [],
    load: () => import('../networks/CapytorioStatsHistory.test.ts'),
  },

  // --- Power, Fluids & Thermal ---
  {
    id: 'electric',
    title: 'Electric Power Networks',
    shortTitle: 'Electric Grid',
    category: 'power_fluid_heat',
    summary: 'Power poles, grid merging/splitting, solar & accumulator charge cycles, and brownout throttling.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioElectricNetwork.test.ts',
    requiredTiers: [],
    load: () => import('../networks/CapytorioElectricNetwork.test.ts'),
  },
  {
    id: 'fluid',
    title: 'Fluid Networks, Steam & Oil',
    shortTitle: 'Fluid & Oil',
    category: 'power_fluid_heat',
    summary: 'Offshore pumps, boilers, steam engines, pipes, underground pipes, refineries, chemical plants, and fluid wagons.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts',
    requiredTiers: ['rails'],
    load: () => import('../networks/CapytorioFluidNetwork.test.ts'),
  },
  {
    id: 'heat-quality',
    title: 'Nuclear Heat & Quality',
    shortTitle: 'Nuclear & Quality',
    category: 'power_fluid_heat',
    summary: 'Nuclear reactor neighbor bonuses, heat pipes, heat exchangers, quality tiers, beacons, and recyclers.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioHeatAndQuality.test.ts',
    requiredTiers: [],
    load: () => import('../networks/CapytorioHeatAndQuality.test.ts'),
  },

  // --- Automation, Rails & Vehicles ---
  {
    id: 'circuits-bots',
    title: 'Circuit Networks & Bots',
    shortTitle: 'Circuits & Bots',
    category: 'automation_rails',
    summary: 'Red/green wires, combinators, RGB lamps, wireless radar bus, beeports, logistic & construction bots.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioCircuitsAndBots.test.ts',
    requiredTiers: [],
    load: () => import('../networks/CapytorioCircuitsAndBots.test.ts'),
  },
  {
    id: 'railways-vehicles',
    title: '16-Dir & Elevated Railways',
    shortTitle: 'Railways & Trains',
    category: 'automation_rails',
    summary: 'Ground & elevated rails, ramps, supports, chain/rail signal blocks, locomotives, wagons, interrupts, and vehicles.',
    sourceFile: 'src/capygame/capytorio/rail/CapytorioRailwaysAndVehicles.test.ts',
    requiredTiers: ['rails'],
    load: () => import('../rail/CapytorioRailwaysAndVehicles.test.ts'),
  },
  {
    id: 'tiles-cliffs',
    title: 'Surface Tiles & Cliffs',
    shortTitle: 'Tiles & Cliffs',
    category: 'automation_rails',
    summary: 'Landfill, concrete speed boosts, cliff explosives, and terrain terraforming rules.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts',
    requiredTiers: ['rails', 'planets'],
    load: () => import('../networks/CapytorioTilesAndCliffs.test.ts'),
  },
  {
    id: 'equipment-arsenal',
    title: 'Equipment Grid & Defense',
    shortTitle: 'Equipment & Turrets',
    category: 'automation_rails',
    summary: 'Personal armor grids, turrets, vehicles, and non-lethal defensive deterrence against Meadow Sausage Dogs.',
    sourceFile: 'src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts',
    requiredTiers: ['rails', 'planets'],
    load: () => import('../networks/CapytorioEquipmentAndArsenal.test.ts'),
  },

  // --- Wildlife & Environment ---
  {
    id: 'sausage-dogs',
    title: 'Meadow Sausage Dogs',
    shortTitle: 'Sausage Dogs',
    category: 'wildlife',
    summary: 'Non-lethal Sausage Dog packs, kennels, belt orange raids, PBD spine growth, boop/shoo, and turret deterrents.',
    sourceFile: 'src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts',
    requiredTiers: [],
    load: () => import('../dogs/CapytorioSausageDogs.test.ts'),
  },
  {
    id: 'fallen-trees',
    title: 'Felled Rolling Trees & Dogs',
    shortTitle: 'Felled Trees',
    category: 'wildlife',
    summary: 'Clearing citrus trees into rolling felled logs, machine footprint shoving, and dog interactions.',
    sourceFile: 'src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts',
    requiredTiers: [],
    load: () => import('../dogs/CapytorioFallenTreesAndDogs.test.ts'),
  },

  // --- Space Age & Orbital ---
  {
    id: 'planets-wave-1',
    title: 'Space Age: Lava World & Zappy World',
    shortTitle: 'Lava & Zappy',
    category: 'space_age',
    summary: 'Lava World magma/calcite foundries and Zappy World lightning harvesters & scrap recycling.',
    sourceFile: 'src/capygame/capytorio/planets/CapytorioPlanetsWave1.test.ts',
    requiredTiers: ['rails', 'planets'],
    load: () => import('../planets/CapytorioPlanetsWave1.test.ts'),
  },
  {
    id: 'planets-wave-2',
    title: 'Space Age: Swamp World & Penguin World',
    shortTitle: 'Swamp & Penguin',
    category: 'space_age',
    summary: 'Swamp World spoilage/biochambers and Penguin World cryo freezing & heating towers.',
    sourceFile: 'src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts',
    requiredTiers: ['planets'],
    load: () => import('../planets/CapytorioPlanetsWave2.test.ts'),
  },
  {
    id: 'space-remote',
    title: 'Space Platforms & Remote View',
    shortTitle: 'Space Platforms',
    category: 'space_age',
    summary: 'Zero-gravity platform foundations, asteroid collectors, dual-propellant thrusters, and orbital logistics.',
    sourceFile: 'src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts',
    requiredTiers: ['space', 'planets'],
    load: () => import('../sim/CapytorioSpaceAndRemoteView.test.ts'),
  },

  // --- Blueprints & World Gen ---
  {
    id: 'blueprints',
    title: 'Factorio 2.0 Blueprint Parity',
    shortTitle: 'Blueprints',
    category: 'blueprints_worldgen',
    summary: 'Blueprint encoding, decoding, parametrization, and live stamping of machines and rails.',
    sourceFile: 'src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts',
    requiredTiers: ['rails'],
    load: () => import('../core/CapytorioBlueprint20Parity.test.ts'),
  },
  {
    id: 'mapgen',
    title: 'Procedural MapGen & Seeds',
    shortTitle: 'MapGen',
    category: 'blueprints_worldgen',
    summary: 'Space Age WASM terrain presets, ore patches, starting area rules, and map exchange strings.',
    sourceFile: 'src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts',
    requiredTiers: [],
    load: () => import('../mapgen/CapytorioMapGen.test.ts'),
  },

  // --- Autopilot Tutorials ---
  {
    id: 'tutorial-starter',
    title: 'Starter Factory Autopilot',
    shortTitle: 'Starter Tutorial',
    category: 'tutorials',
    summary: 'End-to-end starter ore mining, smelting, belt routing, and automated production autopilot tests.',
    sourceFile: 'src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts',
    requiredTiers: [],
    isHeavyTutorial: true,
    load: () => import('../tutorial/CapytorioStarterTutorial.test.ts'),
  },
  {
    id: 'tutorial-coal',
    title: 'Coal Steam Power Autopilot',
    shortTitle: 'Coal Power Tutorial',
    category: 'tutorials',
    summary: 'Automated shoreline offshore pump, boiler, steam engine, and coal-feed belt construction.',
    sourceFile: 'src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts',
    requiredTiers: [],
    isHeavyTutorial: true,
    load: () => import('../tutorial/CapytorioCoalPowerTutorial.test.ts'),
  },
  {
    id: 'tutorial-science',
    title: 'Science Automation Autopilot',
    shortTitle: 'Science Tutorial',
    category: 'tutorials',
    summary: 'Multi-stage red, green, military, and blue science pack factory construction & lab delivery.',
    sourceFile: 'src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts',
    requiredTiers: [],
    isHeavyTutorial: true,
    load: () => import('../tutorial/CapytorioTutorialScience.test.ts'),
  },
  {
    id: 'tutorial-planner',
    title: 'Tutorial Planner & Routers',
    shortTitle: 'Planner Core',
    category: 'tutorials',
    summary: 'Zone planning, belt/pipe/power routing, recipe DAG solver, and undo journal verification.',
    sourceFile: 'src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts',
    requiredTiers: [],
    load: () => import('../tutorial/CapytorioTutorialPlannerCore.test.ts'),
  },
];

export const SIMLAB_SUITE_BY_ID: ReadonlyMap<string, SimLabSuiteDescriptor> = new Map(
  SIMLAB_SUITES.map((s) => [s.id, s])
);

/**
 * Curated showcase highlights surfaced at the top of the Capypedia Sim Lab browser
 * with friendly titles, descriptions, and ideal camera zoom hints.
 */
export const SIMLAB_CURATED_HIGHLIGHTS: readonly SimLabCuratedHighlight[] = [
  {
    id: 'featured-steam-loop',
    suiteId: 'fluid',
    matchNameSubstr: 'boiler',
    title: 'Shoreline Boiler & Steam Engine Loop',
    summary: 'Builds an offshore pump, pipes, coal-fired boiler, and steam engine to generate live power.',
    badge: 'Fluids & Power',
    cameraZoomDist: 1.1,
  },
  {
    id: 'featured-nuclear-bonus',
    suiteId: 'heat-quality',
    matchNameSubstr: 'neighbor bonus',
    title: 'Nuclear Reactor Neighbor Bonus',
    summary: 'Places adjacent 5x5 nuclear reactors connected by heat pipes and verifies +100% thermal output.',
    badge: 'Nuclear Heat',
    cameraZoomDist: 1.25,
  },
  {
    id: 'featured-circuit-combinator',
    suiteId: 'circuits-bots',
    matchNameSubstr: 'combinator',
    title: 'Combinator Circuit Logic & Wires',
    summary: 'Wires red/green circuit networks across combinators and verifies live signal evaluation.',
    badge: 'Circuits',
    cameraZoomDist: 1.0,
  },
  {
    id: 'featured-logistic-bots',
    suiteId: 'circuits-bots',
    matchNameSubstr: 'bot',
    title: 'Beeport & Logistic Bot Dispatch',
    summary: 'Places a beeport and provider/requester chests, then watches bots fly cargo across the factory.',
    badge: 'Bots',
    cameraZoomDist: 1.25,
  },
  {
    id: 'featured-elevated-rail',
    suiteId: 'railways-vehicles',
    matchNameSubstr: 'elevated',
    title: 'Elevated Rail Ramp & Train Routing',
    summary: 'Constructs rail supports, ramps, and elevated track spans and drives trains across blocks.',
    badge: 'Railways',
    cameraZoomDist: 1.55,
  },
  {
    id: 'featured-electric-grid',
    suiteId: 'electric',
    matchNameSubstr: 'brownout',
    title: 'Electric Grid & Brownout Throttling',
    summary: 'Connects poles, generators, and consumers to verify power satisfaction and brownout scaling.',
    badge: 'Power Grid',
    cameraZoomDist: 1.1,
  },
  {
    id: 'featured-sausage-dogs',
    suiteId: 'sausage-dogs',
    matchNameSubstr: 'raid',
    title: 'Meadow Sausage Dog Raid & Deterrent',
    summary: 'Spawns non-lethal Sausage Dogs raiding factory belts and demonstrates peaceful turret shooing.',
    badge: 'Wildlife',
    cameraZoomDist: 1.35,
  },
  {
    id: 'featured-space-platform',
    suiteId: 'space-remote',
    matchNameSubstr: 'platform',
    title: 'Zero-G Space Platform & Thrusters',
    summary: 'Builds an orbital space platform deck, asteroid collectors, and dual-propellant thrusters.',
    badge: 'Space Age',
    cameraZoomDist: 1.35,
  },
];

export function findCuratedHighlightForTest(
  suiteId: string,
  testName: string
): SimLabCuratedHighlight | null {
  const lower = testName.toLowerCase();
  for (let i = 0; i < SIMLAB_CURATED_HIGHLIGHTS.length; i++) {
    const h = SIMLAB_CURATED_HIGHLIGHTS[i];
    if (h.suiteId === suiteId && lower.includes(h.matchNameSubstr.toLowerCase())) {
      return h;
    }
  }
  return null;
}
