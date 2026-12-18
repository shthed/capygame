export type TutorialLaunchTarget =
  | 'cosmos'
  | 'sanctuary'
  | 'capytorio'
  | 'capytorio_autopilot'
  | 'capytorio_science_autopilot'
  | 'capytorio_red_science_autopilot'
  | 'capytorio_green_science_autopilot'
  | 'capytorio_military_science_autopilot'
  | 'capytorio_blue_science_autopilot'
  | 'capytorio_purple_science_autopilot'
  | 'capytorio_yellow_science_autopilot'
  | 'capytorio_space_science_autopilot'
  | 'capytorio_coal_power_autopilot'
  | 'capytorio_logistics_autopilot'
  | 'capytorio_rail_autopilot'
  | 'capytorio_nuclear_autopilot'
  | 'capytorio_circuits_autopilot'
  | 'capytorio_defense_vehicles_autopilot'
  | 'capytorio_quality_beacons_autopilot'
  | 'capytorio_advanced_rail_autopilot'
  | 'capytorio_blueprints_planning_autopilot'
  | 'capytorio_lava_world_autopilot'
  | 'capytorio_zappy_world_autopilot'
  | 'capytorio_swamp_world_autopilot'
  | 'capytorio_penguin_world_autopilot'
  | 'capytorio_space_ship_autopilot'
  | 'capytorio_booped_planet_autopilot'
  | 'capytorio_bio_world_autopilot'
  | 'organs_explorer'
  | 'genesis_setup';

export interface TutorialStep {
  id: string;
  title: string;
  instruction: string;
  controlHint: string;
  /** Optional declarative interactive goal key verified live by CapyGameView (zero-import catalog safe). */
  goalId?: string;
  /** Human-readable action label shown in the live Goal Verified pill. */
  goalLabel?: string;
}

export interface CapyTutorial {
  id: string;
  title: string;
  badge: string;
  /** Optional 1-based sequential campaign progression step (1..18) for ordered full-game playthroughs. */
  campaignOrder?: number;
  summary: string;
  durationLabel: string;
  launchTarget: TutorialLaunchTarget;
  steps: TutorialStep[];
}

export interface ActiveTutorialState {
  tutorialId: string;
  stepIndex: number;
}

export const CAPYGAME_OVERVIEW_COPY = {
  heading: 'About CapyGame',
  subtitle: 'Help & Game Overview',
  summary:
    'CapyGame is a seamless 3D universe explorer and cozy capybara playground. Fly a time-traveling Chrono-Vessel from galaxies down to subatomic foam, roam a sunny 3D island sanctuary to grow your Capy-Snake trail, or automate belt-fed factories in Capytorio.',
  controlsSummary:
    'Move with WASD/Arrows or drag the screen (right-click empty ground to auto-path & run there), Space to jump, scroll or pinch to zoom continuously between ground and deep space. In Capytorio: right-click to demolish a building or clear your active tool, press [R] to rotate, [H] to flip, [M] for Remote View, [Q] to Pipette, or tap the Inspect toolbar button to toggle Inspect / Pipette mode on mobile.',
} as const;

export const CAPYGAME_BUG_REPORT_URL =
  'https://github.com/capyboop/capygame/issues/new/choose' as const;

export const CAPYTORIO_ATTRIBUTION_COPY = {
  heading: 'Capytorio Inspiration & Attribution',
  tribute:
    'Capytorio is lovingly inspired by Factorio, the landmark factory-automation game developed by Wube Software. Thank you to Wube Software for creating Factorio and sharing its open prototype reference data (wube/factorio-data) with the community.',
  compactTribute:
    'Inspired by Factorio by Wube Software — thank you to Wube Software for developing Factorio; Capytorio is an unofficial fan tribute and is not affiliated with Wube Software.',
  repoLabel: 'wube/factorio-data',
  repoUrl: 'https://github.com/wube/factorio-data',
  mapgenCredit:
    'Capytorio Capys World terrain and ore autoplace generation is powered by factorio-mapgen by Frank Hamand (MIT License).',
  mapgenRepoLabel: 'frankh/factorio-mapgen',
  mapgenRepoUrl: 'https://github.com/frankh/factorio-mapgen',
  externalReferencesNote:
    'Explore full official Factorio mechanics on the Official Factorio Wiki or browse interactive prototype specs on Factoriopedia Online.',
  wikiLabel: 'Official Factorio Wiki',
  wikiUrl: 'https://wiki.factorio.com/',
  factoriopediaLabel: 'Factoriopedia Online',
  factoriopediaUrl: 'https://factoriopedia.lukasbach.com/',
  disclaimer:
    'Capytorio is an unofficial fan tribute and is not affiliated with or endorsed by Wube Software. Factorio is a trademark and copyright of Wube Software.',
} as const;

export const CAPYGAME_TUTORIALS: CapyTutorial[] = [
  {
    id: 'capytorio_starter_autopilot',
    title: 'Starter Factory: Mining, Smelting & Mall (Autopilot)',
    badge: 'Autopilot',
    campaignOrder: 1,
    summary:
      'Watch your Capybara locate starter Iron, Copper, Coal, and Stone patches, build scalable mining & Electric furnace smelting arrays, and automate a dedicated Starter Mall (Gears, Belts, Inserters, Drills & Assemblers).',
    durationLabel: '7 phases · Interactive',
    launchTarget: 'capytorio_autopilot',
    steps: [
      {
        id: 'autopilot_bootstrap',
        title: 'Survey Patches & Bootstrap Smelting',
        instruction:
          'Your Capybara finds Iron, Copper, and Stone patches on the current map seed, collects starter Electric furnaces from the UFO Landing Pad, and brings automated smelting online.',
        controlHint: 'Pause / 1x·2x·4x / Take Over Anytime',
      },
      {
        id: 'autopilot_mall',
        title: 'Automate Starter Mall Buildings',
        instruction:
          'Watch automated drills, Electric furnaces, UFO power, and a dedicated Starter Mall come online — then take over or launch any Science tutorial next.',
        controlHint: 'WASD Pauses · Free Zoom · Keep Live Factory',
      },
    ],
  },
  {
    id: 'capytorio_red_science_autopilot',
    title: 'Automation (Red) Science & Labs (Autopilot)',
    badge: 'Red Science',
    campaignOrder: 3,
    summary:
      'Orient a slim dual-sided logistics corridor into open ground clear of ore patches, place an 8-pack-ready expandable Lab array, build a shared Iron Gear bay across the corridor, and automate 10 mirrored Red Science assemblers.',
    durationLabel: '3 phases · Interactive',
    launchTarget: 'capytorio_red_science_autopilot',
    steps: [
      {
        id: 'red_labs_spine',
        title: 'Build 8-Pack-Ready Expandable Lab Array',
        instruction:
          'Adopts your Starter smelters (or bootstraps Starter first) and lays an 8-pack-ready Lab row flush against a seed-adaptive logistics corridor.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'red_science_bay',
        title: 'Shared Gears & Mirrored Red Science Bay',
        instruction:
          'Places a shared extendable Iron Gear bay across the corridor and 10 mirrored Red Science assemblers merging Copper + Gears cleanly onto opposite sides of one shared belt.',
        controlHint: 'Outward-Expandable Rows · Ore-Safe Clearance',
      },
    ],
  },
  {
    id: 'capytorio_green_science_autopilot',
    title: 'Logistic (Green) Science (Autopilot)',
    badge: 'Green Science',
    campaignOrder: 4,
    summary:
      'Adopt your live Lab spine and add a flush-aligned 3:2 direct-insertion Copper Cable -> Electronic Circuit bay, a paired Belt & Inserter bay sharing central Iron & Gear belts, and 12 mirrored Green Science assemblers.',
    durationLabel: '3 phases · Interactive',
    launchTarget: 'capytorio_green_science_autopilot',
    steps: [
      {
        id: 'green_circuits_feeder',
        title: '3:2 Direct-Insertion Circuits & Paired Belt/Inserter',
        instruction:
          'Builds a tileable 3:2 Cable -> Circuit bay right below a back-to-back Transport Belt + Inserter bay sharing central Iron and Gear belts.',
        controlHint: 'Short Neat Corridor Belts · Expandable Outward',
      },
      {
        id: 'green_science_bay',
        title: 'Mirrored Green Science Bay -> Labs',
        instruction:
          'Merges Belts and Inserters onto opposite half-lanes feeding 12 mirrored Green Science assemblers and routes Green packs straight up into your Labs.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
    ],
  },
  {
    id: 'capytorio_military_science_autopilot',
    title: 'Military (Black) Science (Autopilot)',
    badge: 'Military Science',
    campaignOrder: 5,
    summary:
      'Research Military 2 prerequisites at your own pace, then automate Steel & Piercing Rounds, Grenades & Stone Walls, and Military Science packs routed straight onto the Labs south belt.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_military_science_autopilot',
    steps: [
      {
        id: 'mil_tech_gate',
        title: 'Unlock Military Science Techs',
        instruction:
          'Choose techs at your own pace in Tech (T) or click Queue Prereqs to research Stone Wall, Military, Steel Processing, and Military 2.',
        controlHint: 'Never Overrides Your Active Research',
      },
      {
        id: 'mil_production',
        title: 'Automate Ammo, Grenades, Walls & Military Science',
        instruction:
          'Builds direct-insertion Steel & Piercing Rounds, Grenades & Walls, and Military Science assemblers feeding your existing Labs.',
        controlHint: 'Adopts Live Spine & Labs Automatically',
      },
    ],
  },
  {
    id: 'capytorio_blue_science_autopilot',
    title: 'Chemical (Blue) Science & Oil (Autopilot)',
    badge: 'Blue Science',
    campaignOrder: 6,
    summary:
      'Pump Crude Oil to trigger Oil Processing naturally, audit electric power headroom, refine Sulfur & Plastic, build Advanced (Red) Circuits & Engine Units, and deliver Chemical (Blue) Science to your Labs.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_blue_science_autopilot',
    steps: [
      {
        id: 'blue_oil_pumpjack',
        title: 'Crude Oil Pumpjack & Oil Refining',
        instruction:
          'Places and powers a Crude Oil Pumpjack to trigger Oil Processing naturally, then pipes an Oil Refinery, Sulfur, and Plastic chemical complex.',
        controlHint: 'Auto-Audits Coal Power Headroom',
      },
      {
        id: 'blue_science_pack',
        title: 'Red Circuits, Engines & Chemical Science',
        instruction:
          'Automates direct-insertion Red Circuits, splitter-balanced Engine Units, and head-fed Chemical Science packs feeding your Labs.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
    ],
  },
  {
    id: 'capytorio_purple_science_autopilot',
    title: 'Production (Purple) Science (Autopilot)',
    badge: 'Purple Science',
    campaignOrder: 10,
    summary:
      'Build 1:1 direct-insertion Rails, Electric Furnaces, and Productivity Modules on your dual-sided corridor spine, and feed Production (Purple) Science onto the North Outer Lab belt.',
    durationLabel: '3 phases · Interactive',
    launchTarget: 'capytorio_purple_science_autopilot',
    steps: [
      {
        id: 'purple_ingredients',
        title: 'Rails (1:1 DI), Electric Furnaces & Prod Modules',
        instruction:
          'Synthesizes flush, outward-expandable bays for 1:1 Iron Stick → Rail, Electric Furnaces, and Productivity Modules while adopting any existing lines.',
        controlHint: 'Adopts Live Spine & Existing Bays',
      },
      {
        id: 'purple_labs',
        title: 'Production Science → North Outer Lab Belt',
        instruction:
          'Routes Rails, Electric Furnaces, and Productivity Modules into Production Science assemblers and feeds the Labs North Outer belt.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
    ],
  },
  {
    id: 'capytorio_yellow_science_autopilot',
    title: 'Utility (Yellow) Science (Autopilot)',
    badge: 'Yellow Science',
    campaignOrder: 11,
    summary:
      'Construct a non-mixing Lubricant and Sulfuric Acid chemical complex, fluid-fed Processing Units and Electric Engines, Low Density Structures, Bee Frames, and Utility (Yellow) Science.',
    durationLabel: '3 phases · Interactive',
    launchTarget: 'capytorio_yellow_science_autopilot',
    steps: [
      {
        id: 'yellow_fluids',
        title: 'Non-Mixing Lubricant, Sulfuric Acid, Batteries & Electric Engines',
        instruction:
          'Builds dedicated chemical plants and fluid-fed Assembly Machine 2 bays with strictly segregated pipe headers so fluids never contaminate.',
        controlHint: 'Zero Fluid Mixing · Ore-Patch Protected',
      },
      {
        id: 'yellow_labs',
        title: 'Blue Circuits, LDS, Bee Frames & Utility Science',
        instruction:
          'Combines Low Density Structures, Processing Units, and Bee Frames into Utility Science merged cleanly onto the Labs North Outer belt.',
        controlHint: 'Powers Rocket Silo Research · Preserves Your Tech Tree',
      },
    ],
  },
  {
    id: 'capytorio_space_science_autopilot',
    title: 'Space (White) Science & Rocket Silo (Autopilot)',
    badge: 'Space Science',
    campaignOrder: 12,
    summary:
      'Automate Rocket Fuel, build a 9x9 Rocket Silo and 8x8 Cargo Landing Pad with Unloading Bay, launch your first Space Platform Starter Pack, and craft zero-gravity White Science in orbit!',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_space_science_autopilot',
    steps: [
      {
        id: 'space_surface_launchpad',
        title: 'Rocket Fuel, 9x9 Rocket Silo & Cargo Landing Pad',
        instruction:
          'Places a powered 9x9 Rocket Silo and 8x8 Cargo Landing Pad + 4x5 Unloading Bay clear of ore patches, belted straight onto the Labs South Outer belt.',
        controlHint: 'Auto-Sets Orbital Drop-Pod Requests',
      },
      {
        id: 'space_orbital_deck',
        title: 'Launch Space Platform & Orbital White Science',
        instruction:
          'Launches the Starter Pack to establish your orbital Space Platform, expands conductive foundation with 300% solar panels, 3 Asteroid Collectors, 3 Crushers, an Electric Furnace, and zero-gravity Space Science drop-podding straight to your Labs.',
        controlHint: 'Open Remote View [M] to Watch Orbit Live',
      },
    ],
  },
  {
    id: 'capytorio_science_autopilot',
    title: 'Full Science & Labs Spine: Red → Blue (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Run the complete Red, Green, Military, and Chemical (Blue) science progression in one continuous dual-sided corridor spine feeding an 8-pack-ready Lab array—and scale Labs & bottlenecked wings in-place on re-run.',
    durationLabel: '15 phases · Interactive',
    launchTarget: 'capytorio_science_autopilot',
    steps: [
      {
        id: 'science_red_green_labs',
        title: 'Adopt Starter, Build 8-Pack Labs & Red/Green Bays',
        instruction:
          'Adopts your Starter smelting and mall outputs (or bootstraps them on a fresh map), aligns an 8-pack-ready Lab array along a dual-sided corridor, and builds shared Gears, 3:2 Circuits, Belt/Inserter, and Red + Green bays.',
        controlHint: 'Pick Any Tech (T) · Inspect Active · Free Walk & Zoom',
      },
      {
        id: 'science_military_wing',
        title: 'Unlock Military Science & Automate Ammo/Grenades/Walls',
        instruction:
          'Pauses respectfully until Military Science unlocks (or tap Queue Prereqs), then builds direct-insertion Steel & Piercing Rounds, Grenade & Stone Wall cells, and head-fed Military Science feeding all Labs.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'science_oil_and_blue',
        title: 'Pump Crude Oil, Refine Sulfur/Plastic & Automate Blue Science',
        instruction:
          'Places and powers a Crude Oil Pumpjack to trigger Oil Processing naturally, audits electric power headroom (auto-expanding Coal Power if tight), pipes Oil Refinery + Sulfur/Plastic chemical plants, builds Red Circuits & Engine Units, delivers Chemical (Blue) Science to Labs, and scales Labs + bottlenecked wings in-place when re-run.',
        controlHint: 'Re-Run Anytime to Scale Labs (4 → 6 → 8+)',
      },
    ],
  },
  {
    id: 'capytorio_coal_power_autopilot',
    title: 'Coal Power Plant (Autopilot)',
    badge: 'Autopilot',
    campaignOrder: 2,
    summary:
      'Watch your Capybara build a self-powering 6-drill dual-lane Coal mining site with Burner inserters, place an infinitely expandable 1:2:4 (3.6 MW) Steam power row neatly halfway between Water and Coal with an open runway toward 1:20:40 (36 MW), and double your existing Coal mine and power row in-place (4 Boilers, 8 Steam engines, 12 drills) when run again without laying a second trunk belt.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_coal_power_autopilot',
    steps: [
      {
        id: 'coal_power_fluids',
        title: 'Self-Powering 6-Drill Coal Mine & Expandable Row',
        instruction:
          'Builds a dual-lane 6-drill self-powering Coal array with flipped Burner drills and Burner inserters, places a 2-Boiler / 4-Steam-Engine head unit neatly halfway between shoreline Water and Coal with an inline central pole corridor and open expansion runway, and connects Head Water & Coal in one smooth sweep.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'coal_power_cold_start',
        title: '165°C Ignition, Grid Link & Re-Run Doubling',
        instruction:
          'Ignites 165°C Steam, links your Main Grid without crossing the runway, and on subsequent runs calculates Boiler Coal demand to double your existing Coal mine and Boiler/Steam-engine row in-place on the same belt (up to 1:20:40 / 36 MW).',
        controlHint: 'Expands Existing Plants In-Place · Repairs Broken Ones',
      },
    ],
  },
  {
    id: 'capytorio_logistics_autopilot',
    title: 'Beeport Logistics Network (Autopilot)',
    badge: 'Autopilot',
    campaignOrder: 7,
    summary:
      'Watch your Capybara deploy a powered Beeport hub with Passive Provider, Active Provider, Storage, Buffer, and Requester chests inside its 50x50 logistic zone, launch Forager Bees and Worker Bees, and automate point-to-point item deliveries without belts.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_logistics_autopilot',
    steps: [
      {
        id: 'logistics_beeport_power',
        title: 'Power a Beeport Hub on Clear Ground',
        instruction:
          'Locates an open dry site clear of ore patches and existing factories, connects dedicated substation power, and places a 4x4 Beeport covering a 50x50 logistic zone and 110x110 construction zone.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'logistics_chests_and_bees',
        title: 'Wire Logistic Chests & Deploy Forager and Worker Bees',
        instruction:
          'Places Passive Provider, Active Provider, Storage, Buffer, and Requester chests inside Beeport coverage, configures item requests, deploys Forager Bees and Worker Bees, and verifies live automated delivery into the Requester chest.',
        controlHint: 'Re-Run Anytime · Adopts Existing Beeport Safely',
      },
    ],
  },
  {
    id: 'capytorio_rail_autopilot',
    title: 'Trains & 16-Direction Rail (Autopilot)',
    badge: 'Autopilot',
    campaignOrder: 8,
    summary:
      'Watch your Capybara lay a one-way closed 16-direction Radius-13 rail loop across dry terrain, place Ore Load and Ore Unload train stops with rail signal blocks, couple a Locomotive and Cargo Wagon, and run live automatic scheduled ore deliveries.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_rail_autopilot',
    steps: [
      {
        id: 'rail_loop_and_signals',
        title: 'Build a 16-Direction Closed Loop & Signal Blocks',
        instruction:
          'Finds clear, cliff-free dry ground, lays a smooth one-way Radius-13 rail loop with cardinal straight station legs, places named Ore Load and Ore Unload stops on the right-hand side, and partitions track blocks with Rail Signals.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'rail_stations_and_schedule',
        title: 'Couple Locomotive + Cargo Wagon & Automate Ore Shuttle',
        instruction:
          'Powers loading, unloading, and refueling inserters aligned to the parked Cargo Wagon, couples a fueled Locomotive + Cargo Wagon, sets a 2-stop automatic schedule, and verifies real ore unloading at Ore Unload.',
        controlHint: 'Automatic Mode · Re-Run Adopts Existing Train',
      },
    ],
  },
  {
    id: 'capytorio_nuclear_autopilot',
    title: 'Nuclear Power Plant (Autopilot)',
    badge: 'Autopilot',
    campaignOrder: 9,
    summary:
      'Watch your Capybara construct a flush twin-reactor Nuclear Power plant with +100% neighbor bonus (160 MW thermal), heat-pipe bus, shoreline cooling Water, 500°C Heat Exchangers, Steam Turbines, and Uranium Fuel Cell processing with spent-cell extraction.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_nuclear_autopilot',
    steps: [
      {
        id: 'nuclear_reactors_and_heat',
        title: 'Align Twin 5x5 Reactors & Route Heat Pipes + Shoreline Water',
        instruction:
          'Finds a shoreline cooling site clear of ore patches, aligns two 5x5 Nuclear Reactors strictly flush for the +100% neighbor bonus, connects their corner/center heat ports with Heat Pipes, and pipes 15°C Water from an Offshore Pump into 500°C Heat Exchangers.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'nuclear_fuel_and_turbines',
        title: 'Couple Steam Turbines, Uranium Fuel Wing & Spent-Cell Extraction',
        instruction:
          'Couples 500°C Steam Turbines onto the electric grid, builds a Centrifuge and Uranium Fuel Cell assembler wing, fuels both reactors while extracting Depleted Uranium Fuel Cells so reactors never stall, and verifies live megawatt steam output.',
        controlHint: '500°C Steam · Zero Water/Steam Mixing',
      },
    ],
  },
  {
    id: 'capytorio_lava_world_autopilot',
    title: 'Lava World Foundry Outpost (Autopilot)',
    badge: 'Planet',
    campaignOrder: 14,
    summary:
      'Watch your Capybara establish a volcanic Lava World outpost using 400% solar and Acid Neutralisation steam turbines, Big Mining Drills on distant Tungsten Ore, 5x5 Foundries smelting Molten Iron, Molten Copper, and Metallurgic Science Packs, and an export Rocket Silo ready for orbital shipment.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_lava_world_autopilot',
    steps: [
      {
        id: 'lava_power_and_geysers',
        title: 'Deploy 400% Solar, Sulfuric Acid Pumpjacks & Acid Steam Power',
        instruction:
          'Lands on Lava World, deploys high-yield 400% Solar Panels, taps Sulfuric Acid geysers and Calcite patches, and routes Acid Neutralisation steam directly into 500°C Steam Turbines.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'lava_foundries_and_tungsten',
        title: 'Pump Lava into 5x5 Foundries & Drill Tungsten Ore',
        instruction:
          'Pumps molten Lava from the shoreline into 5x5 Foundries for Molten Iron and Copper casting (clearing Stone byproducts automatically) while placing 5x5 Big Mining Drills on Tungsten Ore.',
        controlHint: '5x5 Foundries · Zero Stone Backpressure',
      },
      {
        id: 'lava_metallurgic_science',
        title: 'Forge Metallurgic Science & Stage Export Rocket Silo',
        instruction:
          'Refines Carbon, Tungsten Carbide, and Tungsten Plates into live Metallurgic Science Packs under authentic 4,000 hPa volcanic pressure and belts them into an export Rocket Silo.',
        controlHint: '400% Solar · Ready for Orbital Export',
      },
    ],
  },
  {
    id: 'capytorio_zappy_world_autopilot',
    title: 'Zappy World Lightning Outpost (Autopilot)',
    badge: 'Planet',
    campaignOrder: 15,
    summary:
      'Watch your Capybara locate a Scrap plateau on Zappy World, blanket the outpost in Lightning Rods and Accumulators for nocturnal storms, recycle Scrap without belt jams, run 4x4 Electromagnetic Plants for Electromagnetic Science Packs, and stage an export Rocket Silo.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_zappy_world_autopilot',
    steps: [
      {
        id: 'zappy_lightning_and_scrap',
        title: 'Locate Scrap Plateau & Erect Lightning Protection + Accumulator Bank',
        instruction:
          'Scans across the oil-ocean archipelago to locate a Scrap island, covers every building footprint with Lightning Rods / Collectors, and builds an Accumulator storm bank to survive calm intervals.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'zappy_recyclers_and_oil',
        title: 'Run Scrap Recyclers, Overflow Voiding & Heavy Oil Offshore Pump',
        instruction:
          'Feeds Scrap into 2x4 Recyclers with secondary overflow recycling so mixed outputs never stall belts, while pumping Heavy Oil from the shoreline for cracking and Ice melting.',
        controlHint: 'Zero Recycler Jams · 100% Lightning Shielding',
      },
      {
        id: 'zappy_electromagnetic_science',
        title: 'Refine Holmium, Electromagnetic Science & Export Rocket Silo',
        instruction:
          'Processes Holmium Ore into Holmium Solution, Holmium Plates, Electrolyte, Superconductors, Supercapacitors, and live Electromagnetic Science Packs fed into a lightning-shielded export Rocket Silo.',
        controlHint: 'Storm Power · Ready for Orbital Export',
      },
    ],
  },
  {
    id: 'capytorio_swamp_world_autopilot',
    title: 'Swamp World Bio-Factory (Autopilot)',
    badge: 'Planet',
    campaignOrder: 16,
    summary:
      'Watch your Capybara harvest Yuzu Melon and Lotus Nut with 3x3 Agricultural Towers, power the grid with a Spoilage-burning Heating Tower and Steam Turbines, run self-sustaining Biochamber loops for Agricultural Science Packs, and feed an export Rocket Silo.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_swamp_world_autopilot',
    steps: [
      {
        id: 'swamp_towers_and_thermal',
        title: 'Plant Agricultural Towers & Heating Tower Thermal Power',
        instruction:
          'Places 3x3 Agricultural Towers on fertile Yuzu and Lotus soils with seed return loops, taps marsh Water, and fires a Heating Tower burning Spoilage and organic fuels into Heat Exchangers and Steam Turbines.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'swamp_biochambers_and_nutrients',
        title: 'Bootstrap Nutrients, Bio-Nectar & Spoilage Purge',
        instruction:
          'Starts nutrient fuel generation via electric spoilage bootstrap, transitions to high-yield Bio-Nectar Nutrient loops inside 3x3 Biochambers, and routes expired Spoilage straight to the Heating Tower.',
        controlHint: 'Spoilage Purge · Self-Sustaining Bio-Loops',
      },
      {
        id: 'swamp_agricultural_science',
        title: 'Breed Swamp Pups, Craft Agricultural Science & Export Silo',
        instruction:
          'Runs a closed-loop Swamp Pup breeder feeding Bio-Nectar and fresh pups into an Agricultural Science Biochamber routed straight to an export Rocket Silo.',
        controlHint: 'Freshness Managed · Ready for Orbital Export',
      },
    ],
  },
  {
    id: 'capytorio_penguin_world_autopilot',
    title: 'Penguin World Cryo-Thermal Outpost (Autopilot)',
    badge: 'Planet',
    campaignOrder: 17,
    summary:
      'Watch your Capybara pave 2-step Ice Platform + Concrete bridges over the Ammoniacal Ocean, warm every machine with an orthogonal Heating Tower + Heat Pipe thaw lattice, run 5x5 Cryogenic Plants and Fusion power for Cryogenic Science Packs, and stage a heated export Rocket Silo.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_penguin_world_autopilot',
    steps: [
      {
        id: 'penguin_paving_and_thaw',
        title: 'Build 2-Step Ocean Bridges & Orthogonal Heat-Pipe Thaw Lattice',
        instruction:
          'Pumps Ammoniacal Solution from the icy ocean, lays Ice Platform + Concrete bridges to Lithium Brine and Fluorine vents, and threads a >= 30°C Heating Tower + Heat Pipe lattice beside every machine so nothing freezes at -50°C.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'penguin_ammonia_and_fusion',
        title: 'Separate Ammonia, Synthesize Solid Fuel & Bring Fusion Online',
        instruction:
          'Runs Ammoniacal Separation, Ice Melting, and Solid Fuel from Ammonia to keep Heating Towers roaring, then adds a Fusion Reactor + Fusion Generator for abundant cold-world electricity.',
        controlHint: 'Zero Frozen Machines · Thermal + Fusion Power',
      },
      {
        id: 'penguin_cryogenic_science',
        title: 'Run Closed Fluoroketone Cooling, Cryo Science & Export Silo',
        instruction:
          'Refines Lithium and Lithium Plate with imported Holmium Plates, closes the hot-to-cold Fluoroketone cooling loop, and produces live Cryogenic Science Packs feeding a heated export Rocket Silo.',
        controlHint: 'Closed Cooling Loop · Ready for Orbital Export',
      },
    ],
  },
  {
    id: 'capytorio_space_ship_autopilot',
    title: 'Space Platform Transport Ship (Autopilot)',
    badge: 'Space Ship',
    campaignOrder: 13,
    summary:
      'Build your interplanetary freighter first after Space Science: expand a conductive Space Platform hull with 22 solar panels (zero poles needed) and a 4x4 Cargo Bay, mount bow gun turrets fed by an asteroid chunk carousel, plumb isolated Water, Fuel & Oxidizer plants into twin stern thrusters, and fly an automated Capys <-> Lava round-trip.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_space_ship_autopilot',
    steps: [
      {
        id: 'spaceship_hull_and_defense',
        title: 'Expand Conductive Hull, Solar Wings & Bow Turret Defense',
        instruction:
          'Expands the orbital foundation deck around a dedicated transport Hub, mounts 22 solar panels and a 4x4 Cargo Bay, and builds 3 perimeter asteroid collectors feeding a shared chunk carousel and onboard bow gun-turret ammo line.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'spaceship_propellant_and_thrusters',
        title: 'Plumb Isolated Propellant Chemistry & Twin Stern Thrusters',
        instruction:
          'Crushes Carbonic and Oxide chunks for Water, Thruster Fuel, and Thruster Oxidizer on 3 separate zero-mix fluid lines, then fires twin daisy-chained 4x5 stern thrusters.',
        controlHint: 'Zero Fluid Mixing · Daisy-Chained Twin Thrusters',
      },
      {
        id: 'spaceship_schedule_and_flight',
        title: 'Adopt Rocket Silo, Launch Cargo & Fly Automated Interplanetary Route',
        instruction:
          'Adopts your Capys World Rocket Silo & Cargo Landing Pad (or places them on a fresh map), configures outer-planet science requests, launches starter cargo, and flies an automated Capys <-> Lava round-trip that keeps running after Take Over.',
        controlHint: 'Live Round-Trip Transit · Persistent Schedule',
      },
    ],
  },
  {
    id: 'capytorio_booped_planet_autopilot',
    title: 'Booped Planet Promethium Endgame (Autopilot)',
    badge: 'Endgame',
    campaignOrder: 18,
    summary:
      'Construct a 75 MW Fusion-powered Flagship armed with Railgun, Rocket, and Gun turrets, fly beyond Penguin World to reach the Solar System Edge (Space Age Victory!), shatter Huge Promethium asteroids toward the Booped Planet, craft Promethium Science Packs onboard, and drop-pod them straight into Capys World Labs.',
    durationLabel: '5 phases · Interactive',
    launchTarget: 'capytorio_booped_planet_autopilot',
    steps: [
      {
        id: 'endgame_fusion_flagship',
        title: 'Build 75 MW Fusion Core & Layered Railgun / Rocket / Gun Bow',
        instruction:
          'Founds a dedicated deep-space Flagship powered by a closed-loop 6x6 Fusion Reactor, twin flush 3x5 Fusion Generators (75 MW immune to 1% deep-space solar), and layered Railgun, Rocket, and Gun turret defenses.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'endgame_edge_and_promethium',
        title: 'Reach Solar System Edge Victory & Harvest Promethium Chunks',
        instruction:
          'Fires triple stern thrusters to cross Penguin World and reach the Solar System Edge (triggering Space Age Victory), then ventures toward the Booped Planet to shatter Huge Promethium asteroids and craft Promethium Science onboard.',
        controlHint: '75 MW Deep-Space Fusion · Space Age Victory',
      },
      {
        id: 'endgame_lab_delivery',
        title: 'Return to Capys World & Drop-Pod Promethium Science to Labs',
        instruction:
          'Returns to Capys World orbit, adopts your Cargo Landing Pad and Lab array with zero duplication, and drop-pods Promethium Science Packs straight into your powered Labs.',
        controlHint: '12th Science Pack · Full Campaign Finale',
      },
    ],
  },
  {
    id: 'capytorio_circuits_autopilot',
    title: 'Circuits & Combinators Lab (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Build a live Circuit Network showcase: Tank-to-Pump heavy oil cracking valve, Constant/Arithmetic/Decider 2.0/Selector combinators driving an RGB Lamp, Display Panel & Speaker, an Accumulator Power Switch breaker, and a Nuclear Reactor temperature fuel-saver.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_circuits_autopilot',
    steps: [
      {
        id: 'circuits_valve_and_combinators',
        title: 'Fluid Cracking Valve & All 4 Combinators',
        instruction:
          'Wires a Storage Tank to a Pump (cracking only above 5,000 Heavy oil) alongside Constant, Arithmetic, multi-condition Decider 2.0, and Selector combinators driving live Lamp, Display Panel, and Speaker readouts.',
        controlHint: 'Red & Green Circuit Wires · Inspect Any Combinator',
      },
      {
        id: 'circuits_breaker_and_reactor',
        title: 'Power Switch Breaker & Reactor Fuel Saver',
        instruction:
          'Links an Accumulator to a Power Switch (enable backup below 20%) and wires a Nuclear Reactor Read-Temperature signal so the Fuel Inserter only fires below 550°C.',
        controlHint: 'Click Any Machine -> Circuit Network Tab',
      },
    ],
  },
  {
    id: 'capytorio_defense_vehicles_autopilot',
    title: 'Defense, Sausage Dogs & Vehicles (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Construct a fortified Stone Wall perimeter with auto-opening Gates, Land Mines, and all 5 Turret classes (Gun, Laser, Flamethrower, Tesla, Artillery), plus a drivable Car, Tank, and all-terrain Capytron motor pool.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_defense_vehicles_autopilot',
    steps: [
      {
        id: 'defense_perimeter',
        title: 'Walls, Auto-Gates, Mines & 5 Turret Classes',
        instruction:
          'Builds an auto-tiling Stone Wall with central Gates, armed Land Mines, surge Accumulators, and Gun, Laser, Flamethrower, Tesla, and Artillery turrets.',
        controlHint: '[I] Personal Armor Grid · [Space] Boop Sausage Dogs',
      },
      {
        id: 'defense_motor_pool',
        title: 'Drive Car, Tank & All-Terrain Capytron',
        instruction:
          'Stages a Scout Car, Armored Tank, and multi-legged Capytron right behind the perimeter — walk beside any vehicle and press [Enter] to drive through the auto-gates.',
        controlHint: '[Enter] Embark / Disembark · WASD Drive',
      },
    ],
  },
  {
    id: 'capytorio_quality_beacons_autopilot',
    title: 'Quality Upcycling, Modules & Beacons (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Build a live Quality Module 2 Assembler -> priority Splitter -> Recycler upcycling loop to roll Uncommon, Rare, Epic, and Legendary items, plus twin Factorio 2.0 Speed Beacons demonstrating sqrt(N) diminishing returns.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_quality_beacons_autopilot',
    steps: [
      {
        id: 'quality_upcycle_loop',
        title: 'Quality Module 2 Upcycling Loop',
        instruction:
          'Loads 4x Quality Module 2 into an Assembling Machine 3 and a Recycler connected by a priority Splitter so higher-tier outputs are saved while surplus recycles for another quality roll.',
        controlHint: 'Inspect Showcase Chest for Quality Tier Badges',
      },
      {
        id: 'quality_beacons_20',
        title: 'Factorio 2.0 Beacon Diminishing Returns',
        instruction:
          'Places two Speed Module 2 Beacons flanking a Gear Assembler — inspect the Assembler to see live sqrt(N) Beacon speed transmission scaling.',
        controlHint: 'Click Beacond Assembler -> Live Speed Multiplier',
      },
    ],
  },
  {
    id: 'capytorio_advanced_rail_autopilot',
    title: 'Advanced Railways: Elevated Overpass & Fluid Shuttle (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Build an Elevated Rail overpass with Rail Ramps and Supports crossing above a 2-stop Crude Oil Fluid Wagon shuttle guarded by Chain + Rail Signals, organized into Train Group "Fluid Shuttles" with an automatic Fuel-Low Interrupt.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_advanced_rail_autopilot',
    steps: [
      {
        id: 'advanced_rail_overpass',
        title: 'Elevated Rail Overpass & Fluid Stops',
        instruction:
          'Lays a ground Fluid Load -> Fluid Unload track with Crude Oil tanks and Pumps, spanned overhead by an Elevated Rail overpass using Rail Ramps and Supports.',
        controlHint: 'Chain Signal Before Crossing · Rail Signal After',
      },
      {
        id: 'advanced_rail_interrupt',
        title: 'Fluid Wagon, Train Group & Fuel-Low Interrupt',
        instruction:
          'Couples a Locomotive + Fluid Wagon, assigns it to Train Group "Fluid Shuttles", attaches a Fuel-Low Schedule Interrupt, and switches the train to Automatic mode.',
        controlHint: 'Click Train -> Schedule, Group & Interrupts',
      },
    ],
  },
  {
    id: 'capytorio_blueprints_planning_autopilot',
    title: 'Blueprints, Upgrade Planner & Terraforming (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Pave a high-speed Refined Concrete plaza, stage Cliff Explosives, build a modular Iron Gear Stamp, capture and paste a Blueprint twin beside it, and run the Upgrade Planner to mark Yellow Belts & AM1 for automated tier-up.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_blueprints_planning_autopilot',
    steps: [
      {
        id: 'blueprints_terraforming',
        title: 'Refined Concrete Plaza & Cliff Explosives',
        instruction:
          'Paves a crisp Refined Concrete (+50% walk speed) factory plaza and stocks Cliff Explosives so natural ridges never block expansion.',
        controlHint: 'Tiles Tool -> Refined Concrete · Cliff Explosives',
      },
      {
        id: 'blueprints_copy_upgrade',
        title: 'Blueprint Copy/Paste & Upgrade Planner',
        instruction:
          'Captures the Gear Stamp into a Blueprint, pastes a twin beside it, and applies the Upgrade Planner (also available anytime via the Upgrade button in the Clipboard bar).',
        controlHint: '[B] Blueprint Library · [Alt+D] Deconstruct · Upgrade Bar',
      },
    ],
  },
  {
    id: 'capytorio_bio_world_autopilot',
    title: 'Living Bio-World (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Watch your Capybara construct a Living Bio-World meadow: 4 Starter Companion Bees physically build a Bio Workshop, tame and assign a Friendly Kennel bandana dog to staff it, pollinate blooming citrus trees into Honey, Royal Jelly & fallen oranges at a Beehive Beeport, and tether an Uncommon Sausage-Dog Miner onto ore feeding a Sausage-Dog Belt.',
    durationLabel: '4 phases · Interactive',
    launchTarget: 'capytorio_bio_world_autopilot',
    steps: [
      {
        id: 'bio_world_bees_and_workshop',
        title: 'Starter Bees Build Bio Workshop & Assign Bandana Dog',
        instruction:
          'Queues a real Bio Workshop for your 4 Starter Companion Bees to construct physically, then walks to the Friendly Meadow Kennel to tame, leash, and assign a bandana Sausage Dog to staff the workshop and craft Iron Gears.',
        controlHint: 'Pause / 0.1x–4x / Undo / Take Over Anytime',
      },
      {
        id: 'bio_world_pollination_and_miner',
        title: 'Citrus Grove Honey Hive, Belly-Rubs & Tethered Miner',
        instruction:
          'Places a powered Beehive Beeport beside blooming citrus trees so Forager Bees pollinate oranges into Honey & Royal Jelly buffs, tethers a second bandana dog onto an Uncommon Drill, and lets you press [Space] near Meadow Dogs for Belly-Rubs.',
        controlHint: '[Space] Belly-Rub · Royal Jelly Buffs · Ripple-Ore Miner',
      },
    ],
  },
  {
    id: 'cosmic_tour',
    title: 'Infinite Zoom: Cosmic Optics, Sticker Book & Finder',
    badge: 'Space',
    summary:
      'Pilot the Chrono-Vessel from the Multiverse down to Planck foam, tune Cosmic Optics, collect Micro-Glade Stickers, and track objects with the live Object Finder.',
    durationLabel: '4 steps · Interactive',
    launchTarget: 'cosmos',
    steps: [
      {
        id: 'cosmic_speed',
        title: 'Zoom & Pause Across 65 Orders of Magnitude',
        instruction:
          'Use the +, Play/Pause, and - rail at the bottom-right (or scroll your mouse wheel) to glide smoothly from 10^+30 m Multiverse filaments down to 10^-35 m Planck foam.',
        controlHint: 'Wheel / Bottom-Right +, Pause, - Rail',
        goalId: 'zoom_in_cosmos',
        goalLabel: 'Explore Infinite Zoom Mode',
      },
      {
        id: 'cosmic_optics',
        title: 'Tune Cosmic Optics & Lens Filters',
        instruction:
          'Open the Cosmic Optics panel in the Infinite Zoom HUD to experiment with exposure, relativistic star streaks, and spectral views.',
        controlHint: 'HUD -> Cosmic Optics Button',
        goalId: 'zoom_open_optics',
        goalLabel: 'Open Cosmic Optics',
      },
      {
        id: 'cosmic_stickers',
        title: 'Inspect the Micro-Glade Sticker Book',
        instruction:
          'Open the Sticker Book to track rare microscopic specimens and cosmic landmarks discovered along your zoom journey.',
        controlHint: 'HUD -> Sticker Book Button',
        goalId: 'zoom_open_stickers',
        goalLabel: 'Open Micro-Glade Sticker Book',
      },
      {
        id: 'cosmic_finder',
        title: 'Toggle Object Finder & Scale Atlas',
        instruction:
          'Enable Object Finder markers to highlight planets, cells, and molecules across scales, or open the Scale Atlas to jump straight to any cosmic band.',
        controlHint: 'HUD -> Object Finder / Scale Atlas',
        goalId: 'zoom_object_finder',
        goalLabel: 'Enable Object Finder or Scale Atlas',
      },
    ],
  },
  {
    id: 'sanctuary_basics',
    title: 'Forest Games: Sanctuary, Spore DNA, Stampede & Yuzu Race',
    badge: 'Forest',
    summary:
      'Roam one unified sunny island, relax in the Home Pool, splice Spore DNA in the Lagoon, survive Number Stampede, and chase ghost racers down Yuzu Mountain.',
    durationLabel: '4 steps · Interactive',
    launchTarget: 'sanctuary',
    steps: [
      {
        id: 'sanctuary_move',
        title: 'Sanctuary Meadow, Home Pool & Capy-Snake',
        instruction:
          'Move with WASD/Arrows, press Space to jump, bump matching citrus trees to grow your Capy-Snake trail, and splash into the sunny Home Pool.',
        controlHint: 'WASD · Space Jump · Shift/Q Dash · Ctrl/C Belly-Flop',
        goalId: 'forest_sanctuary',
        goalLabel: 'Roam Sanctuary & Home Pool',
      },
      {
        id: 'forest_spore_dna',
        title: 'Spore Lagoon & DNA Splicing',
        instruction:
          'Open the Forest Games menu (or swim to the Lagoon) to enter Spore mode, absorb glowing microbes, and evolve your Capybara with Spore DNA traits.',
        controlHint: 'Forest Menu -> Spore Lagoon',
        goalId: 'forest_spore',
        goalLabel: 'Enter Spore Lagoon',
      },
      {
        id: 'forest_stampede',
        title: 'Number Stampede Multiplier Gates',
        instruction:
          'Jump into Number Stampede to steer your herd through arithmetic multiplier gates and grow a massive stampede score.',
        controlHint: 'Forest Menu -> Number Stampede',
        goalId: 'forest_runner',
        goalLabel: 'Try Number Stampede',
      },
      {
        id: 'forest_yuzu_race',
        title: 'Yuzu Mountain Ghost Racing',
        instruction:
          'Launch Yuzu Mountain to tumble, dash, and race downhill against saved ghost runs for a personal best time.',
        controlHint: 'Forest Menu -> Yuzu Mountain Race',
        goalId: 'forest_fallguys',
        goalLabel: 'Try Yuzu Mountain Race',
      },
    ],
  },
  {
    id: 'capytorio_basics',
    title: 'Capytorio Controls, Graphs, Remote View & Map Search',
    badge: 'Manual Guide',
    summary:
      'Self-paced manual walkthrough with live goal checks: smart-drag belts & poles, inspect [P] Production Graphs, command distant worlds in [M] Remote View, and locate anything with [Ctrl+F] Map Search.',
    durationLabel: '5 steps · Interactive',
    launchTarget: 'capytorio',
    steps: [
      {
        id: 'capytorio_mine',
        title: 'Gather Ore & Smart-Drag Belts, Pipes & Poles',
        instruction:
          'Select tools from the quickbar (1–0), press [R] to rotate, and click/drag to lay drills, auto-turning belts (with smart undergrounds), pipes, and power poles. Your docked UFO provides 40 MW of starter power.',
        controlHint: '1–0 Select · R Rotate · Drag Build · Ctrl+Z Undo',
      },
      {
        id: 'capytorio_power',
        title: 'Craft, Upgrade & Inspect Capypedia',
        instruction:
          'Press [I] for Inventory & Crafting, hold Alt+Click on any building to open its Capypedia entry, or open the Clipboard bar to use Blueprints and the Upgrade Planner.',
        controlHint: '[I] Craft · Alt+Click Capypedia · [B] Blueprints',
      },
      {
        id: 'capytorio_graphs',
        title: 'Open Production & Power Graphs ([P])',
        instruction:
          'Press [P] (or click the Graphs button in the top HUD) to inspect real-time item production/consumption curves and electric grid satisfaction.',
        controlHint: 'Press [P] -> Production & Power Graphs',
        goalId: 'capytorio_open_graphs',
        goalLabel: 'Open Production Graphs ([P])',
      },
      {
        id: 'capytorio_remote',
        title: 'Survey the Map in Remote View ([M])',
        instruction:
          'Press [M] to enter instant Remote View so you can pan freely across your entire factory, inspect distant outposts, or view orbital Space Platforms.',
        controlHint: 'Press [M] -> Instant Remote View',
        goalId: 'capytorio_open_remote',
        goalLabel: 'Toggle Remote View ([M])',
      },
      {
        id: 'capytorio_search',
        title: 'Find Any Machine or Ore with Map Search ([Ctrl+F])',
        instruction:
          'Press [Ctrl+F] (or click the Search icon) to filter buildings, recipes, trains, or raw ore patches and snap the camera right to them.',
        controlHint: 'Press [Ctrl+F] -> Map Search Panel',
        goalId: 'capytorio_open_map_search',
        goalLabel: 'Open Map Search ([Ctrl+F])',
      },
    ],
  },
  {
    id: 'capybara_organs_tour',
    title: '3D Capybara Internal Organs Explorer ([O])',
    badge: 'Biology',
    summary:
      'Open the anatomical cutaway explorer ([O]) to peel back fur and inspect the Capybara’s animated 3D heart, lungs, digestive tract, brain, and skeletal biomechanics.',
    durationLabel: '3 steps · Interactive',
    launchTarget: 'organs_explorer',
    steps: [
      {
        id: 'organs_open',
        title: 'Open the 3D Organs Explorer ([O])',
        instruction:
          'Press [O] (or use the Organs button in the HUD) to open the Capybara Internal Anatomy Explorer panel.',
        controlHint: 'Press [O] -> Organs Explorer',
        goalId: 'organs_open_menu',
        goalLabel: 'Open Organs Explorer ([O])',
      },
      {
        id: 'organs_cutaway',
        title: 'Activate 3D Anatomical Cutaway View',
        instruction:
          'When the 3D Organs Explorer activates, the transparent cutaway reveals the beating heart, breathing lungs, and layered internal organs in real time. Drag to orbit or zoom closer.',
        controlHint: 'Organs Explorer [O] · Drag to Orbit',
        goalId: 'organs_toggle_cutaway',
        goalLabel: 'View 3D Organ Cutaway',
      },
      {
        id: 'organs_subsystem',
        title: 'Inspect an Organ Subsystem',
        instruction:
          'Select any anatomical subsystem (Circulatory, Respiratory, Digestive, Nervous, or Skeletal) and drag to orbit around the living 3D cutaway.',
        controlHint: 'Click Subsystem Tab · Drag to Orbit',
        goalId: 'organs_select_subsystem',
        goalLabel: 'Select an Organ Subsystem',
      },
    ],
  },
  {
    id: 'genesis_setup',
    title: 'Pilot, Ship & Universe Setup',
    badge: 'Setup',
    summary:
      'Customize your Capybara pilot, fur color, hat, Chrono-Vessel trim, and universe physics.',
    durationLabel: '2 steps · Quick',
    launchTarget: 'genesis_setup',
    steps: [
      {
        id: 'genesis_pilot',
        title: 'Choose Your Pilot & Spaceship',
        instruction:
          'Pick a Capybara archetype, fur style, and hat in the Pilot tab, then customize your saucer canopy and Cherenkov thrusters in Spaceship.',
        controlHint: 'Pilot & Spaceship Tabs',
      },
      {
        id: 'genesis_universe',
        title: 'Tune Physics & Launch',
        instruction:
          'Adjust the Fine-Structure Constant in Universe α if you like, then click Launch Chrono-Vessel (or close to keep playing where you left off).',
        controlHint: 'Launch Chrono-Vessel or Close',
      },
    ],
  },
];

export function isCapytorioTutorial(tutorial: Pick<CapyTutorial, 'launchTarget'>): boolean {
  return (
    tutorial.launchTarget === 'capytorio' ||
    tutorial.launchTarget === 'capytorio_autopilot' ||
    tutorial.launchTarget === 'capytorio_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_red_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_green_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_military_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_blue_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_purple_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_yellow_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_space_science_autopilot' ||
    tutorial.launchTarget === 'capytorio_coal_power_autopilot' ||
    tutorial.launchTarget === 'capytorio_logistics_autopilot' ||
    tutorial.launchTarget === 'capytorio_rail_autopilot' ||
    tutorial.launchTarget === 'capytorio_nuclear_autopilot' ||
    tutorial.launchTarget === 'capytorio_circuits_autopilot' ||
    tutorial.launchTarget === 'capytorio_defense_vehicles_autopilot' ||
    tutorial.launchTarget === 'capytorio_quality_beacons_autopilot' ||
    tutorial.launchTarget === 'capytorio_advanced_rail_autopilot' ||
    tutorial.launchTarget === 'capytorio_blueprints_planning_autopilot' ||
    tutorial.launchTarget === 'capytorio_lava_world_autopilot' ||
    tutorial.launchTarget === 'capytorio_zappy_world_autopilot' ||
    tutorial.launchTarget === 'capytorio_swamp_world_autopilot' ||
    tutorial.launchTarget === 'capytorio_penguin_world_autopilot' ||
    tutorial.launchTarget === 'capytorio_space_ship_autopilot' ||
    tutorial.launchTarget === 'capytorio_booped_planet_autopilot' ||
    tutorial.launchTarget === 'capytorio_bio_world_autopilot'
  );
}

export const CAPYTORIO_TUTORIALS: CapyTutorial[] = CAPYGAME_TUTORIALS.filter(isCapytorioTutorial);

export const CAPYGAME_OTHER_TUTORIALS: CapyTutorial[] = CAPYGAME_TUTORIALS.filter(
  (tut) => !isCapytorioTutorial(tut)
);

export function getTutorialById(tutorialId: string | null | undefined): CapyTutorial | null {
  if (!tutorialId) return null;
  return CAPYGAME_TUTORIALS.find((t) => t.id === tutorialId) ?? null;
}

export function clampTutorialStepIndex(tutorial: CapyTutorial, stepIndex: number): number {
  if (!Number.isFinite(stepIndex) || tutorial.steps.length === 0) return 0;
  return Math.max(0, Math.min(tutorial.steps.length - 1, Math.trunc(stepIndex)));
}

export function stepTutorialState(
  state: ActiveTutorialState | null,
  delta: -1 | 1
): ActiveTutorialState | null {
  if (!state) return null;
  const tutorial = getTutorialById(state.tutorialId);
  if (!tutorial || tutorial.steps.length === 0) return null;
  const nextIndex = state.stepIndex + delta;
  if (nextIndex >= tutorial.steps.length) {
    return null;
  }
  return {
    tutorialId: tutorial.id,
    stepIndex: Math.max(0, nextIndex),
  };
}
