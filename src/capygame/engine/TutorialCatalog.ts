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
  | 'capytorio_lava_world_autopilot'
  | 'capytorio_zappy_world_autopilot'
  | 'capytorio_swamp_world_autopilot'
  | 'capytorio_penguin_world_autopilot'
  | 'capytorio_space_ship_autopilot'
  | 'capytorio_booped_planet_autopilot'
  | 'capytorio_bio_world_autopilot'
  | 'genesis_setup';

export interface TutorialStep {
  id: string;
  title: string;
  instruction: string;
  controlHint: string;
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
    id: 'capytorio_bio_world_autopilot',
    title: 'Living Bio-World (Autopilot)',
    badge: 'Autopilot',
    summary:
      'Watch your Capybara construct a Living Bio-World meadow: 4 Starter Companion Bees physically build a Bio Workshop, tame and assign a Friendly Kennel bandana dog to staff it, pollinate blooming citrus trees into Honey & fallen oranges at a Beehive Beeport, and tether an Uncommon Sausage-Dog Miner onto ore feeding a Sausage-Dog Belt.',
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
        title: 'Citrus Grove Honey Hive & Tethered Sausage-Dog Miner',
        instruction:
          'Places a powered Beehive Beeport beside blooming citrus trees so Forager Bees pollinate fallen oranges and brew Honey, then leashes and tethers a second bandana dog onto an Uncommon Electric Mining Drill to ripple-deliver ore onto a Sausage-Dog Belt.',
        controlHint: 'Live Bees · Honey Fuel · Tethered Ripple-Ore Miner',
      },
    ],
  },
  {
    id: 'cosmic_tour',
    title: 'Cosmic Scale & Flight Tutorial',
    badge: 'Space',
    summary:
      'Learn how to pilot the Chrono-Vessel from the Multiverse down through galaxies, planets, and tiny micro-worlds.',
    durationLabel: '3 steps · ~1 min',
    launchTarget: 'cosmos',
    steps: [
      {
        id: 'cosmic_speed',
        title: 'Zoom & Pause Across Scales',
        instruction:
          'Use the +, Play/Pause, and - buttons at the bottom-right (or scroll your mouse wheel) to zoom smoothly from the surface all the way to the multiverse.',
        controlHint: 'Wheel / Bottom-Right +, Pause, - Rail',
      },
      {
        id: 'cosmic_spiral',
        title: 'Switch Between Spiral & Straight',
        instruction:
          'Tap the Spiral / Straight toggle above the + / - zoom buttons to orbit 360° around each cosmic band or fly straight through.',
        controlHint: 'Spiral Toggle · Drag or M to Look',
      },
      {
        id: 'cosmic_land',
        title: 'Jump to Any Scale or Switch Games',
        instruction:
          'Open the Scale Scrubber in the top bar to jump straight to any scale (from Multiverse down to Planck), or use the top-bar switcher to jump into Forest Games or Capytorio.',
        controlHint: 'Top Bar: Infinite Zoom · Forest Games · Capytorio',
      },
    ],
  },
  {
    id: 'sanctuary_basics',
    title: 'Forest Games & Capy-Snake Tutorial',
    badge: 'Forest',
    summary:
      'Roam one unified sunny island, match oranges to grow longer, and walk seamlessly into Lagoon, Stampede, and Yuzu Mountain.',
    durationLabel: '3 steps · ~1 min',
    launchTarget: 'sanctuary',
    steps: [
      {
        id: 'sanctuary_move',
        title: 'Walk, Jump & Look Around',
        instruction:
          'Move with WASD or Arrow keys (or drag on touch), tap Space to jump, and drag the screen to orbit the camera behind your Capybara.',
        controlHint: 'WASD · Space Jump · Drag / M Look',
      },
      {
        id: 'sanctuary_oranges',
        title: 'Grow Your Capy-Snake Trail',
        instruction:
          'Check the colored orange resting on your Capybara’s head, then bump citrus trees carrying that same fruit to add segments to your back.',
        controlHint: 'Match Head Orange -> Bump Trees',
      },
      {
        id: 'sanctuary_bridges',
        title: 'Dash, Belly-Flop & Roam the Island',
        instruction:
          'Press Shift or Q to Dash, Ctrl or C mid-air for a Belly-Flop splash, or roam straight across the unified island meadow to reach Lagoon, Stampede, and Yuzu Mountain.',
        controlHint: 'Shift/Q Dash · Ctrl/C Dive · Explore',
      },
    ],
  },
  {
    id: 'capytorio_basics',
    title: 'Capytorio Controls & Basics',
    badge: 'Manual Guide',
    summary:
      'Self-paced manual controls walkthrough: mine starter resources, smart-drag belts, pipes & poles, power machines via docked UFO or coal boilers, and inspect with Capypedia.',
    durationLabel: '4 steps · ~2 min',
    launchTarget: 'capytorio',
    steps: [
      {
        id: 'capytorio_mine',
        title: 'Gather Ore, Wood & UFO Salvage',
        instruction:
          'Walk near Iron, Copper, Coal, Stone, or citrus trees and press E (or click/tap) to mine starter materials. Your docked UFO Landing Pad holds starter gear and supplies 40 MW of starter power while parked.',
        controlHint: 'WASD Move · E / Click Mine · Docked UFO 40 MW',
      },
      {
        id: 'capytorio_build',
        title: 'Smart-Drag Belts, Pipes & Poles',
        instruction:
          'Choose a tool from the quickbar (keys 1–0), press R to rotate, and click or drag across the ground to lay drills, auto-turning belts (jumping obstacles with undergrounds), pipes, and power poles. Drag Underground belts directly over straight belts to tunnel.',
        controlHint: '1–0 Select · R Rotate · Drag Build · Ctrl+Z Undo',
      },
      {
        id: 'capytorio_power',
        title: 'Craft, Power & Pipe Steam',
        instruction:
          'Press I to open Inventory & Crafting with inline quick-craft, wire machines with Electric poles, or pipe shoreline Water from an Offshore pump into coal-fueled Boilers and Steam engines for 165°C steam power.',
        controlHint: 'I Inventory/Craft · F Fuel Boilers · V Camera',
      },
      {
        id: 'capytorio_pedia',
        title: 'Inspect Machines & Open Capypedia',
        instruction:
          'Click any machine or chest to inspect buffers, hold Alt + Left-Click (or long-press on touch) on any entity to open its Capypedia entry, or switch to an Autopilot tutorial anytime.',
        controlHint: 'Click Inspect · Alt+Click / Long-Press Capypedia',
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
