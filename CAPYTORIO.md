# Capytorio -- Player Guide & Technical Reference

**Capytorio** is CapyGame's standalone 3D factory-automation game, lovingly inspired by Factorio (by Wube Software). You play as a resourceful capybara who crash-lands a UFO onto a sunlit mineral frontier, builds automated mining, smelting, belt, fluid, rail, power, and bot networks in full 3D, shooes playful non-lethal Meadow Sausage Dogs with boops and turrets, researches `275` technologies, and launches rockets and orbital Space Platforms across five Space Age planets.

Play right in your browser at [capyboop.com](https://capyboop.com/) with no accounts, no downloads, full desktop and mobile touch support, and offline play.

- For CapyGame's overall multi-mode engine, Infinite Zoom, and Forest Games architecture, see [`GAME.md`](./GAME.md).
- For test suites, soak runners, and CI verification commands, see [`TESTING.md`](./TESTING.md).

### Contents

- [Visual Showcase](#visual-showcase)
- [1. What Is Capytorio?](#1-what-is-capytorio)
- [2. Key Features](#2-key-features)
- [3. How It Works](#3-how-it-works)
- [4. How Capytorio Compares to Factorio](#4-how-capytorio-compares-to-factorio)
- [5. Technical Architecture Overview](#5-technical-architecture-overview)
- [6. Subsystem & Module Breakdown](#6-subsystem--module-breakdown)
- [7. Files, Code & Implementation Reference](#7-files-code--implementation-reference)
- [8. Credits & Attribution](#8-credits--attribution)

---

## Visual Showcase

<p align="center">
  <img src="./docs/gallery/capygame_capytorio.png" alt="Capytorio 3D Starter Factory on Capys World" width="92%" />
  <br>
  <em>Capys World Automated Factory (68-degree Oblique view): electric mining drills, stone and electric furnaces, dual-lane transport belts, splitters, inserters, assembling machines with Alt-Mode medallions, steam and solar power, research labs, and live entity inspection.</em>
</p>

| **3D Chase Camera (`Shift+V`)** | **Autopilot Tutorial Director** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_3d_chase.png" alt="Capytorio 3D Chase Camera Looking Over Capybara Hero Across Active Factory" width="100%" /> | <img src="./docs/gallery/capytorio_autopilot_tutorial.png" alt="Capytorio Autopilot Tutorial Director Building an Expandable Electric Smelting Array" width="100%" /> |
| *Toggle seamlessly into over-the-shoulder 3D Chase view to walk alongside steam engines, belts, drills, assemblers, and labs* | *Built-in Autopilot walks and constructs expandable smelting columns and starter malls live while explaining each engineering decision* |

| **16-Direction Ground & Elevated Railways & Vehicles** | **Nuclear Power, Heat/Fluid Networks & Beeport Bots** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_rails_vehicles.png" alt="Capytorio Curved Railways, Elevated Viaduct, Articulated Trains, Capytron, Tank, and Car" width="100%" /> | <img src="./docs/gallery/capytorio_nuclear_bots.png" alt="Capytorio Nuclear Reactors, Glowing Heat Pipes, Oil Refinery, Combinators, and Flying Bees" width="100%" /> |
| *Curved 16-direction ground rails, elevated overpass viaducts, multi-car Locomotive + Cargo/Fluid trains, concrete/hazard yards, and drivable Capytron, Tank, and Car* | *Paired 5x5 Nuclear Reactors with glowing ground-level Heat Pipes, Heat Exchangers, Steam Turbines, Oil Refinery, Chemical Plants, Combinators, and flying Forager Bees* |

| **Meadow Sausage Dogs & Turret Defenses** | **275-Node Interactive Visual DAG Tech Tree** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_sausage_dogs.png" alt="Capytorio Meadow Sausage Dogs Approaching Stone Walls, Gates, and Turrets" width="100%" /> | <img src="./docs/gallery/capytorio_tech_tree.png" alt="Capytorio 275-Node Visual DAG Tech Tree with Planet Tabs and Nuclear Power Highlighted" width="100%" /> |
| *Non-lethal tubular Meadow Sausage Dogs approaching Stone Walls, Gates, Gun/Laser/Flamethrower turrets, and item-laden Fast Transport Belts* | *Pan/zoom 275-node dependency graph with CapySol planet filters, canonical SVG icons, Trigger tech badges, 7-slot research queue, and Capypedia links* |

| **Inventory & Factorio-Style Crafting Menu** | **Live Power & Production Statistics (`[P]`)** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_crafting_menu.png" alt="Capytorio Character Inventory and Crafting Menu with Canonical SVG Icons" width="100%" /> | <img src="./docs/gallery/capytorio_stats_graphs.png" alt="Capytorio Power and Production Statistics Modal with Multi-Planet Tabs and Breakdown" width="100%" /> |
| *Side-by-side Inventory, Armor Grid, and Crafting tabs with canonical SVG icons, live ingredient availability, and one-tap Craft / x5 / All controls* | *Multi-surface MW satisfaction charts and item/fluid throughput history across 5s, 1m, 10m, and 1h rolling windows with per-building breakdowns* |

| **Space Age: Volcanic Lava World Foundry** | **Space Age: Stormy Zappy World Scrap Outpost** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_lava_world.png" alt="Capytorio Lava World Rocket Silo, Foundries, Big Mining Drills, Turbo Belts, and Artillery" width="100%" /> | <img src="./docs/gallery/capytorio_zappy_world.png" alt="Capytorio Zappy World Electromagnetic Plants, Recyclers, Lightning Collector, Accumulators, and Tesla Turrets" width="100%" /> |
| *9x9 Yuzu Rocket Silo, 5x5 Foundries casting molten metals, 5x5 Big Mining Drills, Turbo Transport Belts, and Artillery Turret on volcanic terrain* | *4x4 Electromagnetic Plants, twin Scrap Recyclers, Lightning Collector and Rods charging an Accumulator bank, and Tesla Turrets beside Heavy Oil oceans* |

| **Space Age: Living Swamp World Bio-Outpost** | **Space Age: Frozen Penguin World Fusion Outpost** |
| :---: | :---: |
| <img src="./docs/gallery/capytorio_swamp_world.png" alt="Capytorio Swamp World Agricultural Towers, Biochambers, Stack Inserters, Rocket Turrets, and Tesla Turret" width="100%" /> | <img src="./docs/gallery/capytorio_penguin_world.png" alt="Capytorio Penguin World Fusion Reactor, Fusion Generators, Cryogenic Plants, Railgun, and Heat Pipe Thaw Grid" width="100%" /> |
| *Agricultural Towers, glowing Biochambers, Stack Inserters stacking organic produce on belts, Rocket Turrets, and a Tesla Turret in marshland* | *Paved Ice Platform and Concrete over Ammonia Ocean with Torus Fusion Reactor, Fusion Generators, Cryogenic Plants, Railgun Turret, and Heating Tower thaw grid* |

<p align="center">
  <img src="./docs/gallery/capytorio_space_platform.png" alt="Capytorio Orbital Space Platform in Remote View" width="90%" />
  <br>
  <em>Orbital Space Platform (Capy Express I): zero-gravity Space Platform Hub, Crusher, Solar Panels, Cargo Bays, and twin 4x5 Thrusters managed via the CapySol Remote View switcher.</em>
</p>

---

## 1. What Is Capytorio?

Capytorio is a full-featured, cozy 3D factory-building and automation sandbox that runs directly in a web browser as one of CapyGame's three standalone modes (alongside **Infinite Zoom** and **Forest Games**). You can switch modes from the top bar at any time; your factory pauses cleanly and saves automatically.

- **Start small, scale to a solar system**: Begin with hand-mined ore, burner drills, and a few transport belts on **Capys World**, then grow into sprawling electric grids, oil refineries, nuclear and fusion power plants, elevated rail networks, flying worker bees, orbital Space Platforms, and interplanetary logistics across five unique worlds.
- **Welcoming for newcomers, deep for veterans**: First-time players can launch built-in **Autopilot Tutorials** where the Capybara physically walks around your map building a working Starter Factory, Coal Power Plant, and Science Lab complex while explaining *why* each piece goes where it does. Experienced Factorio players will find authentic `2.1.26` footprints, ratios, recipes, `16`-direction rails, circuit combinators, quality tiers, and lossless blueprint import/export.
- **Cozy and family-friendly by design**: Instead of violent combat, Capys World is patrolled by mischievous, stretching **Meadow Sausage Dogs** that love snacking on fallen oranges and items off belts. Booping them or defending your perimeter with turrets shrinks them harmlessly back to their Kennels while popping every single stolen item safely onto dry land.

---

## 2. Key Features

### Living Bio-World Ecosystem & Classic Mechanical Theme Pack

- **Living Bio-World default & Classic Mechanical Theme Pack**: By default, Capytorio runs as a living biological factory where mushrooms, bees, frogs, giant snails, and Meadow Sausage Dogs perform production in 3D directly on the meadow grass. Switch cleanly at any time in **Settings -> Theme** between **Living Bio-World** and the **Classic Mechanical** theme pack (preserving every classic Factorio-inspired machine and copper wire), plus six independent ON/OFF bio gameplay toggles (**Dog Work Shifts, Feeding & Breaks**—OFF by default for relaxed factory testing and auto-staffing already-placed buildings when enabled—plus **Honey Fuel**, **Dog Leash Mining**, **Ripple Ore Physics**, **Deep-Dig Quality Ore**, and **Bee Construction**) with **Relaxed Bio**, **Full Living Bio**, and **Classic Rules** quick presets.
- **Mushroom Mycelium power & Spore Beacons**: All four electric pole and substation tiers plus Beacons render as glowing **Mycelium Mushrooms** linked by pulsing subterranean hyphae veins (no overhead wires in bio mode, with a bright root web preview while placing power). Quality mushrooms physically scale up (`1.0x` to `1.68x`) and expand supply and wire reach.
- **Living workshops, Frog inserters, Giant Snail chests, Curved Sausage-Dog Belts & Botanical Buildings**: Assemblers feature **Workshop Dogs** at animated crafting benches, Furnaces feature **Blacksmith Dogs** beside glowing hearths, Inserters use 2-bone IK **Frog / Chameleon / Bullfrog** sticky tongues, and Storage and Logistic Chests are **Giant Spiral-Shell Snails** crowned with role-specific pheromone blossoms. Transport belts run directly on bare grass (with mechanical tracks hidden) as standing **Twin-Lane Sausage Dogs**—bending smoothly around 90-degree corners with planted corner paws, passing through **Rustic Timber Dog-Gate Splitters**, diving into **Earthy Mole-Burrow Underground Belts**, and fusing into a wide dual-lane **Mega-Sausage-Dog** at Turbo/Legendary tiers with items riding centered on their backs. Solar Panels, Accumulators, and Labs render as ground-seated **Heliotrope Sunflowers** (with GPU-instanced sun-tracking blossom tilt driven by live solar output), charge-reactive glowing **Firefly Mason Jars**, and a **Treehouse Botanical Conservatory Lab** with spinning orchid core and dual gyro rings.
- **Extended Bio Power, Living Vine Fluids, Botanical Turrets, Dandelion Rocket Silo & Bio Trains**: Dedicated ground-seated Bio models (`CapytorioBioExtendedModels.ts` and `CapytorioRailBioModels.ts`) extend the Living Bio-World aesthetic across power, fluid, defense, space, and rail networks—**Compost Geyser Boilers** with glowing mulch hearths, **Puffball Steam Engines** and multi-cap **Puffball Steam Turbines** with spinning waterwheels/spore rotors, **Frog & Beaver Shoreline Waterwheel Pumps**, leaf-budded **Living Vine Fluid Pipes** with translucent fluid-tinted sap-dewdrop windows (`CapytorioFluidPipeRenderer.ts`), **Mossy Root-Arch Vine Burrows** (`pipe_to_ground`), ribbed **Botanical Dew-Gourd Cisterns** (`storage_tank`), aiming **Botanical Boop Turrets** (**Snapdragon** Gun, **Dewdrop** Laser, and **Chamomile** Flamethrower), a **Giant Glowing Dandelion Rocket Silo** whose illuminated seedhead rises with build progress and launches skyward, and O(1) theme-swappable **Giant Caterpillar / Sled-Dog Express Locomotives**, **Woven Timber Acorn Cargo Wagons**, and translucent **Honeypot-Ant Fluid Wagons** (`CapytorioRailRenderer.ts`).
- **Beehive Beeports, Flower Pollination, Honey Fuel & Queen Bees**: Tiered golden **Beehives** scale bee capacity and Honey storage with Quality. Idle Forager Bees pollinate flowering fruit trees to trigger natural ripe fruit drops and **Meadow Harmony** bonuses, process nectar into **Honey** fuel (with a `0.35x` limp speed fallback at `0` honey so bases never deadlock), and consume **Royal Jelly** to breed physically larger crowned **Quality Queen Bees** with faster flight, higher carry capacity, and accelerated construction.
- **Universal 112-building Bee Construction**: Hand-placed and blueprinted buildings spawn translucent ghosts built bottom-up piece-by-piece with pollen weld sparks by four orbiting **Starter Companion Bees** plus hive Worker and Queen Bees.
- **Symbiotic Dog Workforce, Unlimited Length, Stretched Sausage-Dog Miners & Deep-Dig Quality**: A **Starter Friendly Meadow Kennel** near landing houses rested bandana-wearing tamed dogs (never raiding belts, immune to turrets). Leash and assign dogs via the floating desktop/mobile action pill (`[F]`), feed fallen fruit with no length cap for longer shifts and coiled workshop tails, boost shifts with **Orange**, **Honey**, **Royal Jelly Biscuit** treats or **`[Space]` Belly-Rubs**, and let hive **Herding Bees** airlift dogs to vacant stations (scaling up to 3-bee teams for mega-dogs). Burner, Electric, and Big Mining Drills render as ground-seated rocky ore pits with stretched wild-identical **Tethered Sausage-Dog Miners** hitched between twin timber posts—pumping live 3D ore chunks in dorsal ripples up their backs straight onto adjacent Sausage-Dog Belts (with lateral slip-drop bouncing, autonomous head re-eating, and deeper digging unlocking up to **Legendary** ore directly).
- **Procedural Web Audio Bio Soundscape**: Zero-allocation, cooldown-gated, and spatially distance-attenuated Web Audio foley (`AudioSynthesisMath.ts` + `AudioService.ts`) brings Bio mode to life with marimba pollen chimes on bee construction completion, megabase-throttled Frog Inserter tongue slurps, brass leash clips, cheerful double barks on belly-rubs and workshop assignments, juicy orange/treat crunches, sleepy dog yawns on tired shift exits, pentatonic mycelium harmonic shimmers when placing mushroom poles/substations/beacons, and a warm bandpass bee-buzz ambient drone when bees are flying overhead (all cleanly silenced when switching to Classic Mechanical mode, muting, pausing, or zooming above `85 m` / `120 m`).
- **Multi-Planet Bio Crews & Orbital EVA Suits**: Every surface adapts Living Bio-World crews via `getBioCrewProfileForSurface()` (`CapytorioBioContracts.ts`) without deadlocking off-world shifts (`hasNativeBioShiftKennels()`): volcanic ember crews on **Lava World**, bioluminescent moss crews on **Swamp World** (eating native `yuzu_melon` treats alongside `orange`), spark-charged crews on **Zappy World**, upright tuxedo **Penguin** workshop and belt crews on **Penguin World**, and translucent cyan-glass **Space-Helmeted EVA** workshop dogs, belts, miners, and bees aboard **Space Platforms** (with Bio settings propagated automatically on planet travel).
- **Living Bio-World 4-Phase Autopilot Tutorial**: Launch **Living Bio-World (Autopilot)** (`capytorio_bio_world_autopilot`, lazily isolated in `feature-capytorio-tutorial-bio`) from Capypedia (`? Help`) to watch Starter Companion Bees physically build a Bio Workshop, leash and assign a Friendly Kennel bandana dog to craft Iron Gears, pollinate blooming citrus trees into fallen oranges and Honey at a powered Beehive Beeport, and tether a second bandana dog onto an Uncommon Electric Mining Drill ripple-delivering ore onto a Sausage-Dog Belt—tracked live in `CapytorioTutorialDirectorBar`'s compact Bio telemetry strip (`autopilot-bio-strip`).

### 3D Factory Automation & Logistics

- **Complete production catalog**: `112` live placeable buildings, `317` live recipes, `22` Base + Space Age fluids, and `318` catalog items rendered as sculpted multi-color 3D models on belts and inside inserter hands.
- **Four belt tiers & smart routing**: Transport, Fast, Express, and Turbo belts (`15 / 30 / 45 / 60` items/s), Splitters, tier-matched Underground Belts (`5 / 7 / 9 / 11` tile spans supporting belt weaving), and smart-dragging that automatically turns corners and jumps obstacles with underground tunnels.
- **Flexible inserters & chests**: Burner, Electric, Long-Handed, Fast, Bulk, and 4-high **Stack Inserters**, plus Wooden/Iron/Steel and all 5 Logistic Chests with authentic Factorio stack sizes, red-bar slot limits, and `Spoiled first` / `Freshest first` priority modes.
- **Blueprints, Copy/Cut/Paste & Undo/Redo**: Box or polygon selection, 90-degree rotation, horizontal/vertical flipping, persistent Blueprint Library, **Deconstruct** filters (Buildings / Trees / Ground Items), **Move-to-Ghost** building relocation, and full Factorio 2.0/2.1 blueprint string & blueprint-book import/export (including `parameter-0..9` substitution).

### Power Grids, Fluids, Thermal Heat & Quality

- **Electric grids**: Small, Medium, Big (`2x2`), and Substation (`2x2`) poles with auto-spacing pole drag, sagging 3D copper catenary wires, `420 s` day/night solar curves, `5 MJ` Accumulators, Coal Steam Boilers/Engines, Nuclear Steam Turbines, and Fusion Generators.
- **Fluid networks**: Contiguous segment-based pipelines, `10`-tile `Pipe to ground` pairs with smart-drag obstacle jumping, fluid-tinted sight-glass pipes, fluid-mixing guards with one-click Flush, Offshore Pumps, directional Pumps, Storage Tanks, Oil Refineries, and Chemical Plants.
- **Thermal heat & Nuclear / Fusion**: Conservative finite-difference thermal solver (`15 C` to `1000 C`) for `5x5` Nuclear Reactors (`+100%` neighbor bonus), `3x3` Heating Towers, flat walkable ground-level Heat Pipes, Heat Exchangers, and Penguin World `6x6` Fusion Reactors coupled to `3x5` Fusion Generators.
- **5-Tier Quality, Modules & Recyclers**: Full Factorio 2.0/2.1 Quality tiers (`Normal` through `Legendary`) scaling machine speed, power, beacon efficiency, science pack durability (`1x`–`6x`), cargo wagon capacity, locomotive power, and equipment grids, paired with `2x4` Recyclers (`25%` salvage).

### 16-Direction Ground & Elevated Railways, Trains & Vehicles

- **Factorio 2.1 railway geometry**: Radius-13 `16`-direction straight, diagonal, half-diagonal, and curved steel tracks (`curved_a`, `curved_b`), `4x16` Rail Ramps, `3x3` Rail Support piers, elevated concrete viaduct overpasses, Train Stops with priority (`0`–`255`) and train limits, and 4-state (`green` / `yellow` / `red` / `blue`) deadlock-safe regular and chain signals.
- **Smart Rail Planner & automated trains**: Click-to-plan green build arrows and drag-to-curve routing (S-bends, 90-degree turns, 26-tile U-turns, auto overpasses), articulated multi-car trains (`Locomotive`, `Cargo wagon`, `50,000` `Fluid wagon`, `Artillery wagon`), Named Train Groups, Wait Conditions, and Schedule Interrupts.
- **Drivable vehicles**: Explicit `[Enter]` / `Drive` boarding for the **Car**, tree-clearing tracked **Tank** (3-weapon selector), and 8-leg IK **Capytron** that steps cleanly over buildings, belts, pipes, and water with remote tap-waypoints and its own personal Beeport.

### Circuits, Beeport Bots & Personal Equipment

- **Circuit Network**: Free Red and Green wires, wireless Radar planetary signal buses, 1-tick 32-bit `Int32` Constant, Arithmetic, Decider 2.0 (`AND`-over-`OR`, `SIGNAL_EACH`, per-wire masks), and Selector combinators, plus RGB Small Lamps, Programmable Speakers, Display Panels, Power Switches, and belt/machine/train/pipe circuit readouts.
- **Beeport logistic & construction network**: `4x4` Beeports dispatching flying **Forager Bees** (logistics) and **Worker Bees** (building ghosts, upgrading, deconstructing, and clearing cliffs with Cliff Explosives).
- **Unified 16-module Equipment Grid**: Equip Modular, Power, Power MK2, and jetpack-hovering **Mech Armor** (plus Tank and Capytron vehicle grids) with Portable Fusion Reactors, Batteries, Exoskeletons, Belt Immunity, Energy Shields, Nightvision, Personal Beeports, Personal Laser Defense, and Discharge Defense.

### Five Space Age Worlds & Orbital Space Platforms

- **Five procedural WASM planets** (plus `Solar System Edge` and `Booped Planet`), each with distinct terrain, liquids, procedural cliffs, and signature factory puzzles:
  - **Capys World**: Balanced grassy starting world with Iron, Copper, Coal, Stone, Uranium, Crude Oil, citrus orchards, and Meadow Sausage Dogs.
  - **Lava World**: Volcanic basalt frontier with `1500 C` magma shorelines, Sulfuric Acid geysers, `5x5` **Foundries** (`+50%` productivity molten casting), `5x5` **Big Mining Drills** (Tungsten & Calcite), **Turbo Belts**, **Artillery**, and 64-segment non-lethal Lava Mega-Sausage-Dogs.
  - **Zappy World**: Stormy scrap world with nocturnal `180 s` lightning storms harvested via Lightning Rods and Collectors, 12-output **Scrap Recycling**, Heavy Oil oceans bridged by elevated rail piers, `4x4` **Electromagnetic Plants**, **Tesla Turrets**, and **Mech Armor**.
  - **Swamp World**: Living marsh world with `7x7` **Agricultural Towers**, nutrient-fueled **Biochambers**, real-time Quality-scaled **Spoilage** (`+30%`/tier), `5x5` **Captive Kennels**, 4-high **Stack Inserters**, Capys World **Biolabs**, and non-lethal Swamp Dogs.
  - **Penguin World**: Sub-zero Ammonia Ocean world requiring 2-step **Ice Platform + Concrete** (or `Foundation`) paving, `< 30 C` entity freezing thawed by `>= 30 C` Heat Pipe & Heating Tower grids, `5x5` **Cryogenic Plants**, closed Fluoroketone cooling loops, `6x6` **Fusion Reactors**, and `3x5` **Railgun Turrets**.
- **Orbital Space Platforms & UFO Flight**: Launch `9x9` **Rocket Silos** (`1,000 kg` payload cap) to construct zero-gravity **Space Platforms** (`Space platform hub`, `Asteroid collectors`, `Crushers`, `Cargo bays`, `Solar panels`, and dual-propellant `4x5` `Thrusters`), manage any surface via **Remote View (`[M]`)**, or fly your UFO personally through orbital insertion, interplanetary cruise, and atmospheric re-entry.

### Cozy Perimeter Defense & Meadow Sausage Dogs

- **Non-lethal playful raiders**: Wild `4x4` Kennels generate outside the starting sanctuary and wake up as your active factory's `32x32`-chunk pollution cloud reaches them (passive belts and chests create zero pollution).
- **Expressive 3D dachshunds**: Smooth tubular C1 Hermite bodies marching on traveling metachronal millipede legs across 4 evolution tiers (`Small`, `Medium`, `Big`, `Behemoth`), capable of A* pathing around walls, squeezing through splitters, and getting playfully sucked through underground belts.
- **Counterplay & Peaceful Mode**: Shoo dogs directly on foot with **Boop (`[Space]`)**, or defend with Stone Walls, sliding Gates, cushioned Land Mine boop-pads, and Gun, Laser, oil-piped Flamethrower, Tesla, Rocket, Artillery, and Railgun turrets. Toggle **Peaceful Sausage Dogs** live in Settings or Map Generation at any time.

### Built-In Autopilot Tutorials, Capypedia 2.0 & Visual Tech Tree

- **Modular Autopilot Tutorials & Dual-Sided Corridor Layout Intelligence**: Launch **Starter Factory (Mining, Smelting & Mall)**, **Coal Power Plant**, **Red Science & Labs**, **Green Science**, **Military Science**, **Chemical (Blue) Science & Oil**, **Production (Purple) Science**, **Utility (Yellow) Science**, **Space (White) Science & Rocket Silo** (launching and automating an orbital Space Platform live via Remote View `[M]`), or the **Full Science Spine (Red to Blue)** individually from Capypedia (`? Help`). Science layouts are synthesized directly from the recipe dependency graph into flush-aligned, outward-expandable production bays on both sides of a slim, seed-adaptive corridor (zero directional bias, strict ore-patch miner clearance, automatic half-belt merging, track reuse, obstacle skewing/bending/relocation, and live spine adoption for existing player factories). Watch the Capybara build while explaining its engineering choices (`Why` notes), or click **Take Over** at any moment.
- **Smart Research List & 275-Node Visual DAG Tech Tree**: Browse all `275` Base + Space Age technologies (including `32` gameplay-triggered Trigger techs and `25` repeatable infinite research families). The Research list defaults to **Smart** ordering (Active and Queued first, Ready researchable techs at the top, missing lab science marked `Need Sci`, Locked and Done at the bottom), tracks which science packs have been supplied to labs across saves and planets (even in Free Build mode), and provides Status/Sort dropdowns plus unlocked/supplied science pack AND filter chips (alongside a `Trigger` chip). Switch to the pan/zoom **DAG Tree** to filter by CapySol planet and schedule up to 7 techs in the **Research Queue**.
- **Capypedia 2.0 & Capytorio Sim Lab**: Inspect any item, fluid, recipe, building, planet, quality tier, or technology with canonical SVG icons and deep links, or launch the in-browser **Capytorio Sim Lab** (`#simlab`) to watch real automated test suites construct and animate live 3D factories.

---

## 3. How It Works

### Your Gameplay Loop on Capys World

1. **Land & gather basics**: You start next to your docked UFO Landing Pad, which acts as a free `40 MW` Substation hub while the UFO is parked. Click nearby ore tiles or citrus trees to gather starter Iron, Copper, Coal, Stone, Wood, and Fresh Oranges (chopped trees topple into rolling logs that shed collectible oranges).
2. **Automate your first lines (or watch Autopilot)**: Place Mining Drills over ore mounds, feed Stone or Electric Furnaces, and lay dual-lane Transport Belts with Inserters into Assembling Machines. As solid ore patches are mined, the 3D ore mounds gradually excavate into real quarry dips.
3. **Scale power & research**: Once your factory outgrows the UFO pad or you want to fly the UFO away, build a shoreline Offshore Pump, Boilers, and Steam Engines (or Solar + Accumulators), feed Science Packs into Labs, and open **Tech (`[T]`)** to unlock new tiers.
4. **Expand with trains, bots, blueprints & circuits**: Lay curved and elevated railways to haul distant ore and oil, wire Red/Green combinators for smart control, stamp saved Blueprints across concrete yards, and deploy Beeports so flying bees build and resupply automatically.
5. **Defend your meadow**: Place Walls, Gates, and Turrets along active factory flanks—or walk right up and press `[Space]` to Boop raiding Sausage Dogs back home and recover every dropped item.
6. **Launch into the CapySol solar system**: Build a `9x9` Rocket Silo, assemble an orbital Space Platform, fly to Lava World, Zappy World, Swamp World, and Penguin World, unlock planetary sciences, and push past the **Solar System Edge** toward the **Booped Planet**.

### Controls & Ergonomics

Capytorio is designed for full parity across **keyboard + mouse**, **mouse-only desktop**, and **mobile touch**:

| **Action** | **Controls & Behavior** |
| :--- | :--- |
| **Camera & Zoom** | Defaults to steep **68-degree Oblique** view; toggle to **3D Chase** with `Shift+V` or HUD button. Mouse wheel / pinch / `+/-` zooms continuously from close-up factory view all the way to planetary orbit. |
| **Move & Pathing** | `WASD` / Arrow keys, left-drag in empty-hand mode, or middle-drag with any tool. Quick right-click empty ground (or press `Home`) runs hierarchical A* pathing around cliffs, lakes, and buildings. |
| **Build & Smart Drag** | Left-click to place; drag with belts, pipes, underground pipes, heat pipes, or poles to auto-turn, auto-space, and jump obstacles with underground tunnels (holding left-click works while walking with `WASD`). |
| **Rotate, Flip & Pipette** | `[R]` rotates ghosts, blueprints, or placed buildings (right-click Rotate turns CCW); `[H]` / `[V]` flips blueprints, inserters, pumpjacks, burner drills, and fluid machines; `[Q]` pipettes hovered buildings or clears Copy/Paste mode. |
| **Inspect, Move & Help** | Click any building or tile to open the top-right Entity Inspector (with **Move-to-Ghost**, **Copy/Paste Config**, fluid gauges, fuel/ammo slots, and **Capypedia** link). Mobile `450 ms` long-press on any inventory/quickbar slot opens Capypedia directly. |
| **Blueprints & Deconstruct** | Copy (`Ctrl+C`), Cut (`Ctrl+X`), Paste (`Ctrl+V`), Deconstruct (`Alt+D` with Buildings / Trees / Ground Items toggles), and Undo/Redo (`Ctrl+Z` / `Ctrl+Y`). |
| **Maps, Graphs & Pause** | `[M]` opens **Remote View** across all surfaces; `[Ctrl+F]` opens **Map Search** with 3D highlight beacons; `[P]` opens live **Power & Production Graphs** (`5s / 1m / 10m / 1h`); `[Shift+Space]` toggles **Interactive Pause** (freezes simulation while keeping building, inspection, and planning fully usable). |
| **Sandbox & Deep Links** | Toggle **Free Build (`Cheat`)** in Capytorio Settings for instant zero-cost creative building, or toggle **Belt End Spill** (`capytorioBeltEndSpill`). Camera position persists in URL hashes (`#factory,<gx>,<gz>,<zoom>`). |

### Cozy World Interactions & Movement Details

- **Belt & underground tunnel rides**: Standing idle on a moving belt carries your Capybara smoothly along the line—and right into tier-matched `Underground belt` tunnels at exact belt speed (`1x / 2x / 3x`) before popping out the exit hood (walking or dashing never sucks you in, and pressing any movement key exits immediately).
- **Pipe vaulting & hot heat-pipe foot avoidance**: Crossing pipelines triggers a smooth parabolic vault jump. Cool ground-level Heat Pipes (`< 110 C`) are calmly walkable; scorching pipes (`>= 110 C`) make your Capybara step carefully into cool floor pockets, puff steam/sparks on hot contact, and hop briskly across heated grids.
- **Swimming & wet-dog fur shake**: Entering lakes plays a dive splash with swimming wake ripples and a parabolic shore leap followed by a rapid wet-dog torso/head/ear shake flinging radial water droplets.
- **Docked UFO Landing Pad power**: The Landing Pad's `40 MW` starter reactor supplies power only while your UFO is parked on it; taking off drops pad generation to `0 MW` while keeping its Substation wire connections active.
- **Inventory & stack rules**: Your Capybara's personal pocket inventory stays unlimited for stress-free building, while chests (`16 / 32 / 48` slots), Beeports, Agricultural Towers, Recyclers, Labs, Turrets (`1`-slot ammo exclusivity), and fuel buffers honor authentic Factorio `2.1.26` stack sizes (`200` circuits/cables/science/magazines, `100` plates/gears/belts/pipes, `50` ore/coal/fuel cells/poles, `20` rocket fuel/beacons, `1` rocket silos/nuclear fuel).

### Saves, Offline Play & Multi-Tab Safety

- **Local by default**: Your entire factory—every surface, machine, belt item, fluid segment, thermal temperature, quality tier, circuit wire, rail, train, vehicle, blueprint, and Sausage Dog kennel—saves automatically to your browser (`capy_game_save_v3`) on idle intervals and whenever you switch modes.
- **Large megabase overflow & backups**: Factories exceeding `1.5 MB` transparently overflow into revision-keyed IndexedDB (`capy_game_factory_idb_v1`) off the main thread. You can export/import full JSON backups (`capygame-save-bundle-v2`) in Settings or opt into personal Google Drive sync (`drive.file`).
- **Multi-tab protection**: A revision guard (`capy_game_save_meta_v1`) detects when another browser tab has newer progress so an idle background tab can never overwrite your active factory.

---

## 4. How Capytorio Compares to Factorio

Capytorio is an unofficial fan tribute built from scratch in TypeScript, Three.js, and WebAssembly. It aims to feel instantly natural to Factorio players while embracing a cozy, browser-native 3D identity.

### What Feels Immediately Familiar

- **Factorio `2.1.26` catalog & math**: Canonical building footprints (`3x3` electric furnaces, `5x5` nuclear reactors & foundries, `9x9` rocket silos), crafting speeds, module/beacon diminishing-return curves (`1.5 / sqrt(n)`), `320x320` fluid segments, `10`-tile underground pipes, `5/7/9/11`-tile underground belts, `275` Base + Space Age technologies, `32` trigger techs, and 5-tier Quality scaling.
- **Factorio 2.0/2.1 railways, circuits & blueprints**: Radius-13 `16`-direction ground and elevated rails, 4-state chain signals, Train Groups & Interrupts, Decider 2.0 multi-clause combinators, `snap-to-grid` & parameterized blueprints, plus compatible Factorio Blueprint String and Map Exchange String import/export.
- **Veteran search aliases**: While all visible UI copy and data packs are 100% Capy-native, typing classic Factorio names into Capypedia, Crafting, Assembler recipe pickers, Tech Tree, Blueprints, or Map Search automatically finds the corresponding Capytorio entry.

### Key Differences from Factorio

| **Area** | **Capytorio Approach** |
| :--- | :--- |
| **3D World & Camera** | Hardware-accelerated WebGL2 3D world with rolling terrain relief, one-sided cliff terraces, ore mounds that excavate into quarry dips, sloped uphill conveyor scoop buckets, toggleable `68-degree Oblique` and `3D Chase` cameras, and seamless UFO flight into orbit. |
| **Tone & Enemies** | 100% cozy and non-lethal: playful tubular **Meadow Sausage Dogs** steal oranges and belt items and get booped or turret-shooed back to their Kennels while popping 100% of items safely onto dry land. Trains give non-lethal boop-hops; Land Mines are cushioned boop-pads; Atomic Bombs are mega-boops. |
| **Theme & Naming** | Capybara-themed CapySol solar system (`Capys World`, `Lava World`, `Swamp World`, `Zappy World`, `Penguin World`, `Booped Planet`), `Beeports` with `Forager`/`Worker Bees`, 8-leg `Capytron`, `Yuzu Rocket` / UFO, and rolling felled citrus trees dropping `Fresh oranges`. |
| **Platform & Access** | Free, source-available web app running directly in desktop and mobile browsers (offline PWA) with full keyboard, mouse-only, and touch controls—zero installation or native binary required. |
| **Onboarding & Tools** | Docked `40 MW` UFO Landing Pad starter power, unlimited player pocket inventory, built-in **Autopilot Tutorials** (Starter Factory, Coal Power, Science & Labs), build-while-paused **Interactive Simulation Pause**, **Free Build (`Cheat`)** sandbox toggle, and the in-browser **Capytorio Sim Lab**. |
| **Implementation** | Clean-room independent TypeScript, React, Three.js, and WASM codebase (using `frankh/factorio-mapgen` under MIT for noise terrain) with zero Wube code or art assets; not affiliated with or endorsed by Wube Software. |

---

## 5. Technical Architecture Overview

The remainder of this document is written for engineers, modders, and contributors exploring Capytorio's internals.

### Spatial & Bundle Isolation

- **World isolation**: Capytorio is spatially isolated (`wx >= 500`, anchored at `CAPYTORIO_WORLD_ORIGIN_X = 1200`, `CAPYTORIO_WORLD_ORIGIN_Z = 0`, tile size `2.5 m`, `16x16` chunks) from Earth's Forest Games island. Entering Capytorio never loads Earth's Forest textures or Rapier3D physics unless the player deliberately flies their UFO to Earth and lands.
- **Cold-boot lazy chunks**: Every Capytorio system is split into lazy-loaded chunks in [`vite.config.ts`](./vite.config.ts) (`feature-capytorio-*`), gated behind standalone entry shims ([`CapytorioStateGuard.ts`](./src/capygame/capytorio/CapytorioStateGuard.ts) and [`CapytorioModuleLoader.ts`](./src/capygame/capytorio/CapytorioModuleLoader.ts)). Playing **Infinite Zoom** or **Forest Games** downloads zero Capytorio simulation, 3D rendering, WASM mapgen, or tutorial code. Every non-vendor chunk stays under the `500 KB` CI budget.

### Multi-Surface Simulation & Off-Thread Workers

- **Decoupled 60 UPS / 60 FPS scheduling**: [`CapytorioUpsScheduler.ts`](./src/capygame/capytorio/sim/CapytorioUpsScheduler.ts) runs fixed-60-UPS factory ticks inside a frame time budget so megabases gracefully trade UPS before dropping 60 FPS camera responsiveness.
- **Zero-allocation hot paths**: Active belts use contiguous zero-splice transport lines; machines use Factorio-style sleep/wake activation; spatial broadphases use `SpatialHashGrid2D` and packed numeric tile keys; rendering and physics reuse module-scoped typed arrays (`Float32Array`, `Int32Array`).
- **Four dedicated Web Workers** (all with automatic synchronous fallback in headless tests):
  1. [`capytorioBackgroundSim.worker.ts`](./src/capygame/capytorio/workers/capytorioBackgroundSim.worker.ts) — Steps inactive background planets at `5 Hz` via pure `CapytorioSurfaceSnapshot` checkpoints.
  2. [`capytorioDogPhysics.worker.ts`](./src/capygame/capytorio/workers/capytorioDogPhysics.worker.ts) — Offloads PBD Sausage Dog spine & separation physics via double-buffered transferables when `>= 5` surface dogs are active.
  3. [`capytorioTerrain.worker.ts`](./src/capygame/capytorio/workers/capytorioTerrain.worker.ts) — Prefetches `32x32` WASM terrain/ore/tree chunks (`MAX_CACHED_FULL_CHUNKS = 1024`, indexed per-chunk cliff tiles via `getCapytorioChunkCliffTileIndices`), bakes orbital clipmap textures, and renders WorldGen previews off-thread.
  4. [`factorySave.worker.ts`](./src/capygame/services/factorySave.worker.ts) — Serializes periodic autosaves and stages `> 1.5 MB` payloads into IndexedDB without blocking frames.

### 3D Rendering & Adaptive LOD Pipeline

- **Pooled instanced rendering**: [`CapytorioMeshBuilder.ts`](./src/capygame/capytorio/render/CapytorioMeshBuilder.ts) renders `84` dedicated 3D machine silhouettes (verified by an automated `THREE.Box3` footprint guard), `65` sculpted multi-color 3D item archetypes (single draw call per shape via baked vertex colors + `aTintMask`), pooled copper/circuit wire `LineSegments`, instanced fluid/heat pipes, dynamic cliff pools (`<= 16,384` walls/caps, `<= 8,192` scree), and `<= 512` flying bees.
- **Terrain relief & orbital clipmap**: A displaced 3D `groundDeck` renders rolling hills, 20-orientation Factorio cliff escarpments (grounded cleanly onto Ring 0 clipmap terrain outside `groundDeck`), and live quarry excavation dips, handing off smoothly to a 6-ring nested orbital clipmap (`640 m` out to `327.68 km` at `scale = 512`) and `256x128` planetary globes.
- **Screen-pixel Adaptive LOD**: [`CapytorioAdaptiveLod.ts`](./src/capygame/capytorio/render/CapytorioAdaptiveLod.ts) keeps full 3D models, belts, items, rails, wires, and dogs visible until sub-pixel on screen, backed by a 6-tier progressive FPS governor (`30/45/60/90/120/144 Hz` or auto-detected `rAF` rate) and a decoupled zero-allocation camera-frustum cliff window (`computeCapytorioCliffFrustumBounds` up to `2800 m`) so all visible cliffs render edge-to-edge regardless of wide aspect ratios or foliage throttling.

### Data-Driven Lua Catalog & Save Envelope

- **10 lazy canonical Lua packs**: All items, fluids, entities, recipes, technologies, planets, quality tiers, and Sausage Dog definitions live in `public/data/capytorio/*.lua` + `catalog-manifest.json` (`schemaVersion: 2`), precached offline and served network-first in [`public/sw.js`](./public/sw.js).
- **Greenfield `CapytorioSaveEnvelope v1`**: Cleanly separates `meta`, `universe` pointers, shared `player` state, per-surface `surfaces[surfaceId]` snapshots, and `spacePlatforms` inside `capy_game_save_v3` with automatic two-phase IndexedDB overflow.

### Factorio-Mod-Portable Autonomous Tutorial Architecture

- All tutorial spatial planners, declarative blueprint stamps (2D `Int32Array` prefix-sum integral images), Production DAG ratio solvers, belt/pipe/heat/pole/hero A* routers, and zone-spacing planners are strictly pure (zero Three.js or DOM imports) and faithful to Factorio `2.1.26` footprints, fluidbox ports, and trigger-tech semantics so the autonomous Capybara builder can also be ported directly into a Factorio mod.

---

## 6. Subsystem & Module Breakdown

### Lazy-Loaded Chunk Map

- **`capy-tutorial-catalog`** ([`TutorialCatalog.ts`](./src/capygame/engine/TutorialCatalog.ts)): Lightweight tutorial metadata loaded on Help/tutorial launch across all 3 modes.
- **`capy-shared-core`** ([`QuadrupedGaitSolver.ts`](./src/capygame/engine/physics/QuadrupedGaitSolver.ts), [`CapytorioStateGuard.ts`](./src/capygame/capytorio/CapytorioStateGuard.ts)): Shared PBD quadruped spine kinematics and lightweight save/pointer guards shared by Forest Games and Capytorio.
- **`feature-capytorio-catalog`**: Pure Lua `data:extend` parser and async 10-pack hydration gate (zero Three.js or WASM).
- **`feature-capytorio-pedia`** & **`feature-capytorio-icons`**: Self-bootstrapping Capypedia 2.0 viewer, canonical SVG icon registry (`318` entries), and mobile `450 ms` long-press recognizer accessible from all 3 modes.
- **`feature-capytorio-hud`** & **`feature-capytorio-dag-graphs`**: Main Capytorio HUD shell, drawers, 275-node Visual DAG Tech Tree, and `[P]` Power & Production Statistics modal.
- **`feature-capytorio-controller`**, **`feature-capytorio-sim`**, **`feature-capytorio-networks`**, **`feature-capytorio-blueprints`**, **`feature-capytorio-save`**: Core interaction controller, multi-surface factory simulation, electric/fluid/tile networks, Factorio 2.0/2.1 blueprint codec, and Envelope v1 serializer.
- **`feature-capytorio-thermal-quality`** & **`feature-capytorio-circuits-bots`**: Thermal heat solver, 5-tier Quality/Beacons/Recyclers, Red/Green circuit combinators, Beeport bot dispatch, Upgrade/Deconstruction Planners, and 16-module Equipment Grid.
- **`feature-capytorio-rails`** & **`feature-capytorio-dogs`**: 16-direction ground/elevated railways, articulated trains, drivable vehicles, felled rolling trees, Meadow Sausage Dogs, and turret combat math.
- **`feature-capytorio-space`** & **`feature-capytorio-planet-{lava,zappy,swamp,penguin}`**: Orbital logistics, Space Platforms, and 4 decoupled Space Age planet kernels + 3D model packs behind type-only contracts.
- **`feature-capytorio-3d`**, **`feature-capytorio-mapgen`**, **`feature-capytorio-mapgen-data`**: Pooled 3D factory renderer, Alt-Mode icons, orbital clipmap, and WASM 5-planet Space Age noise generator.
- **`feature-capytorio-tutorial-{core,layout,starter,coal,science,systems}`**: Modular zero-Three.js Autopilot planners, pure DAG leaf layout engine (`BayGenerator`/`SpinePlanner`/`CorridorRouter`), and runners loaded only when launching a tutorial.
- **`feature-capytorio-simlab`**, **`feature-capytorio-simlab-ui`**, **`simlab-suite-*`** (24 dynamic suite chunks): In-browser automated 3D test playback lab (`#simlab`).

### Core Data, Lua Packs & Capypedia 2.0

- **10 lazy Lua packs**: Zero-inline `data:extend` definitions covering `22` fluids, `112` live placeables, `317` live recipes (plus synthesized barrel fill/empty and recycler recipes), `275/275` live technologies (`32` gameplay triggers + `25` infinite modifier families), `8` CapySol locations, `5` Quality tiers, and non-lethal Sausage Dog factions.
- **Capypedia 2.0 & Factorio veteran aliases**: Indexes every live entry with `resolveCapytorioExternalLinks()` deep links to the Official Factorio Wiki, Factoriopedia Online, and pinned `wube/factorio-data` `2.1.26` Lua source lines, while quarantined [`CapytorioExternalIdCodec.ts`](./src/capygame/capytorio/core/CapytorioExternalIdCodec.ts) provides transparent original-name search across all pickers and drawers.

### Multi-Surface Simulation, Logistics & Blueprints

- **Multi-surface spine**: Tracks per-surface physical properties (`gravityMps2`, `pressureHpa`, `magneticFieldPct`, solar power, ambient temperature) across all 5 planets and unlimited Space Platforms.
- **Deterministic factory stepping**: Handles ore/tree harvesting, active-only MJ/MW burner fuel, Uranium sulfuric-acid drills, `20%`-floor Pumpjacks, belts/splitters/undergrounds, smart-drag planners (`CapytorioSmartDragPlanner.ts`), deterministic hand-crafting queues with sub-recipe resolution, 100% demolish refunds, Undo/Redo, and lossless Factorio 2.0/2.1 blueprint strings (`112` entities, `1..6` circuit/copper wires, `snap-to-grid`, nested `blueprint_book` trees, and interactive `parameter-0..9` substitution).

### Networks: Electric, Fluid, Thermal, Quality, Circuits & Bots

- **Electric**: Gabriel-pruned copper wire topology (`<= 5` auto-wires), zero-alloc 3-tier solver (`Solar > Steam/UFO > Accumulator`), `420 s` solar curve, and smart pole spacing.
- **Fluid**: Union-Find contiguous segments (`320x320` max extent), rotated multi-port fluidboxes, fluid-mixing lock + one-click Flush, `1,200/s` Offshore Pumps & directional Pumps, load-throttled Boilers (`165 C` Steam) & Heat Exchangers (`500 C` Steam), and `/150` Steam Engine + `/485` Steam Turbine coupling.
- **Thermal & Quality**: Finite-difference heat propagation (`15 C`–`1000 C`) with Nuclear `+100%` neighbor bonuses, Factorio `2.1.26` 5-tier Quality scaling (`beacon_power_usage_multiplier`, `science_pack_drain_multiplier`, `1x`–`6x` science durability, quality wagons/locomotives/accumulators/pumps), and `25%` Recycler salvage.
- **Circuits, Bots & Equipment**: Red/Green Union-Find networks, wireless Radar bus, 1-tick `Int32` combinators, Belt `Pulse`/`Hold`/`Whole belt` readers, Crafting Machine 2.0 (`Set recipe`, `Read ingredients`/`contents`/`working`/`finished`), Reactor/Drill/Pipe circuit readouts, 50-tile Beeport logistic/construction dispatch (`<= 512` SoA flying bots), Upgrade/Deconstruction Planners (`depletedMinersOnly`), and unified `16`-module Equipment Grids.

### Terrain, Procedural Cliffs, 3D Relief & Surface Tiles

- **5-planet WASM terrain & cliffs**: Powered by adapted `frankh/factorio-mapgen` WASM noise expressions, generating biomes, planetary liquids (`water`, `lava`, `marsh`, `heavy_oil`, `ammonia`), resource patches, and exact Factorio rotated-OBB contour cliffs with 20-orientation outward normals (guaranteed sanctuary clearance `r >= 42` Capys World / `r >= 24` Space Age, zero cliffs on Penguin World, clearable with `Cliff explosives` + Worker Bees).
- **3D Terrain Relief & Quarry Excavation**: Continuous 3D heightfield combining gentle rolling hills, one-sided cliff plateau terraces gated to real Factorio cliff regions via a seamless distance envelope over `cliffiness` (so cliff-free plains, starting areas, and `cliffRichness = 0` maps stay flat with zero phantom ramps, while real cliffs keep full `+2.8m` / `+5.2m` terraces and cliff-barrier BFS ramps through natural gaps and blasted passes), solid ore mounds that sink proportionally as mined into persistent quarry dips, extended `+` mining-drill areas (`5x5` Electric / `13x13` Big) gathering ores under adjacent buildings, and uphill sloped belt speed & conveyor scoop bucket growth.
- **12 paintable surface tiles**: `Landfill`, `Stone brick`, `Concrete`, `Hazard concrete`, `Refined concrete`, `Refined hazard concrete`, `Ice platform`, `Foundation`, and Swamp World `Artificial`/`Overgrowth` soils with `130%/140%/150%` walk and Car/Tank speed bonuses and blueprint round-tripping.

### 16-Direction Railways, Trains & Vehicles

- **Railway graph & signaling**: Factorio 2.1 (FFF-377) Radius-13 `16`-direction ground and elevated tracks (`straight`, `diagonal`, `half_diagonal`, `curved_a`, `curved_b`), `4x16` ramps, `3x3` supports, BFS block partitioning, 2D crossing & ramp ground-foot merges, independent elevated overpasses, 4-state chain-signal reservation with `blue` partial-open dynamic re-pathing, right-hand binding, and `railSchemaVersion: 2`.
- **Trains & vehicles**: Dual green-arrow click-to-plan & smart curved drag planner, FFF-442 quality-scaled articulated multi-car trains (`Locomotive`, `Cargo wagon` `40..100` slots, `Fluid wagon` `50,000..125,000` capacity, `Artillery wagon`), Train Stops 2.0 (Priority, Train Limits, circuit modes), Named Train Groups, Interrupts, `Ctrl+Click` / `Go Here` temporary rail nav, plus drivable `Car`, `Tank`, and 8-leg IK `Capytron` with remote waypoints and dual firing.

### Space Age Planets & Orbital Space Platforms

- **Orbital Space Platforms**: Conductive `space_platform_foundation` decks, `8x8` Hubs, `3x3` Asteroid Collectors & zero-alloc SoA asteroid chunks, `2x3` Crushers, dual-propellant `4x5` Thrusters, continuous orbital solar scaling (`60%`–`600%`), `9x9` Rocket Silos (`50` parts, `1,000 kg` payload), `8x8` Cargo Landing Pads + chained `4x4` Cargo Bays & `4x5`/`5x4` Unloading Bays, and all 6 Factorio 2.1 `research_trigger` tech types.
- **Planet kernels**: Decoupled lazy kernels for **Lava World** (`1500 C` Lava, `Foundry`, `Big mining drill`, `Turbo` belts, `Artillery`, 64-segment Lava Mega-Sausage-Dogs), **Zappy World** (`180 s` lightning storms, `Lightning rod`/`collector`, `Electromagnetic plant`, `Tesla turret`, `Mech armor`, 12-output `Scrap recycling`), **Swamp World** (`Agricultural tower`, `Biochamber`, cross-surface Quality-scaled `CapytorioSpoilageSystem.ts` with freshness inheritance & non-lethal pup hatching, `Captive kennel`, 4-high `Stack inserter`, Capys World `Biolab`, `Rocket turret`), and **Penguin World / Booped Planet** (Ammonia Ocean paving, `< 30 C` freezing & `>= 30 C` heat thaw grids, `Cryogenic plant`, Fluoroketone cooling loops, `Fusion reactor`/`generator`, `Railgun turret`, Promethium harvesting, and Space Age Victory Banner).

### Fallen Trees, Meadow Sausage Dogs & Turret Defenses

- **Felled trees & non-lethal Sausage Dogs**: Chopped trees topple and roll physically, deflect off buildings, and shed collectible `Fresh oranges`. Wild `4x4` Kennels spawn at authentic Factorio `enemy-base` sites outside the starting sanctuary and wake from the `32x32`-chunk pollution diffusion & absorption grid (`CapytorioPollutionGrid.ts`).
- **Pathing, PBD spines & combat**: Cached zero-alloc 8-directional A* pathing (`CapytorioDogPathfinder.ts`), supple elastic PBD sharp-cornering (`~62 deg`/segment) offloaded to Web Worker when `>= 5` dogs are active, smooth C1 cubic Hermite tubular bodies with metachronal 2-joint millipede legs, `12 shots/s` Gun & continuous-beam Laser turrets, `0.65 s` hit-stun with multi-turret target spreading, cease-fire on retreat, on-foot Boop/Shoo, and 100% non-evicting `isProtectedRecovery` dry-land item pops.

### Autonomous Autopilot Tutorials & Capytorio Sim Lab

- **Shared planner core**: Flat typed-array A* belt, pipe, heat-pipe, hero, and multi-tier power-pole routers, 2D integral-image parametric blueprint stamp engine, parametric bay generator (`CapytorioTutorialBayGenerator.ts`), zero-bias dual-sided corridor spine planner (`CapytorioTutorialSpinePlanner.ts`), interval-allocated corridor belt router (`CapytorioTutorialCorridorRouter.ts`), cross-tutorial `>= 12`-tile Factory Zone & Spacing Planner (`6`-tile intra-wing sibling clustering + protected expansion runways), Production DAG ratio solver, and Bottleneck Auditor.
- **Modular autopilot suites**:
  - **Starter Factory** (`feature-capytorio-tutorial-starter`): Unified Stone outpost, off-patch counter-flow `3x3` Electric smelting columns (up to `22`--`24` furnaces), oriented on-patch Iron/Copper mining arrays (up to `24` drills = `13.2` items/s), and a dedicated `17x20` base-expansion Starter Mall.
  - **Coal Power Plant** (`feature-capytorio-tutorial-coal`): Detects, repairs, and expands Coal Power Stations in-place (`2 -> 4 -> 8 -> 16 -> 20` Boilers / up to `36 MW`) with blackout-proof self-powering 6-drill Burner Coal arrays and protected expansion runways.
  - **Science & Labs** (`feature-capytorio-tutorial-science`): Supports all 7 focused per-pack Science tutorials (`Red`, `Green`, `Military`, `Blue`, `Purple`, `Yellow`, `Space`) plus the `Full Science Spine`, auto-bootstrapping Starter/Coal Power headroom (`78%` threshold) and feeding an 8-pack-ready Lab array (`Red+Green`, `Purple+Yellow`, `Military`, `Blue+Space`) with full 7-pack telemetry and transitive `Queue Prereqs` research gates in `CapytorioTutorialDirectorBar.tsx`. Includes Stage 2 Military, Stage 3A `Pumpjack` (`mine-entity` oil unlock), Stage 3B Oil Refinery + Chemical (Blue) Science, Stage 4 Production (Purple) Science (`1:1` DI Iron Stick -> Rail, Electric Furnaces, Productivity Modules), Stage 5 Utility (Yellow) Science (non-mixing Lubricant & Sulfuric Acid complex, fluid-fed Processing Units & Electric Engines, LDS, Bee Frames), and Stage 6 Space (White) Science (`9x9` Rocket Silo, `8x8` Cargo Landing Pad + `4x5` Unloading Bay, orbital Space Platform launch via type-only `ScienceTutorialOrbitalHost` bridge, `300%` Solar array, 3 Asteroid Collectors feeding a shared closed chunk carousel across all 3 Crushers, Electric Furnace, zero-gravity White Science Assembler, and drop-pod delivery to surface Labs).
  - **Advanced Systems** (`feature-capytorio-tutorial-systems`): Three separate player-selectable tutorials sharing `CapytorioSystemsTutorialRunner.ts` (zero static imports of `feature-capytorio-rails`, `feature-capytorio-space`, or `feature-capytorio-planet-*`): **Beeport Logistics Network** (`4x4` powered `Beeport`, all 5 logistic chest variants inside `50x50` coverage, `Forager Bee` & `Worker Bee` dispatch, idempotent re-run adoption), **Trains & 16-Direction Rail** (seed-adaptive Radius-13 one-way closed loop via type-only `SystemsTutorialRailHost`, right-hand `Ore Load`/`Ore Unload` stops, multi-block `Rail Signal` partitioning, powered wagon loaders/unloaders/refueler, coupled `Locomotive` + `Cargo Wagon` automatic shuttle), and **Nuclear Power Plant** (shoreline `Offshore Pump`, strictly flush twin `5x5` `Nuclear Reactor`s earning `+100%` neighbor bonus, short corner/center-port `Heat Pipe` bus, `500 C` `Heat Exchanger`s flush-coupled to `Steam Turbine`s, `Centrifuge` + `Uranium Fuel Cell` assembler, and automated spent-cell extraction).
- **Capytorio Sim Lab**: Accessible via Capypedia or `#simlab[,<suiteId>[,<testSlug>]]`, executing real Capytorio `*.test.ts` suites in the live 3D engine with `0.25x`–`16x` playback, construction beacons, assertion rings, unsaved **Tinker in Sandbox**, and clean stash/restore of the player's real factory save.

---

## 7. Files, Code & Implementation Reference

### Lazy Canonical Data Packs (`public/data/capytorio/`)

- [`catalog-manifest.json`](./public/data/capytorio/catalog-manifest.json) — Pack manifest (`schemaVersion: 2`) fetched with cache-busting and precached by [`public/sw.js`](./public/sw.js).
- [`items.lua`](./public/data/capytorio/items.lua) — Canonical items, ammo, modules, equipment, bees, and stack sizes.
- [`fluids.lua`](./public/data/capytorio/fluids.lua) — All `22` Base + Space Age fluids and thermal properties.
- [`entities.lua`](./public/data/capytorio/entities.lua) — Pinned Factorio `2.1.26` footprints, crafting speeds, energy usage, and Penguin World heating kW.
- [`recipes-base.lua`](./public/data/capytorio/recipes-base.lua) & [`recipes-space-age.lua`](./public/data/capytorio/recipes-space-age.lua) — Base and Space Age crafting graphs (including 12-output `scrap-recycling`).
- [`technologies-base.lua`](./public/data/capytorio/technologies-base.lua) & [`technologies-space-age.lua`](./public/data/capytorio/technologies-space-age.lua) — All `275` Base + Space Age technologies, prerequisites, triggers, and modifier effects.
- [`planets.lua`](./public/data/capytorio/planets.lua), [`quality.lua`](./public/data/capytorio/quality.lua), [`sausage-dogs.lua`](./public/data/capytorio/sausage-dogs.lua) — `8` CapySol locations, `5` Quality tiers, and non-lethal Sausage Dog factions & Kennels.

### Entry Shims & Core Modules (`src/capygame/capytorio/` & `core/`)

- [`CapytorioStateGuard.ts`](./src/capygame/capytorio/CapytorioStateGuard.ts) — Coordinate helpers, shallow `Envelope v1` sanitization, pointer-mode resolvers, linear drag/tile paint helpers, and contextual Help routing.
- [`CapytorioModuleLoader.ts`](./src/capygame/capytorio/CapytorioModuleLoader.ts) — Memoized async `loadCapytorioRuntime()` loader for lazy chunks.
- [`CapytorioHostBridge.ts`](./src/capygame/capytorio/CapytorioHostBridge.ts) — Decoupled bridge interface between `PlayStyleManager` and Capytorio runtime modules.
- [`core/CapytorioLuaParser.ts`](./src/capygame/capytorio/core/CapytorioLuaParser.ts) — Zero-dependency Lua `data:extend` parser + dynamic barrel/recycler recipe synthesis.
- [`core/CapytorioData.ts`](./src/capygame/capytorio/core/CapytorioData.ts) — Unified lazy-hydrated catalog registry, stack sizes, rocket weights, `surface_conditions`, burner fuel math, and hotbar defaults.
- [`core/CapytorioPedia.ts`](./src/capygame/capytorio/core/CapytorioPedia.ts), [`core/CapytorioDataSourceIndex.ts`](./src/capygame/capytorio/core/CapytorioDataSourceIndex.ts), [`core/CapytorioExternalIdCodec.ts`](./src/capygame/capytorio/core/CapytorioExternalIdCodec.ts) — Capypedia 2.0 data catalog, external Wiki/Factoriopedia/`wube/factorio-data` deep links, and quarantined Factorio search aliases.
- [`core/CapytorioLogisticsMath.ts`](./src/capygame/capytorio/core/CapytorioLogisticsMath.ts), [`core/CapytorioSmartDragPlanner.ts`](./src/capygame/capytorio/core/CapytorioSmartDragPlanner.ts), & [`core/CapytorioSmartDragController.ts`](./src/capygame/capytorio/core/CapytorioSmartDragController.ts) — Pure directional vectors, belt/splitter/underground port math, obstacle-jumping smart belt/pipe drag planners, and host-delegated smart drag controllers.
- [`core/CapytorioCraftingQueue.ts`](./src/capygame/capytorio/core/CapytorioCraftingQueue.ts), [`core/CapytorioTriggerTechs.ts`](./src/capygame/capytorio/core/CapytorioTriggerTechs.ts), & [`core/CapytorioTechListModel.ts`](./src/capygame/capytorio/core/CapytorioTechListModel.ts) — Deterministic hand-crafting sub-recipe queue, 6 Factorio 2.1 `research_trigger` tech evaluators, and smart lab-science tech list classification/filtering/sorting.
- [`core/CapytorioBlueprintService.ts`](./src/capygame/capytorio/core/CapytorioBlueprintService.ts), [`core/CapytorioBlueprintCodec.ts`](./src/capygame/capytorio/core/CapytorioBlueprintCodec.ts), [`core/CapytorioMapExchangeCodec.ts`](./src/capygame/capytorio/core/CapytorioMapExchangeCodec.ts) — Blueprint CRUD, rotation/flipping, Factorio 2.0/2.1 zlib/base64 blueprint codec, and Map Exchange String codec.
- [`core/CapytorioSaveEnvelope.ts`](./src/capygame/capytorio/core/CapytorioSaveEnvelope.ts) & [`core/CapytorioSerializer.ts`](./src/capygame/capytorio/core/CapytorioSerializer.ts) — `CapytorioSaveEnvelope v1` schema, per-surface snapshot serialization, hydration, and legacy save guards.

### Simulation Spine (`src/capygame/capytorio/sim/`)

- [`sim/CapytorioFactoryEngine.ts`](./src/capygame/capytorio/sim/CapytorioFactoryEngine.ts) & [`sim/CapytorioBeltTransportLine.ts`](./src/capygame/capytorio/sim/CapytorioBeltTransportLine.ts) — Core deterministic factory simulation engine (machines, Factorio-style gap-encoded O(1) belt transport lines, cached per-machine power demands, inserters, power/fluid/heat/circuit/bot hooks, undo/redo, blueprints).
- [`sim/CapytorioPlayController.ts`](./src/capygame/capytorio/sim/CapytorioPlayController.ts) — Lazy interaction, smart-drag, Remote View, blueprint, tutorial, rail/vehicle, and frame-tick controller.
- [`sim/CapytorioUniverseManager.ts`](./src/capygame/capytorio/sim/CapytorioUniverseManager.ts), [`sim/CapytorioSurfaceState.ts`](./src/capygame/capytorio/sim/CapytorioSurfaceState.ts), [`sim/CapytorioUpsScheduler.ts`](./src/capygame/capytorio/sim/CapytorioUpsScheduler.ts), [`sim/CapytorioBackgroundSimBridge.ts`](./src/capygame/capytorio/sim/CapytorioBackgroundSimBridge.ts) — Multi-surface registry, physical planet/platform properties, fixed-60-UPS scheduler, and 5 Hz background-planet worker bridge.
- [`sim/CapytorioHeroPathfinder.ts`](./src/capygame/capytorio/sim/CapytorioHeroPathfinder.ts) — Hierarchical two-level macro (`97x97`) + fine (`129x129`) A* hero pathfinder with cliff-tangent sliding and stall replanning.
- [`sim/CapytorioPollutionGrid.ts`](./src/capygame/capytorio/sim/CapytorioPollutionGrid.ts) & [`sim/CapytorioSpoilageSystem.ts`](./src/capygame/capytorio/sim/CapytorioSpoilageSystem.ts) — `32x32`-tile chunk pollution diffusion/absorption grid and cross-surface Quality-scaled Spoilage & freshness engine.

### Networks & Statistics (`src/capygame/capytorio/networks/`)

- [`networks/CapytorioElectricNetwork.ts`](./src/capygame/capytorio/networks/CapytorioElectricNetwork.ts) — Connected pole graph, Gabriel copper wire pruning, and 3-tier `Solar > Steam/UFO > Accumulator` solver.
- [`networks/CapytorioFluidNetwork.ts`](./src/capygame/capytorio/networks/CapytorioFluidNetwork.ts) — Segment-based fluid solver, `Pipe to ground` pairing, fluid-mixing guard, and Boiler/Exchanger/Turbine thermal coupling.
- [`networks/CapytorioHeatNetwork.ts`](./src/capygame/capytorio/networks/CapytorioHeatNetwork.ts) & [`networks/CapytorioQualitySystem.ts`](./src/capygame/capytorio/networks/CapytorioQualitySystem.ts) — Conservative finite-difference thermal solver, 5-tier Quality math, Beacon diminishing returns, and Recycler salvage.
- [`networks/CapytorioCircuitNetwork.ts`](./src/capygame/capytorio/networks/CapytorioCircuitNetwork.ts) & [`networks/CapytorioCircuitReadHelpers.ts`](./src/capygame/capytorio/networks/CapytorioCircuitReadHelpers.ts) — Red/Green Union-Find networks, wireless Radar bus, 1-tick `Int32` combinators, and entity/belt/pipe readouts.
- [`networks/CapytorioBotNetwork.ts`](./src/capygame/capytorio/networks/CapytorioBotNetwork.ts) & [`networks/CapytorioEquipmentGrid.ts`](./src/capygame/capytorio/networks/CapytorioEquipmentGrid.ts) — 50-tile Beeport logistic/construction bot dispatch (`<= 512` SoA bots), Upgrade/Deconstruction Planners, and 16-module armor/vehicle Equipment Grids.
- [`networks/CapytorioSurfaceTileLayer.ts`](./src/capygame/capytorio/networks/CapytorioSurfaceTileLayer.ts) & [`networks/CapytorioStatsHistory.ts`](./src/capygame/capytorio/networks/CapytorioStatsHistory.ts) — 12 paintable Factorio surface tiles and zero-alloc `Float32Array` power/production statistics ring buffers.

### Terrain, Relief & WASM Mapgen (`src/capygame/capytorio/mapgen/`)

- [`mapgen/CapytorioTerrainGen.ts`](./src/capygame/capytorio/mapgen/CapytorioTerrainGen.ts) & [`mapgen/CapytorioTerrainRelief.ts`](./src/capygame/capytorio/mapgen/CapytorioTerrainRelief.ts) — Infinite chunk biome/ore/liquid/cliff generator and continuous 3D heightfield, cliff terraces, and ore-mound quarry excavation math.
- [`mapgen/CapytorioPlanetarySurfaceLayer.ts`](./src/capygame/capytorio/mapgen/CapytorioPlanetarySurfaceLayer.ts), [`mapgen/CapytorioMacroTerrainKernel.ts`](./src/capygame/capytorio/mapgen/CapytorioMacroTerrainKernel.ts), [`mapgen/CapytorioOrbitalLodMath.ts`](./src/capygame/capytorio/mapgen/CapytorioOrbitalLodMath.ts), [`mapgen/CapytorioTerrainWorkerBridge.ts`](./src/capygame/capytorio/mapgen/CapytorioTerrainWorkerBridge.ts) — 6-ring nested orbital clipmap, WASM SIMD macro kernel, orbital LOD math, and terrain worker bridge.
- [`mapgen/CapytorioMapSearch.ts`](./src/capygame/capytorio/mapgen/CapytorioMapSearch.ts) — FFF-426 Map Resource & Factory Search indexer and live pinned patch counters.
- [`mapgen/noiseWasm/`](./src/capygame/capytorio/mapgen/noiseWasm) — Adapted `frankh/factorio-mapgen` (`MIT`) WASM noise engine ([`spaceAgeNoiseData.js`](./src/capygame/capytorio/mapgen/noiseWasm/spaceAgeNoiseData.js), [`capysWorldNoiseData.js`](./src/capygame/capytorio/mapgen/noiseWasm/capysWorldNoiseData.js), [`noise.js`](./src/capygame/capytorio/mapgen/noiseWasm/noise.js), [`preview.js`](./src/capygame/capytorio/mapgen/noiseWasm/preview.js)).

### Railways, Space Age & Sausage Dogs (`rail/`, `space/`, `planets/`, `dogs/`)

- [`rail/CapytorioRailGeometry.ts`](./src/capygame/capytorio/rail/CapytorioRailGeometry.ts), [`rail/CapytorioRailNetwork.ts`](./src/capygame/capytorio/rail/CapytorioRailNetwork.ts), [`rail/CapytorioRailPlanner.ts`](./src/capygame/capytorio/rail/CapytorioRailPlanner.ts), [`rail/CapytorioVehicleSystem.ts`](./src/capygame/capytorio/rail/CapytorioVehicleSystem.ts), [`rail/CapytorioRailContracts.ts`](./src/capygame/capytorio/rail/CapytorioRailContracts.ts) — 16-direction ground/elevated rail graph, chain-signal block solver, smart rail planner, articulated trains, and drivable vehicles.
- [`rail/CapytorioRailRenderer.ts`](./src/capygame/capytorio/rail/CapytorioRailRenderer.ts) & [`rail/CapytorioRailVehicleModels.ts`](./src/capygame/capytorio/rail/CapytorioRailVehicleModels.ts) — Multi-slice curved rail/viaduct renderer, pulsing green build arrows, train cars, Car, Tank, and 8-leg IK Capytron meshes.
- [`space/CapytorioSpacePlatformEngine.ts`](./src/capygame/capytorio/space/CapytorioSpacePlatformEngine.ts), [`space/CapytorioOrbitalLogistics.ts`](./src/capygame/capytorio/space/CapytorioOrbitalLogistics.ts), [`space/CapytorioSpacePlatformRenderer.ts`](./src/capygame/capytorio/space/CapytorioSpacePlatformRenderer.ts), [`space/CapytorioSpaceContracts.ts`](./src/capygame/capytorio/space/CapytorioSpaceContracts.ts) — Space Platform kernel, Rocket Silos, Cargo Landing Pads, drop-pods, asteroid chunks, and orbital deck rendering.
- [`planets/CapytorioPlanetContracts.ts`](./src/capygame/capytorio/planets/CapytorioPlanetContracts.ts) + planet kernels & 3D model packs:
  - [`planets/lava/CapytorioLavaWorldKernel.ts`](./src/capygame/capytorio/planets/lava/CapytorioLavaWorldKernel.ts) & [`CapytorioLavaWorldModels.ts`](./src/capygame/capytorio/planets/lava/CapytorioLavaWorldModels.ts)
  - [`planets/zappy/CapytorioZappyWorldKernel.ts`](./src/capygame/capytorio/planets/zappy/CapytorioZappyWorldKernel.ts) & [`CapytorioZappyWorldModels.ts`](./src/capygame/capytorio/planets/zappy/CapytorioZappyWorldModels.ts)
  - [`planets/swamp/CapytorioSwampWorldKernel.ts`](./src/capygame/capytorio/planets/swamp/CapytorioSwampWorldKernel.ts) & [`CapytorioSwampWorldModels.ts`](./src/capygame/capytorio/planets/swamp/CapytorioSwampWorldModels.ts)
  - [`planets/penguin/CapytorioPenguinWorldKernel.ts`](./src/capygame/capytorio/planets/penguin/CapytorioPenguinWorldKernel.ts) & [`CapytorioPenguinWorldModels.ts`](./src/capygame/capytorio/planets/penguin/CapytorioPenguinWorldModels.ts)
- [`dogs/CapytorioFallenTreeSystem.ts`](./src/capygame/capytorio/dogs/CapytorioFallenTreeSystem.ts), [`dogs/CapytorioSausageDogSystem.ts`](./src/capygame/capytorio/dogs/CapytorioSausageDogSystem.ts), [`dogs/CapytorioDogPathfinder.ts`](./src/capygame/capytorio/dogs/CapytorioDogPathfinder.ts), [`dogs/CapytorioDogPhysicsKernel.ts`](./src/capygame/capytorio/dogs/CapytorioDogPhysicsKernel.ts), [`dogs/CapytorioDogPhysicsBridge.ts`](./src/capygame/capytorio/dogs/CapytorioDogPhysicsBridge.ts), [`dogs/CapytorioTurretCombatMath.ts`](./src/capygame/capytorio/dogs/CapytorioTurretCombatMath.ts), [`dogs/CapytorioDogContracts.ts`](./src/capygame/capytorio/dogs/CapytorioDogContracts.ts), [`dogs/CapytorioSausageDogRenderer.ts`](./src/capygame/capytorio/dogs/CapytorioSausageDogRenderer.ts) — Rolling logs, non-lethal Meadow Sausage Dogs, A* pathing, PBD spine kernel/worker bridge, turret combat math, and tubular C1 Hermite renderer.

### 3D Rendering, Tutorials, Sim Lab & UI (`render/`, `tutorial/`, `simlab/`, `ui/`, `icons/`)

- [`render/CapytorioMeshBuilder.ts`](./src/capygame/capytorio/render/CapytorioMeshBuilder.ts), [`render/CapytorioInstancedMachineBatcher.ts`](./src/capygame/capytorio/render/CapytorioInstancedMachineBatcher.ts), [`render/CapytorioGpuBeltItemRenderer.ts`](./src/capygame/capytorio/render/CapytorioGpuBeltItemRenderer.ts), [`render/CapytorioVariantModels.ts`](./src/capygame/capytorio/render/CapytorioVariantModels.ts), [`render/CapytorioItemModelBuilder.ts`](./src/capygame/capytorio/render/CapytorioItemModelBuilder.ts), [`render/CapytorioPowerWireRenderer.ts`](./src/capygame/capytorio/render/CapytorioPowerWireRenderer.ts), [`render/CapytorioFluidPipeRenderer.ts`](./src/capygame/capytorio/render/CapytorioFluidPipeRenderer.ts), [`render/CapytorioAltIconRenderer.ts`](./src/capygame/capytorio/render/CapytorioAltIconRenderer.ts), [`render/CapytorioAdaptiveLod.ts`](./src/capygame/capytorio/render/CapytorioAdaptiveLod.ts) — Pooled 3D factory renderer with `16x16` time-sliced prop chunk caching, merged vertex-color instanced machine pools, single-draw-call baked contact AO shadows, GPU-driven straight-belt item vertex shader, zoomed-out belt lane ribbons, dirty-cached fluid/heat pipes and copper wires, selective HDR emissives, `84` machine models, `65` sculpted item shapes, Alt-Mode medallions, and screen-pixel adaptive LOD.
- [`tutorial/CapytorioTutorialSpatialCore.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSpatialCore.ts), [`tutorial/CapytorioTutorialRouters.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialRouters.ts), [`tutorial/CapytorioTutorialPowerRouter.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialPowerRouter.ts), [`tutorial/CapytorioTutorialStampEngine.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialStampEngine.ts), [`tutorial/CapytorioTutorialZonePlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialZonePlanner.ts), [`tutorial/CapytorioRecipeDagSolver.ts`](./src/capygame/capytorio/tutorial/CapytorioRecipeDagSolver.ts), [`tutorial/CapytorioTutorialRunnerCore.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialRunnerCore.ts), [`tutorial/CapytorioTutorialBayGenerator.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialBayGenerator.ts), [`tutorial/CapytorioTutorialSpinePlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSpinePlanner.ts), [`tutorial/CapytorioTutorialCorridorRouter.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialCorridorRouter.ts) — Shared zero-Three.js tutorial routers, stamp engine, zone planner, DAG solver, parametric bay generator, dual-sided corridor spine planner, and runner core.
- [`tutorial/CapytorioStarterTutorialPlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioStarterTutorialPlanner.ts) & [`CapytorioStarterTutorialRunner.ts`](./src/capygame/capytorio/tutorial/CapytorioStarterTutorialRunner.ts), [`tutorial/CapytorioCoalPowerTutorialPlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorialPlanner.ts) & [`CapytorioCoalPowerTutorialRunner.ts`](./src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorialRunner.ts), [`tutorial/CapytorioTutorialSciencePlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSciencePlanner.ts), [`tutorial/CapytorioTutorialScienceSpineBridge.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialScienceSpineBridge.ts), [`CapytorioTutorialScienceStage3Planner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialScienceStage3Planner.ts), [`tutorial/CapytorioTutorialScienceStage45Planner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialScienceStage45Planner.ts), [`tutorial/CapytorioTutorialSpaceSciencePlanner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSpaceSciencePlanner.ts), [`CapytorioTutorialScienceRunner.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialScienceRunner.ts), and [`tutorial/systems/`](./src/capygame/capytorio/tutorial/systems) (`CapytorioLogisticsTutorialPlanner.ts`, `CapytorioRailTutorialPlanner.ts`, `CapytorioNuclearTutorialPlanner.ts`, `CapytorioSystemsTutorialRunner.ts`) — Starter Factory, Coal Power, Stages 1--6 Science & Orbital Space Platform, and Beeport Logistics / Trains & Rail / Nuclear Power autopilot planners and runners.
- [`simlab/`](./src/capygame/capytorio/simlab) — Browser `node:test`/`node:assert` shims, `SimLabObserver`, `SimLabPlaybackController`, `SimLabRunner`, and `SimLabPediaView` for live 3D test playback.
- [`ui/`](./src/capygame/capytorio/ui) & [`icons/`](./src/capygame/capytorio/icons) — [`CapytorioHud.tsx`](./src/capygame/capytorio/ui/CapytorioHud.tsx), [`CapytorioInventoryCraftDrawer.tsx`](./src/capygame/capytorio/ui/CapytorioInventoryCraftDrawer.tsx), [`CapytorioInventoryLogic.ts`](./src/capygame/capytorio/ui/CapytorioInventoryLogic.ts), [`CapytorioQuickbar.tsx`](./src/capygame/capytorio/ui/CapytorioQuickbar.tsx), [`CapytorioEntityInfoPanel.tsx`](./src/capygame/capytorio/ui/CapytorioEntityInfoPanel.tsx), [`CapytorioPediaView.tsx`](./src/capygame/capytorio/ui/CapytorioPediaView.tsx), [`CapytorioTechDrawer.tsx`](./src/capygame/capytorio/ui/CapytorioTechDrawer.tsx), [`CapytorioTechTreeDag.tsx`](./src/capygame/capytorio/ui/CapytorioTechTreeDag.tsx), [`CapytorioGraphsModal.tsx`](./src/capygame/capytorio/ui/CapytorioGraphsModal.tsx), [`CapytorioBlueprintLibraryDrawer.tsx`](./src/capygame/capytorio/ui/CapytorioBlueprintLibraryDrawer.tsx), [`CapytorioBlueprintParamModal.tsx`](./src/capygame/capytorio/ui/CapytorioBlueprintParamModal.tsx), [`CapytorioCircuitConfigSection.tsx`](./src/capygame/capytorio/ui/CapytorioCircuitConfigSection.tsx), [`CapytorioTrainInspectorModal.tsx`](./src/capygame/capytorio/ui/CapytorioTrainInspectorModal.tsx), [`CapytorioVehicleHudBar.tsx`](./src/capygame/capytorio/ui/CapytorioVehicleHudBar.tsx), [`CapytorioWorldGenDrawer.tsx`](./src/capygame/capytorio/ui/CapytorioWorldGenDrawer.tsx), [`CapytorioWorldGenSync.ts`](./src/capygame/capytorio/ui/CapytorioWorldGenSync.ts), [`CapytorioRemoteViewBar.tsx`](./src/capygame/capytorio/ui/CapytorioRemoteViewBar.tsx), [`CapytorioMapSearchPanel.tsx`](./src/capygame/capytorio/ui/CapytorioMapSearchPanel.tsx), [`CapytorioTutorialDirectorBar.tsx`](./src/capygame/capytorio/ui/CapytorioTutorialDirectorBar.tsx), [`CapytorioVictoryBanner.tsx`](./src/capygame/capytorio/ui/CapytorioVictoryBanner.tsx), [`CapytorioSlotIcon.tsx`](./src/capygame/capytorio/ui/CapytorioSlotIcon.tsx), [`CapytorioLongPress.ts`](./src/capygame/capytorio/ui/CapytorioLongPress.ts), [`CapytorioTooltip.tsx`](./src/capygame/capytorio/ui/CapytorioTooltip.tsx), and the `318`-entry canonical SVG icon registry.

### Dedicated Web Workers & Shared Engine Services

- [`workers/capytorioBackgroundSim.worker.ts`](./src/capygame/capytorio/workers/capytorioBackgroundSim.worker.ts), [`workers/capytorioDogPhysics.worker.ts`](./src/capygame/capytorio/workers/capytorioDogPhysics.worker.ts), [`workers/capytorioTerrain.worker.ts`](./src/capygame/capytorio/workers/capytorioTerrain.worker.ts) — Off-thread background planet stepping, Sausage Dog PBD spine physics, and WASM terrain/clipmap baking.
- [`src/capygame/services/FactoryIndexedDbStore.ts`](./src/capygame/services/FactoryIndexedDbStore.ts), [`src/capygame/services/factorySave.worker.ts`](./src/capygame/services/factorySave.worker.ts), [`src/capygame/services/ProgressionService.ts`](./src/capygame/services/ProgressionService.ts) — Multi-tab save guard (`capy_game_save_meta_v1`), `capy_game_save_v3`, async save worker, and `> 1.5 MB` IndexedDB overflow (`capy_game_factory_idb_v1`).
- [`src/capygame/engine/PlayStyleManager.ts`](./src/capygame/engine/PlayStyleManager.ts), [`src/capygame/engine/SpatialHashGrid2D.ts`](./src/capygame/engine/SpatialHashGrid2D.ts), [`src/capygame/engine/UfoFlightSequence.ts`](./src/capygame/engine/UfoFlightSequence.ts), [`src/capygame/engine/OrbitalFlightPhysics.ts`](./src/capygame/engine/OrbitalFlightPhysics.ts), [`src/capygame/engine/physics/QuadrupedGaitSolver.ts`](./src/capygame/engine/physics/QuadrupedGaitSolver.ts), [`src/capygame/components/CapyGameView.tsx`](./src/capygame/components/CapyGameView.tsx) — Shared 3D shell, orbital UFO physics, spatial hash broadphase, and quadruped gait kinematics.

### Dedicated Capytorio Unit Tests

Run `npm run test:unit` to execute all `66` CapyGame unit suites, `npm run test:unit:capytorio` for these `44` Capytorio-specific suites, or `npm run test:unit:tutorial:soak1000` for the parallel 1,000-seed autopilot tutorial soak:

- **Core, Catalog, Blueprints & Tech Tree**:
  - [`core/CapytorioCatalogSchema.test.ts`](./src/capygame/capytorio/core/CapytorioCatalogSchema.test.ts) — All 10 lazy `.lua` packs, 22 fluids, dynamic barrel/recycler synthesis, `sw.js` precaching, and Capypedia 2.0 integrity.
  - [`core/CapytorioLogisticsMath.test.ts`](./src/capygame/capytorio/core/CapytorioLogisticsMath.test.ts) — Directional vectors, flipped burner drill geometry, belt side-loading, smart belt direction, splitters, and undergrounds.
  - [`core/CapytorioBlueprint20Parity.test.ts`](./src/capygame/capytorio/core/CapytorioBlueprint20Parity.test.ts) — Lossless Factorio 2.0/2.1 blueprint strings across all `112` entities, 16-way/elevated rails, wires `1..6`, schedules, tiles, `snap-to-grid`, books, and parameters.
  - [`core/CapytorioTechTree275.test.ts`](./src/capygame/capytorio/core/CapytorioTechTree275.test.ts) — Full 275-node tech graph integrity, DAG layout, trigger techs, planet filters, and repeatable research modifiers.
- **Simulation Spine, QoL, Spoilage, Pollution & Space**:
  - [`sim/CapytorioFactoryEngine.test.ts`](./src/capygame/capytorio/sim/CapytorioFactoryEngine.test.ts) — Core factory simulation, belts, inserters, crafting, Move-to-Ghost, `Envelope v1`, and contextual Help.
  - [`sim/CapytorioBeltTransportLine.test.ts`](./src/capygame/capytorio/sim/CapytorioBeltTransportLine.test.ts) — Gap-encoded O(1) `TransportLine` parity across compressed/sparse belts, curves, uphill ramps, side-loading, splitters, tunnels, circuit-disable, closed loops, spoilage freshness, quality items, and save round-trips.
  - [`sim/CapytorioPhase0B.test.ts`](./src/capygame/capytorio/sim/CapytorioPhase0B.test.ts) — Multi-surface spine, active-only burner fuel, cold-start burner inserters, `/485` steam turbines, belt weaving, chest slots, and IndexedDB overflow.
  - [`sim/CapytorioUpsAndOptimization.test.ts`](./src/capygame/capytorio/sim/CapytorioUpsAndOptimization.test.ts) — Fixed-60-UPS scheduler, background worker bridge, sleep/wake parity, spatial broadphase, and emission-gated raids.
  - [`sim/CapytorioQolImprovements.test.ts`](./src/capygame/capytorio/sim/CapytorioQolImprovements.test.ts) — Rapid-fire turrets, target spreading, Deconstruct toggles, underground belt riding, hierarchical hero pathing, Stack Inserters, and Map Search.
  - [`sim/CapytorioPollutionGrid.test.ts`](./src/capygame/capytorio/sim/CapytorioPollutionGrid.test.ts) — `32x32`-chunk pollution emission, diffusion, grass/tree absorption, and Kennel wake thresholds.
  - [`sim/CapytorioSpoilageSystem.test.ts`](./src/capygame/capytorio/sim/CapytorioSpoilageSystem.test.ts) — Cross-surface Quality-scaled spoilage, per-slot freshness sidecars, crafting inheritance, bot freshness, and pup hatching.
  - [`sim/CapytorioSpaceAndRemoteView.test.ts`](./src/capygame/capytorio/sim/CapytorioSpaceAndRemoteView.test.ts) — Rocket Silos, Cargo Landing Pads, Space Platforms, asteroid collectors/crushers/thrusters, Remote View, and trigger techs.
- **Networks, Equipment & Tiles**:
  - [`networks/CapytorioElectricNetwork.test.ts`](./src/capygame/capytorio/networks/CapytorioElectricNetwork.test.ts) — Pole graphs, Gabriel wire pruning, 3-tier power solver, `420 s` solar curve, smart pole drag, and accumulator persistence.
  - [`networks/CapytorioFluidNetwork.test.ts`](./src/capygame/capytorio/networks/CapytorioFluidNetwork.test.ts) — Fluid equalization, `10`-tile `Pipe to ground` smart-drag & highlighting, pumps, boilers, refineries, mixing guards, and persistence.
  - [`networks/CapytorioHeatAndQuality.test.ts`](./src/capygame/capytorio/networks/CapytorioHeatAndQuality.test.ts) — Thermal heat network, nuclear reactor neighbor/fuel mechanics, 5-tier Quality & Recyclers, Free Build, and `THREE.Box3` footprint guards.
  - [`networks/CapytorioCircuitsAndBots.test.ts`](./src/capygame/capytorio/networks/CapytorioCircuitsAndBots.test.ts) — Red/Green wires, Radar bus, combinators, RGB lamps, speakers, Beeports & 5 logistic chests, SoA bots, and Upgrade/Deconstruct Planners.
  - [`networks/CapytorioEquipmentAndArsenal.test.ts`](./src/capygame/capytorio/networks/CapytorioEquipmentAndArsenal.test.ts) — 16-module armor/vehicle Equipment Grids, Personal/Capytron Beeports, shields, Land Mine boop-pads, ammo variants, and turret profiles.
  - [`networks/CapytorioTilesAndCliffs.test.ts`](./src/capygame/capytorio/networks/CapytorioTilesAndCliffs.test.ts) — 12 paintable surface tiles, walk/vehicle speed bonuses, procedural cliffs across 5 planets, and `Cliff explosives` clearing.
  - [`networks/CapytorioStatsHistory.test.ts`](./src/capygame/capytorio/networks/CapytorioStatsHistory.test.ts) — Zero-alloc `Float32Array` ring buffers across `5s / 1m / 10m / 1h` power and throughput windows.
- **Railways, Planets, Terrain, Dogs, Rendering, Tutorials & UI**:
  - [`rail/CapytorioRailwaysAndVehicles.test.ts`](./src/capygame/capytorio/rail/CapytorioRailwaysAndVehicles.test.ts) — Radius-13 16-direction ground/elevated rails, chain-signal reservation, smart rail planner, articulated trains, Train Groups/Interrupts, and Car/Tank/Capytron.
  - [`belt/CapytorioBeltPlanner.test.ts`](./src/capygame/capytorio/belt/CapytorioBeltPlanner.test.ts) — Intelligent Belt Planner (`Alt+B`, floating belt-tool pill, collapsed belt-card `Plan` shortcut), Producer -> Intermediary -> Consumer network tracing with glowing perimeter outlines, altitude-scaled chevrons, clickable `Broken` camera jump, simultaneous input+output machine-side `Trace Belts`, 3-mode Quickbar Inspect cycle (`Inspect -> Pipette -> Unselected / Move`) + Quickbar re-tap unselect + 1-tap `Move` chip for roaming/tap-to-walk without disturbing active inspection or belt highlights, touch press-and-drag + tap-to-adjust-End + `Chain`/`Reset` A* routing with tier-matched underground obstacle jumps, optional suggested optimal ghosts with `Optimal · 0 issues` feedback and 1-click network tier upgrades, Box/Lasso/Screen/Surface Area Cleanup & Auto-Repair with optional dead-end spur pruning, atomic Undo/item-rescue commits, and the dedicated Capypedia Belt Planner help guide (`capytorio_belt_planner`, linked via `?` on the Belt Planner bar).
  - [`planets/CapytorioPlanetsWave1.test.ts`](./src/capygame/capytorio/planets/CapytorioPlanetsWave1.test.ts) & [`planets/CapytorioPlanetsWave2.test.ts`](./src/capygame/capytorio/planets/CapytorioPlanetsWave2.test.ts) — Lava World, Zappy World, Swamp World, and Penguin World kernels, planet-locked sciences, 3D silhouette guards, and `Envelope v1` round-trips.
  - [`mapgen/CapytorioMapGen.test.ts`](./src/capygame/capytorio/mapgen/CapytorioMapGen.test.ts) & [`mapgen/CapytorioTerrainRelief.test.ts`](./src/capygame/capytorio/mapgen/CapytorioTerrainRelief.test.ts) — 5-planet WASM terrain, Map Exchange Strings, 20-orientation cliff terraces, viewport-wide cliff frustum bounds, chunk cliff indices, quarry ore excavation, extended drill areas, and uphill belt ramps.
  - [`dogs/CapytorioDogPathfinder.test.ts`](./src/capygame/capytorio/dogs/CapytorioDogPathfinder.test.ts), [`dogs/CapytorioFallenTreesAndDogs.test.ts`](./src/capygame/capytorio/dogs/CapytorioFallenTreesAndDogs.test.ts), [`dogs/CapytorioSausageDogs.test.ts`](./src/capygame/capytorio/dogs/CapytorioSausageDogs.test.ts) — Rolling logs, A* pathing, PBD spines, underground/splitter suction, turret combat, Kennels, Boop/Shoo, and Peaceful Mode.
  - [`render/CapytorioItemVisualAudit.test.ts`](./src/capygame/capytorio/render/CapytorioItemVisualAudit.test.ts) — Verifies all `318` items map to sculpted 3D silhouettes with zero generic crate fallbacks.
  - [`tutorial/CapytorioTutorialPlannerCore.test.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialPlannerCore.test.ts), [`tutorial/CapytorioTutorialSpineLayout.test.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSpineLayout.test.ts), [`tutorial/CapytorioTutorialSpaceScience.test.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialSpaceScience.test.ts), [`tutorial/systems/CapytorioSystemsTutorials.test.ts`](./src/capygame/capytorio/tutorial/systems/CapytorioSystemsTutorials.test.ts), [`tutorial/bio/CapytorioBioWorldTutorial.test.ts`](./src/capygame/capytorio/tutorial/bio/CapytorioBioWorldTutorial.test.ts), [`bio/CapytorioBioWorld.test.ts`](./src/capygame/capytorio/bio/CapytorioBioWorld.test.ts), [`tutorial/CapytorioStarterTutorial.test.ts`](./src/capygame/capytorio/tutorial/CapytorioStarterTutorial.test.ts), [`tutorial/CapytorioCoalPowerTutorial.test.ts`](./src/capygame/capytorio/tutorial/CapytorioCoalPowerTutorial.test.ts), [`tutorial/CapytorioTutorialScience.test.ts`](./src/capygame/capytorio/tutorial/CapytorioTutorialScience.test.ts) — Shared tutorial routers/stamps/DAG solver & multi-planet ore cache, dual-sided corridor spine layout, Stages 4--6 Production/Utility/Space Science & orbital drop-pods, Beeport Logistics / 16-dir Rail / Nuclear Power systems tutorials, 4-phase Living Bio-World autopilot tutorial & multi-planet Bio crew simulation/3D contracts, and multi-seed Starter Factory, Coal Power, and Science & Labs autopilot verification.
  - [`simlab/SimLabRunner.test.ts`](./src/capygame/capytorio/simlab/SimLabRunner.test.ts) & [`ui/CapytorioInventoryLogic.test.ts`](./src/capygame/capytorio/ui/CapytorioInventoryLogic.test.ts) — In-browser Sim Lab playback/stash-restore safety and unified Inventory/Crafting/Quickbar UI logic.

---

## 8. Credits & Attribution

- **Factorio & Wube Software**: Capytorio is an unofficial fan tribute inspired by Factorio (by Wube Software), aligned with Factorio 2.1.26 prototype structure from [wube/factorio-data](https://github.com/wube/factorio-data). CapyGame is not affiliated with or endorsed by Wube Software.
- **`factorio-mapgen` & Frank Hamand**: Multi-planet Space Age (`capys_world`, `lava_world`, `swamp_world`, `zappy_world`, `penguin_world`) WASM terrain and ore autoplace generation is powered by [frankh/factorio-mapgen](https://github.com/frankh/factorio-mapgen) (`MIT License`, Copyright (c) 2026 Frank Hamand). See [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) for complete notices.
