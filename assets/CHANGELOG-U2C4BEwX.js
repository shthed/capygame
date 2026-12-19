var e=`# Changelog

## [1.155.2] - 2026-12-19 ([#260](https://github.com/shthed/capygame/pull/260))

- **Straight, Side-Aware Main Bus Splitter Taps Across All Science Tutorials:** Main Bus Iron, Copper, Steel, and Electronic Circuit splitters now branch cleanly off the side facing their destination bay and align one tile upstream of the module input lane so belts feed straight in with zero wrong-side U-turns or pretzel bends, while staying fully compatible with automatic 4-lane Iron and Copper bus expansion (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~35m AI)*
- **Direct Same-Side Module Routing & Forward-Flowing Spine Placement:** Adjacent factory modules on the same side of the Main Spine now route strictly inside their own 4-tile setback (stepping back one tile before diving cleanly under tight neighboring input lanes with zero underground sideloading) instead of crossing both Main Buses and returning. Interval-based Spine slot allocation also lets upstream intermediate bays like Shared Gears and Electronic Circuits fill open upstream slots so ingredients flow forward with the Main Bus. *(Est. ~2d by hand / ~35m AI)*
- **Cleaner Electric Pole Placement & Unified Late-Game Routing Hygiene:** Science and Space Science autopilots now defer external electric pole bridges until after Main Bus taps and bay belts are locked and gently steer poles clear of corridor lanes and bus gaps. Also unified Fluid Chase guards, longitudinal Spine avoidance, live mid-drag belt reroute alignment, and legacy Military Coal trunk build order across all Science stages. *(Est. ~1.5d by hand / ~25m AI)*

## [1.155.1] - 2026-12-19 ([#259](https://github.com/shthed/capygame/pull/259))

- **Realistic Matte Woodland Mushrooms for Bio Power Poles, Substations & Beacons:** Replaced the glossy geometric dome caps and straight stems on Living Bio-World Small, Medium, and Big Power Poles, Substations, and Spore Beacons with organically sculpted forest mushrooms featuring raised central umbos, wavy scalloped brims, fibrous subtly curved stalks with bulbous mossy root bases, ruffled hanging veil skirts, and natural fan-shaped bracket polypore shelves along Big Power Pole trunks (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~30m AI)*
- **Velvety Textured Mushroom Caps & Soft Underside Gill Glow:** Added procedural radial-striated mottled mushroom cap, fibrous stalk, and pleated gill textures paired with non-shiny matte cap surfaces that eliminate plastic sky glare, moving the cozy bioluminescent glow beneath the scalloped brim onto pleated radial underside gills and tucked root mycelium nodes. *(Est. ~1d by hand / ~20m AI)*

## [1.155.0] - 2026-12-18 ([#258](https://github.com/shthed/capygame/pull/258))

- **Five New Capytorio Mastery Autopilot Tutorials:** Expanded Capypedia Tutorials with five brand-new hands-on autopilot showcases covering advanced factory engineering: **Circuits & Combinators Lab** (Tank-to-Pump cracking valve, Constant/Arithmetic/Decider 2.0/Selector combinators with RGB Lamp, Display Panel & Speaker, Accumulator Power Switch breaker, and Nuclear Reactor temperature fuel-saver), **Defense, Sausage Dogs & Vehicles** (auto-tiling Stone Walls, Gates, Land Mines, all 5 turret classes, plus a drivable Scout Car, Armored Tank, and all-terrain Capytron), **Quality Upcycling & Beacons** (Quality Module 2 Assembler -> priority Splitter -> Recycler upcycling loop and twin Factorio 2.0 diminishing-return Speed Beacons), **Advanced Railways** (Elevated Rail overpass with Ramps & Supports, 2-stop Crude Oil Fluid Wagon shuttle, Chain + Rail Signals, Train Group, and Fuel-Low Interrupt), and **Blueprints, Upgrade Planner & Terraforming** (Refined Concrete plaza, Cliff Explosives, Blueprint capture/paste twin, and live Upgrade Planner marking; see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4d by hand / ~1h AI)*
- **One-Click Factory-Wide Upgrade Planner in the Clipboard Bar:** Exposed the Upgrade Planner directly inside the Capytorio Clipboard bar with six one-click factory-wide presets—Yellow->Red, Red->Blue, and Blue->Turbo belts, Inserter tier-ups, Assembler & Furnace tier-ups, and Normal->Uncommon Quality swaps—so Worker Bees automatically upgrade your factory without manual replacement. *(Est. ~1.5d by hand / ~25m AI)*
- **Live Goal-Verified Guided Tours Across Every Game Mode & 3D Organs Explorer:** Upgraded the interactive tutorial banner with live **Goal Verified** progress pills across **Capytorio Basics** (\`[P]\` Production Graphs, \`[M]\` Remote View, \`[Ctrl+F]\` Map Search), **Forest Games** (Sanctuary & Home Pool, Spore Lagoon DNA Splicing, Number Stampede, Yuzu Mountain Ghost Racing), **Infinite Zoom** (Cosmic Optics, Micro-Glade Sticker Book, Object Finder & Scale Atlas), and a new **\`[O]\` 3D Capybara Internal Organs Explorer** guided tour (see the [Gameplay Guide](./GAME.md)). *(Est. ~2d by hand / ~35m AI)*
- **Planet & Science Tutorial Polish:** Showcased an output-priority Splitter in Chemical (Blue) Science, upgraded Lava World Pad B internal belts to 60 items/s Turbo Transport Belts, added a Swamp-unlocked Stack Inserter and Capys World Biolab tip on Swamp World, deployed an upgraded 25-tile Lightning Collector alongside perimeter Lightning Rods on Zappy World, and added \`[Space]\` Belly-Rub and Royal Jelly buff tips to Living Bio-World. *(Est. ~1d by hand / ~20m AI)*

## [1.154.0] - 2026-12-18 ([#257](https://github.com/shthed/capygame/pull/257))

- **Logical Space Age Campaign Flow & Planetary Export Rocket Silos:** Reordered the Space Age tutorial campaign so you build your Interplanetary Space Platform Transport Ship right after Space Science (\`#13\`) before expanding to Lava World (\`#14\`), Zappy World (\`#15\`), Swamp World (\`#16\`), Penguin World (\`#17\`), and the Booped Planet Endgame (\`#18\`). Every outer-planet autopilot now stages a ready-to-launch export Rocket Silo—efficiency-tuned on Lava, Zappy, and Swamp Worlds, lightning-shielded with batched foundation paving on Zappy World, marsh-paved on Swamp World, and thermally thawed along the North Heat Rail on Penguin World—so planetary science packs can load straight for orbital shipment back to Capys World Labs (see the [Capytorio Reference](./CAPYTORIO.md)). Also hardened Zappy World multi-seed pipeline and belt routing fallbacks on tight scrap islands. *(Est. ~3d by hand / ~55m AI)*
- **Main-Grid Integrated Beeport Logistics, Worker Bee Construction & Rail Chain Signals:** Standalone Beeport Logistics districts and 16-Direction Rail stations now relay power directly into your Main Electric Grid so bees and train loaders keep working day and night. The Beeport Logistics tutorial now places a live construction ghost so Worker Bees visibly fly out and build it, while Trains & Rail adds a Rail Chain Signal on station approaches (splitting the track into three live signal blocks) and biases loop placement closer to nearby ore patches. *(Est. ~2d by hand / ~40m AI)*
- **One-Click Next-Step Campaign Chaining & Clearer Live Status Badges:** Completing any numbered Capytorio autopilot tutorial (\`#1\`–\`#17\`) now reveals a one-click **Next: #N+1** button right beside Keep Playing in the Tutorial Director Bar so you can progress smoothly through the entire 18-step campaign without reopening Capypedia. Also clarified live telemetry badges on completed Beeport and Rail tutorials (\`Delivering Live\` / \`Running Live\`) and aligned Utility Science tech-tree hint copy. *(Est. ~1.5d by hand / ~30m AI)*

## [1.153.0] - 2026-12-18 ([#256](https://github.com/shthed/capygame/pull/256))

- **Procedural Surface Grain & Grounded Megastructure Shadows:** Added shared procedural wood-bark, moss-stone, and brushed-metal micro-bump textures across Living Bio-World buildings and Classic and Bio railway infrastructure so timber, stone, and forged metal catch sunlight with tactile depth instead of flat shading. Extended soft ground contact-shadow decals to every large composite megastructure—including Oil Refineries, Nuclear Reactors, Foundries, Rocket Silos, and Space Platform Hubs—so massive factories sit firmly on terrain at every zoom level (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~35m AI)*
- **Volumetric 3D Catenary Power & Circuit Cables:** Replaced hairline 1-pixel overhead power lines and red/green circuit wires with true 3D sagging copper power cables, glowing cyan pole-placement preview cables, and terrain-following 3D red and green circuit cables that remain crisp and legible across high-DPI displays and mobile screens. *(Est. ~1.5d by hand / ~30m AI)*
- **Live Storage Tank Sight Gauges, Dynamic Station & Display Signboards, Rich Ore Spires & Animated Shoreline Foam:** Mounted live vertical sight-glass fill gauges on every Classic and Bio Storage Tank that rise and tint dynamically from 0% to 100% as fluid levels change. Added crisp dynamic canvas station nameplates to Classic and Bio Train Stops and live circuit text/icon readouts flush onto Display Panel screens. Enriched solid ore patches with taller multi-silhouette faceted mineral spires concentrated at rich patch cores, and added GPU-animated surf foam along water coastlines and glowing molten crust ripples along Lava World shores. *(Est. ~2d by hand / ~45m AI)*

## [1.152.0] - 2026-12-18 ([#255](https://github.com/shthed/capygame/pull/255))

- **Seamless Oil, Steel & Ground-Power Continuity Across Nauvis Tutorials:** Utility (Yellow) and Space (White) Science tutorials now automatically deploy a clean, zero-mixing Advanced Oil Processing and Solid Fuel wing whenever your factory only has Basic Oil Processing from Chemical (Blue) Science—guaranteeing live Heavy Oil for Lubricant and live Light Oil plus Solid Fuel for Rocket Fuel without fluid contamination. Military Science now smelts Steel in twice-as-fast Steel Furnaces, and late-game Science power audits subtract the docked UFO's temporary 40 MW bonus so your ground power grid expands before you fly off-planet (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2.5d by hand / ~50m AI)*
- **Deadlock-Free Nuclear, Orbital & Outer-Planet Autopilot Factories:** Nuclear Power now belts fresh Uranium Fuel Cells directly from its enrichment centrifuge and fuel-cell assembler into both reactors (and avoids tapping distant shoreline pumps), Orbital Space Platforms and the Interplanetary Transport Ship wire green- and red-wire sushi-belt chunk caps so asteroid carousels never jam, Lava World Foundries add automatic Stone overflow recyclers so molten metal lines never stall when stone chests fill, and Penguin World belts fresh Solid Fuel directly into its South Heating Tower while keeping every belt and pipe thermally thawed. Also fixed the Swamp World incinerator hint threshold copy and corrected Starter Factory phase count labels. *(Est. ~3d by hand / ~55m AI)*
- **Safer Living Bio-World, Beeport Logistics & Booped Planet Endgame:** Cancelling the Living Bio-World autopilot early now cleanly restores your previous Classic/Bio and dog-helper settings, re-running Living Bio-World adopts existing workshops, beehives, and drills without duplicating them, and the Beeport Logistics autopilot now ignores isolated Bio-World citrus grove beehives when snapping onto your factory's Main Spine setback. Fixed three Booped Planet Endgame edge cases so standalone Promethium Labs always receive power, Cargo Landing Pads always place on clear dry land, and the Flagship's automated round-trip schedule stays active after completion. *(Est. ~2d by hand / ~40m AI)*

## [1.151.0] - 2026-12-18 ([#254](https://github.com/shthed/capygame/pull/254))

- **Distinct Living Bio-World Workshops, Auto-Tiling Briar Walls & Tall Birch Rail Gates:** Upgraded Bio Assembling Machines so every tier reads immediately at a glance—Tier 1 keeps its rustic oak carpentry workbench, Tier 2 adds a cobalt steel overhead gantry with brass work-lamps and a side copper liquid supply vat, and Tier 3 rises into an emerald-and-gold gabled artisan pergola pavilion with hanging guild lanterns. Reshaped Living Briar Walls into symmetric 4-way corner bastions that join seamlessly with auto-tiling mossy hedges in all directions, and raised Birch Vine Gates into tall rail-clearance archways so full-size Bio Caterpillar Locomotives glide underneath without clipping (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~35m AI)*
- **Depth-Punched Burrows, Animated Bio Machinery, Sculpted Turrets & Timber Trestle Ramps:** Added sloped subterranean entry ramps and timber thresholds to Bio Underground Belt mole burrows, added breeze-swaying tier guild pennants atop Bio Splitters, added a live timber crane derrick and rotating 4-claw excavator drum over Bio Big Mining Drill ore craters, added a spinning golden equatorial stabilizer ring to the Bio Space Platform Hub, replaced boxy turret cradles with sculpted hollowed-oak housings, domed carved-ironwood gunhouses, and curved crystal-beetle pincer mandibles on Bio Rocket, Artillery, and Railgun Turrets, and upgraded Bio Rail Ramps with embedded oak sleepers, guide rails, and stepped vertical timber trestle piers. *(Est. ~2d by hand / ~45m AI)*
- **True Penguin World Crews & Planet-Unique Bio Crew Headwear:** Upgraded Penguin World Bio belt, workshop, and miner crews with crisp bright-orange triangular penguin beaks, snowy tuxedo bibs, rounded tuxedo heads, and flapping side flippers instead of painted dachshunds—and equipped Lava World, Swamp World, and Zappy World Bio crews with distinctive volcanic brass heat-shield helms, mossy marsh lily-pad crowns, and copper lightning-rod antenna caps. *(Est. ~1.5d by hand / ~35m AI)*

## [1.150.0] - 2026-12-18 ([#253](https://github.com/shthed/capygame/pull/253))

- **Auto-Tiling Fortifications & Full Rail-Clearance Gates:** Stone Walls now automatically bridge adjacent walls and gates in all four cardinal directions—closing north-south perimeter gaps into seamless fortress battlements and corners—while Armored Gates now feature a tall overhead gantry arch that clears full-size locomotives and railcars cleanly (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~35m AI)*
- **Native-Scale Nuclear Reactors & Animated Thermal/Fluid Industry:** Rebuilt the Classic Nuclear Reactor at full un-squashed 5x5 proportions with radiation buttresses, radiator louvers, an overhead fuel-rod loading gantry, and twelve flush ground-level heat ports. Oil Refineries now burn with a flickering live flare stack while refining, Chemical Plants add rear pressure gauge dials and recipe-tinted glowing liquid vats, Heating Towers add glowing stoker firebox grates and rising chimney smoke puffs, Heat Exchangers gain brass relief valves, Offshore Pumps gain underwater intake strainer baskets, and Pumps and Underground Pipes display crisp flow-direction chevrons. *(Est. ~2d by hand / ~45m AI)*
- **Upgraded Electric Pylons, Vault Chests, Railways & Space Age Detail:** Replaced the solid block inside Big Electric Poles with open diagonal lattice X-bracing (and added X-bracing to Medium Poles), gave Steel Chests a taller armored vault strongbox silhouette distinct from Iron Chests, distinguished Active Provider Chests with glowing purple beacon orbs, upgraded Train Stops with cantilevered station canopies and boarding platforms, added glowing forward headlight beams and spinning roof cooling fans to running Locomotives, added independently rotating turrets to Cars and Artillery Wagons, gave Beeports striped translucent-winged mini-bees, upgraded Big Mining Drills with true 3D helical spiral augers, added a resting Sausage Dog inside Classic Captive Kennel containment domes, and added heatsink fins and a glowing capacitor charge bar to Railgun Turrets. *(Est. ~2.5d by hand / ~50m AI)*

## [1.149.1] - 2026-12-18 ([#252](https://github.com/shthed/capygame/pull/252))

- **Fixed Classic Mechanical & Space Age 3D Model Glitches:** Reoriented the Classic Orbital Thruster nozzle bell so its wide exhaust lip flares cleanly aft inside its copper cooling rings, aligned the Classic Radar concave dish with its rim and feed horn, separated spinning brass gears from yellow flow arrows on Splitters so they no longer clip, fixed the Classic Artillery Wagon to ride on steel railway bogies instead of wooden Bio sled runners, and fixed the Penguin World Fusion Reactor plasma ring so it pulses evenly in a circle instead of stretching into an oval (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1d by hand / ~25m AI)*
- **Anchored Power Wires, Structural Coils & Living Bio-World Details:** Lowered overhead power wire anchor points to connect directly onto Small, Medium, and Big Electric Pole insulators and Substation busbars (with full terrain-height alignment on live ghost placement previews), added structural insulator struts to Zappy World Lightning Collectors and Tesla Turrets, linked the Lava World Foundry overhead ladle to its crane carriage with steel hoist hangers, closed the hollow roof gables on the Living Bio-World Captive Sausage Dog Kennel with a peeking dog inside the doorway, centered the Bio Caterpillar Locomotive's brass collar bell beneath its collar, added visible orbiting stamen crystals to the Bio Fusion Reactor, and stopped Electromagnetic Plants and Beacons from spinning while unpowered. *(Est. ~1d by hand / ~25m AI)*

## [1.149.0] - 2026-12-18 ([#251](https://github.com/shthed/capygame/pull/251))

- **Fixed Living Bio-World Inserter Reach & Grabbing Animation:** Fixed an inverted forearm and facing orientation bug that caused Bio Frog, Chameleon, and Bullfrog inserters to spin in place instead of reaching belts and machines. Every Bio inserter now faces forward toward the item it is grabbing, extends smoothly all the way to pickup and drop tiles (including full 2-tile Long-Handed Chameleon reach), visibly clamps curved organic grabber pincers around held items, and differentiates Burner Toads (with a glowing rear charcoal ember pot) and Fast Dart Frogs (with a gold racing stripe) (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1d by hand / ~25m AI)*
- **Consistent Flush Pipe Connections Across Oil Refineries & All Fluid Buildings:** Rebuilt Oil Refinery, Chemical Plant, Boiler, Storage Tank, and Offshore Pump fluid manifolds in both Classic Mechanical and Living Bio-World themes so every pipe connects flush at the exact tile edge and centerline height with zero floating stubs or air gaps. Added standardized physical pipe port sockets (bolted copper-iron collars in Classic, mossy living-vine nozzles in Bio) across all eighteen fluid buildings—automatically tracking rotations, flips, diagonal Flamethrower Turrets, and active fluid recipes on Assembling Machines and Space Age plants, with full terrain-height alignment. *(Est. ~1.5d by hand / ~35m AI)*

## [1.148.0] - 2026-12-18 ([#250](https://github.com/shthed/capygame/pull/250))

- **Zero Unintentional Underground Belt Sideloading:** Both autopilot tutorials and manual smart belt dragging now strictly enter underground belt entrances straight on and refuse to drop underground belt hoods next to perpendicular feeding belts—eliminating the half-blocked belt lanes that previously throttled throughput in tight factory corners and on cramped Zappy World islands (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~45m AI)*
- **Direct Same-Side Routing Between Neighboring Modules:** Adjacent factory modules on the same side of the 30-tile Main Spine (such as Gears feeding Green Science or Sulfur and Plastic feeding Chemical Science) now take the shortest direct path inside their own 4-tile Beeport setback instead of detouring across the central Iron and Copper Main Bus and back again, keeping main-bus lanes open and uncluttered. *(Est. ~1.5d by hand / ~35m AI)*
- **Protected Main Spine Forward Path & Roomier Module Spacing:** Every Capytorio autopilot planner (Science, Oil, Rail, Nuclear, Bio-World, Logistics, and Rocket Silo) now hard-protects the entire 30-tile Main Spine and its forward growth corridor plus behind-module expansion runways so no building is ever placed in the spine's path. Science bays also step cleanly past wide lakes, cliffs, or ore patches along the spine and leave a wider 8-tile breathing gap between consecutive bays. *(Est. ~2d by hand / ~40m AI)*
- **Dedicated Spacious Petrochemical District:** Chemical (Blue) Science now establishes its Oil Refinery, Sulfur, and Plastic complex in a dedicated Petrochemical District positioned well clear of both the Main Spine and the side-module expansion wings, biased toward nearby water and open ground with automatic booster-pumped Crude Oil pipelines so both your main factory and oil refining wing have plenty of room to grow. *(Est. ~1.5d by hand / ~35m AI)*

## [1.147.0] - 2026-12-18 ([#249](https://github.com/shthed/capygame/pull/249))

- **Upgraded Classic Mechanical Space Age & Orbital Structures:** Overhauled all twenty Space Age planetary and orbital buildings in Classic Mechanical mode with richer 3D silhouettes and live animated parts. Highlights include glowing molten Foundry vats with moving overhead ladle trolleys, open-bore rotary Big Mining Drills, crimson-armored Artillery Turrets and Wagons with recoil cylinders and corner outriggers, counter-rotating Electromagnetic Plant copper coils and plasma cores, twin-drum Recyclers and Crushers, geodesic-ribbed Biolabs, translucent Captive Sausage Dog containment domes, curved-pipe Cryogenic Plants with spinning condenser fans, sight-glass Fusion Generators, glass-domed Space Platform Hubs, sweeping Asteroid Collectors, and dual-tank Orbital Thrusters with pulsing plasma plumes (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3.5d by hand / ~1h AI)*
- **Living Bio-World Frontier Polish & Secondary Motion:** Added glowing lava veins and cantilevered copper ladles to Bio Foundries, serrated crusher rollers to violet Bio Recyclers, dark igloo doorways to Cryogenic Plants, raised leaf veins to Lily-Pad Landing Pads, glossy pupils to Chameleon Asteroid Collectors, golden bone weathervanes to Captive Kennels, dandelion pappus filaments to Bio Rocket Silos, helical copper coils to Bio Tesla Turrets, and hinged root-lever Bio Power Switches. Boilers and Heat Exchangers in both themes now emit rising animated steam puffs, Bio Accumulator jars shimmer with bobbing fireflies, and orbital Thrusters pulse with live exhaust plumes. *(Est. ~2.5d by hand / ~45m AI)*
- **Updated Living Bio-World Visual Guide & Refreshed Screenshot Gallery:** Reconciled the [Living Bio-World Visual Design Guide](./docs/BIO_WORLD_VISUAL_DESIGN.md) with every shipped building, vehicle, and planet crew design, added an automated Capytorio diorama screenshot capture workflow for both Living Bio-World and Classic Mechanical themes (documented in the [Testing Guide](./TESTING.md)), and regenerated the showcase gallery across all five planets, orbital platforms, Forest districts, and Classic Mechanical factories. *(Est. ~1.5d by hand / ~35m AI)*

## [1.146.0] - 2026-12-18 ([#248](https://github.com/shthed/capygame/pull/248))

- **Richer Industrial Materials, Flanged Pipelines & Ballasted Railways:** Added crisp procedural surface detail for silicon solar cells, warm plank wood grain, and weathered concrete masonry across Capytorio factories. Classic Mechanical pipes and heat pipes now feature bolted coupling flanges, radiator cooling fins, and softer satin steel highlights, while ground rails rest on crushed-gravel ballast and elevated viaducts include underside girders and side parapet curbs (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~40m AI)*
- **Distinct Classic Mechanical Core Buildings & Circuit Devices:** Classic Accumulators now glow live with their real-time stored energy level, and Assembling Machines 1, 2, and 3 stand apart cleanly with warm beige, cobalt-blue fluid-port, and gold twin-piston speed-fin silhouettes. Upgraded Burner and Bulk Inserters, matte timber Wooden Chests, all five Logistic Chests with glowing antenna beacons, brighter Steam Turbines, Boilers, Furnaces, Storage Tanks, and Oil Refineries, plus four unmistakable Combinators, a glass-dome Small Lamp, an animated hinged Power Switch, a hollow megaphone Speaker, and an angled Display Panel. *(Est. ~3d by hand / ~55m AI)*
- **Upgraded Living Bio-World Belts, Dog Miners & Core Habitats:** Bio-World Sausage-Dog belts now keep each planet crew's natural fur coat while showing belt speed tiers through vivid colored saddle-blanket harnesses, underground mycelium veins render as crisp wide glowing ribbons on HiDPI screens, and tethered Dog Miners feature sculpted heads, floppy ears, paws, paw badges, and golden belly-rub sparkles. Rebuilt sparse core Bio habitats including artisan cottage Dog Shift Kennels, animated spore-ring Beacons, spotted Mushroom Power Poles, chimney-free electric induction Crucibles, crouched Frogs and Bullfrogs, coiled-shell Pheromone-Blossom Snails, 12-petal Sunflowers, and gabled lantern Splitters. *(Est. ~3d by hand / ~55m AI)*

## [1.145.0] - 2026-12-17 ([#246](https://github.com/shthed/capygame/pull/246))

- **Dedicated Classic Mechanical 3D Models & Tier-4 Green Turbo Belts:** Added purpose-built 3D mechanical models for the Pumpjack (nodding horsehead walking beam), Centrifuge (twin glowing emerald enrichment drums), and Steam Engine (dual-cylinder reciprocating engine with spoked flywheel and copper dynamo—no coal firebox). Upgraded Tier-4 Turbo Transport Belts, Underground Belts, and Splitters with vivid emerald-green animated decks and hoods, rebuilt the Stack Inserter with a full articulated pearl-white robotic arm, and sized the Fluid Wagon placement ghost to match its full 2x6 length (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2.5d by hand / ~45m AI)*
- **Upgraded Railway Viaducts & Distinct Chain Signals:** Upgraded Classic Mechanical elevated rail ramps and concrete viaduct supports from flat boxes to multi-part sloped bridges and flared piers, and gave Rail Chain Signals distinct twin-arm gantries (Classic) and twin-cap toadstool clusters (Living Bio-World) so players can tell Chain Signals apart from regular Rail Signals at a glance. Also cleaned up Living Bio-World train carriage gold trim, sleeper wood ties, train stop signboards, artillery carriages, and Capytron cockpit eyes. *(Est. ~1.5d by hand / ~30m AI)*
- **Living Bio-World Geometry, Orientation & Clean-Footprint Quality Scaling:** Fixed Bio Chemical Plant vine transfer tubes, Rocket & Artillery Turret barrel elevations, Owl Lookout listening dish curvature, Research Lab botanical conservatory dome rings, Mole-Burrow underground tunnels, and workbench lantern proportions. Higher-quality Bio Beeports, Beacons, and Power Mushrooms now grow taller with royal honeycomb crowns and floating spore rings while staying cleanly inside their tile footprints instead of overflowing onto nearby belts, and each workbench, frog inserter, and storage snail tier keeps its signature color palette. *(Est. ~2d by hand / ~40m AI)*

## [1.144.0] - 2026-12-17 ([#247](https://github.com/shthed/capygame/pull/247))

- **Live 3D Architectural Zone Guides During Tutorials:** While any Starter, Coal Power, or Science autopilot tutorial is active on a factory spine, subtle translucent floor bands now highlight your Main Bus lanes, 4-tile Beeport setbacks, Fluid corridor, and behind-module expansion runways—and fade away automatically once the tutorial finishes so your factory floor stays uncluttered (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~35m AI)*
- **Seamless Pause, Edit & Resume Replanning:** You can now pause the Starter Factory, Coal Power, or Science autopilot at any moment, place or remove machines yourself, and press Resume—the autopilot automatically detects your edits and replans the remaining steps around your changes while preserving normal undo-and-replay behavior when no manual edits were made. *(Est. ~1.5d by hand / ~35m AI)*
- **Faster Living Bio-World Tutorial & Expansion-Safe Rail, Nuclear, and Bio Layouts:** Removed live gear, pollination, and belt-ore arrival waits from the Living Bio-World autopilot so it builds straight through at your chosen speed while bees and bandana Sausage Dogs keep working live afterward. Bio-World workshops, beehives, miners, 16-direction Rail loops, and twin-reactor Nuclear plants now also steer clear of existing behind-module expansion runways. *(Est. ~1.5d by hand / ~35m AI)*
- **Cleaner Shared Mining & Science Tutorial Architecture:** Unified full-belt mining array planning and main-bus extension helpers across Starter, Coal Power, and Science tutorials, decoupled Science tutorials from the Starter planner chunk, and split Science blueprint stamps and factory audits into dedicated modules for leaner builds and easier maintenance. *(Est. ~1.5d by hand / ~40m AI)*

## [1.143.0] - 2026-12-17 ([#245](https://github.com/shthed/capygame/pull/245))

- **Automatic Multi-Lane Iron & Copper Main Bus Expansion:** Late-game Science autopilots now track total Iron and Copper plate demand across your factory and automatically open parallel bus lanes—complete with a head balancer splitter—whenever demand outgrows a single belt's throughput, putting the 4+4 reserved Iron and Copper bus lanes to active use (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~45m AI)*
- **Spine-Integrated Beeport Setbacks:** When you run the Beeport Logistics autopilot on a factory with a modern 30-tile Main Spine, the entire Beeport, Substation, Solar Panels, Accumulator, and Logistic Chest cluster now snaps cleanly right inside the dedicated 4-tile setback alongside your Main Bus instead of building out in a separate field—while standalone fallbacks continue to keep behind-module expansion runways clear. *(Est. ~1.5d by hand / ~35m AI)*
- **Complete Rocket Silo Automation & Booster-Pumped Late-Game Pipelines:** Space (White) Science now wires a dedicated Rocket Fuel bay from live Light Oil and Solid Fuel and belts Rocket Fuel, Low Density Structures, and Processing Units straight into powered fast inserters along the Rocket Silo's west flank. Shared automatic booster pumps now protect long-distance Water, Heavy Oil, and Light Oil pipelines across Utility and Space Science so fluid pressure never stalls on sprawling maps. *(Est. ~2d by hand / ~45m AI)*
- **Recipe-Driven Late-Game Sizing & Automatic Nuclear Power Escalation:** Production (Purple) and Utility (Yellow) Science now size their intermediate machine bays directly from live recipe ratios instead of fixed counts, and late-game Science autopilots automatically escalate power upgrades from Coal Steam to twin-reactor Nuclear Power once Nuclear Power is unlocked or your Coal grid nears its 36 MW ceiling. *(Est. ~1.5d by hand / ~35m AI)*

## [1.142.0] - 2026-12-17 ([#244](https://github.com/shthed/capygame/pull/244))

- **Starter Mall & Coal Power Autopilot Reliability:** Fixed a rare deadlock in the Starter Factory Mall where two inserters feeding Iron Gears into the Inserter assembler could race on long Copper belts and block Electronic Circuits from entering. Also fixed an edge case where the Coal Power autopilot could get stuck when a Coal patch bordered another ore deposit with a tiny enclosed grass pocket between them—ore exits now confirm reachability to open ground and automatically fall back to alternate Coal patch sides (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~35m AI)*
- **Protected Expansion Runways & Long-Distance Fluid Taps Through Late-Game Science:** Fixed a Steel and Electronic Circuit bus-lane reservation mismatch during Chemical (Blue) Science on the 30-tile spine, extended full-length behind-module expansion runway protection across Production (Purple), Utility (Yellow), and Space (White) Science (including the Rocket Silo and Cargo Landing Pad), and scaled long-distance shoreline water tap routing so Utility Science connects reliably even on wide factories. *(Est. ~1d by hand / ~30m AI)*
- **Cleaner Plain-English Tutorial Cards & Stronger Multi-Seed Verification:** Removed leftover internal lane and platform identifiers from Capypedia tutorial descriptions, upgraded multi-seed tutorial soak testing to cover genuinely distinct random world terrains and true simulation timing, and hardened release preview cleanup workflows (see the [Testing Guide](./TESTING.md)). *(Est. ~1d by hand / ~30m AI)*

## [1.141.0] - 2026-12-17 ([#243](https://github.com/shthed/capygame/pull/243))

- **Roomier 30-Tile Main Spine with Beeport Setbacks & 4+4 Iron/Copper Bus Capacity:** Expanded the Capytorio factory autopilot's central spine to leave a dedicated 4-tile setback on both sides between the main bus and module fronts—giving you clean space to drop Beeports right along your spine—while reserving room for up to 4 full belts of Iron Plates and 4 full belts of Copper Plates alongside Steel, Electronic Circuits, Fluid mains, and Science return lines. Existing factories built on older narrower spines continue to work seamlessly (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~1.5h AI)*
- **Always-Factory-Adjacent Oil Refineries with Automatic Booster Pumps:** Chemical (Blue) Science now keeps the Oil Refinery, Sulfur, and Plastic complex right next to your main factory and nearby water even when the nearest oilfield is hundreds of tiles away. For long Crude Oil pipelines, the autopilot automatically inserts powered inline booster pumps along the underground pipe run so pressure stays healthy across the entire map instead of building the refinery far out in the oilfield and dragging long Coal, Sulfur, and Plastic belts back home. *(Est. ~2d by hand / ~1h AI)*
- **Unified Full-Belt Coal Mining with Even 50/50 Splitters:** Coal mines built by the Science autopilot now follow the same clean middle-edge, longest-row-first full-belt array layout as Iron and Copper mines and share one unified Coal trunk across Steel Furnaces, Grenades, and Plastic Plants via even 50/50 splitters—eliminating duplicate scattered coal mines and uneven inserter taps. *(Est. ~1.5d by hand / ~45m AI)*
- **Longer Unobstructed Expansion Runways Behind Factory Modules & Cleaner Belt Routing:** Projected full-length outward expansion runways behind every spine bay up to the nearest lake, cliff, or ore patch so incoming belts detour around the back of your factory modules (and only cross at the farthest outer edge when landlocked), flattened empty-grass underground belt hops, discouraged tight U-turn hairpins, and hardened main-bus splitter placement so tap-offs never collide with underground tunnel hoods or pick up items from neighboring belts. *(Est. ~2.5d by hand / ~1.2h AI)*

## [1.140.0] - 2026-12-17 ([#242](https://github.com/shthed/capygame/pull/242))

- **Unified Compact \`.txt\` & Single-Planet Save Export:** Replaced the separate **Export JSON** and **Export .gz** buttons under **Settings -> Saves** with a unified **Scope + Format** export control defaulting to a minified pure-ASCII **Compact \`.txt\`** format (\`gzip-base64\`, ~85%–90% smaller than raw JSON) alongside **Plain \`.json\`** and one-click **Copy**. Players can now export their full profile, their entire Capytorio factory, or a **single planet or space platform** to keep shared and diagnostic snapshots lightweight and easy to upload to text-only tools (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~25m AI)*
- **Safe Single-Planet Merge Re-Import & 1-Click Storage Export:** Added a 1-click **Export \`.txt\`** button next to every planet and space platform row inside **Storage Space Analysis**. Re-importing a single-planet \`.txt\` or \`.json\` file via **Import File**, drag-and-drop, or **Paste Save** now opens a confirmation preview that safely merges only that planet into your existing universe—leaving all other planets, Forest/Sanctuary progress, settings, world seeds, and Parkour personal bests untouched (with an opt-in toggle to also update shared player techs, pocket inventory, and blueprints, and full backwards compatibility for existing \`.json\` and \`.json.gz\` backups). *(Est. ~1d by hand / ~20m AI)*

## [1.139.0] - 2026-12-16 ([#241](https://github.com/shthed/capygame/pull/241))

- **Cleaner Middle-Edge Mining Layouts:** Capytorio autopilot tutorials now place mining exits on the middle edge of each ore patch and build the longest continuous inward row of drills first—filling up to a full yellow belt before starting a second row or patchy edge strips, with zero wasted row gaps (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~30m AI)*
- **Smarter Belt Routing, Module-First Building & Factory-Adjacent Oil Refineries:** Tutorials now build each factory module before connecting its belts and pipes, keep perpendicular crossings over empty open space on the surface instead of placing unnecessary underground belts over grass, eliminate pointless belt detours, and place the Oil Refinery, Sulfur, and Plastic plants close to your main factory and nearby water—pumping Crude Oil longer distances via underground pipes instead of dragging long Coal, Sulfur, and Plastic belts across the map. *(Est. ~2d by hand / ~45m AI)*
- **Even Splitter Supply Balancing (No Factory-Behind-Factory Starvation):** Distinct production bays (including Steel Furnaces, Firearm Magazines, Pipes, and Gears inside Military and Chemical Science wings) now split incoming Iron Plates evenly through splitters rather than sitting behind one another on a single serial belt, so every downstream module receives steady supply even when belts are still warming up. *(Est. ~1d by hand / ~25m AI)*
- **Zero Item-Arrival Waits & Clearer Plain-English Tutorial Guidance:** Tutorials no longer pause waiting for ore, plates, science packs, steam, or heat to physically arrive down belts—normal speeds pause only briefly so you can read what is being built and why, \`4x\` speed runs straight through without pauses, and step titles and tips now use clear, straightforward explanations free of internal coordinate jargon. *(Est. ~1d by hand / ~30m AI)*
- **Faster, Cleaner Logistics Verification:** Automated logistics tests now run at true uncapped CPU speed in a clean environment (disabling unrelated dogs, pollution diffusion, rolling felled trees, and oranges while keeping Bio-World and wildlife tests intact) alongside fast isolated module tests and topology-preserving supply belt priming (see the [Testing Guide](./TESTING.md)). *(Est. ~1.5d by hand / ~35m AI)*

## [1.138.0] - 2026-12-15 ([#240](https://github.com/shthed/capygame/pull/240))

- **Automatic Factorio 1.1 Blueprint Migration & Full Wire Parity:** Classic Factorio \`1.1\` blueprint strings now import cleanly alongside modern \`2.0/2.1\` blueprints. Renamed legacy buildings, items, and modules (including older logistic chest names, filter inserters, \`1.1\` stack inserters, effectivity modules, empty barrels, and spent uranium fuel cells) automatically migrate to their modern Capytorio equivalents, legacy power-pole copper connections and circuit enable/disable toggles carry over intact, and the **Blueprint Library** now displays clear migration summaries and calls out any removed legacy recipes (such as Red Wire, Green Wire, or Rocket Control Unit) that were intentionally left unset for you to reassign instead of overwriting them with your active recipe (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~30m AI)*
- **Exact Factorio Orientation Parity for Inserters, Underground Pipes & Chemical Plants:** Fixed 180-degree facing and chemical-plant port-mirror mismatches when importing or exporting external Factorio blueprints—so imported inserters pick up and drop on the exact intended sides, underground pipes automatically link across lanes without flipping, and mirrored chemical-plant fluid inlets line up cleanly with zero fluid-mixing errors while keeping existing Capytorio saves, 3D visuals, and manual controls unchanged. *(Est. ~1d by hand / ~20m AI)*
- **Simultaneous Logistics + Bot Statistics Mode on Beeports:** Added a **Both** circuit read mode on Beeports (Roboports) so blueprints and circuits that read both Logistic Network Contents and Bot Statistics at the same time now simulate faithfully and round-trip cleanly through blueprint export. *(Est. ~3h by hand / ~10m AI)*
- **14x Faster Mega-Blueprint Pasting & 8,192-Tile 3D Ghost Previews:** Batched multi-thousand-entity blueprint placement so power and fluid networks recalculate once per stamp instead of per tile—cutting 5,000+ entity mall paste times from over 7 seconds down to ~0.5 seconds—and scaled the 3D blueprint preview pool dynamically up to \`8,192\` footprint tiles while capping detailed 3D ghost models at \`512\` for smooth 60 FPS positioning across huge factories. *(Est. ~1.5d by hand / ~25m AI)*

## [1.137.1] - 2026-12-15 ([#239](https://github.com/shthed/capygame/pull/239))

- **No Starter Companion Bees in Classic Mechanical Mode:** Removed the 4 orbiting Starter Companion Bees and physical bee construction animations whenever the **Classic Mechanical** visual theme is active (including \`#factory\` and \`#blueprint\` deep links), so placed buildings snap into place immediately in classic style without bees flying around your Capybara. Switching back to **Living Bio-World** (\`#capytorio\`) restores your companion bees right away (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5h by hand / ~8m AI)*

## [1.137.0] - 2026-12-15 ([#238](https://github.com/shthed/capygame/pull/238))

- **Direct \`#blueprint\` Shortcut to the Blueprint Library:** Added a \`#blueprint\` (also \`#blueprints\`) URL shortcut that jumps straight into your Capytorio factory and opens the **Blueprint Library** immediately—clearing any previously open popups or overlays so you can browse, import, or stamp blueprints in one click (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3h by hand / ~12m AI)*
- **Theme-Aware \`#factory\` and \`#capytorio\` Deep Links:** Visiting \`#factory\` or \`#blueprint\` now loads the **Classic Mechanical** visual theme directly from Frame 1, while \`#capytorio\` (and \`#capytorio,blueprint\`) loads the **Living Bio-World** theme—and your URL bar automatically stays in sync (\`#factory,...\` vs. \`#capytorio,...\`) when you switch visual themes in Settings or refresh the page. Also fixed an initial load bug where Classic Mechanical factories could briefly default to Living Bio-World meshes until a setting was toggled. *(Est. ~4h by hand / ~15m AI)*

## [1.136.1] - 2026-12-15 ([#237](https://github.com/shthed/capygame/pull/237))

- **High-Detail Industrial Space Platform Foundation & 3D Hull Perimeter:** Overhauled Space Platform Foundation decking from uniform flat grey squares into weathered dark titanium aerospace plating featuring coherent \`2x2\` bolted hull modules, perforated floor grating revealing recessed sub-deck trusses and copper/steel conduits, bolted maintenance hatches, cross-braced structural truss frames, cable trays, and ribbed armor plates. Exposed platform edges now automatically frame themselves with 3D armored outer bulkheads, raised structural ribs, corner gussets, and angled underside space-frame trusses so your starship reads like a weighty engineered orbital vessel (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~25m AI)*
- **Cleaner Interplanetary Transit Destination View:** Removed the large yellow target ring around destination planets in the live 3D **CapySol** solar system transit view so the glowing transfer trajectory arc leads directly into the destination planet cleanly without obscuring its globe. *(Est. ~30m by hand / ~5m AI)*

## [1.136.0] - 2026-12-15 ([#236](https://github.com/shthed/capygame/pull/236))

- **Collapsible Remote View Menu & Compact Mobile Status Pill:** Added a one-tap hide button to the **Remote View** planet and platform switcher so you can inspect distant planets and Space Platforms without the menu blocking the viewport or tutorial cards. Collapsing the menu shrinks it into a compact top-left pill showing your active world, live transit progress percentage, an expand toggle, and a quick **Return [M]** button; on phone screens, selecting any planet or platform automatically tucks the drawer away, and Space Platform routes now show friendly planet names instead of internal IDs (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4h by hand / ~15m AI)*
- **True Deep Space & Realistic Orbital Planet Backdrop on Space Platforms:** Fixed a rendering bug where planetary daytime sky bled through Space Platforms as bright blue space. Platforms now float cleanly in pitch-black deep space framed by the 360-degree Milky Way starfield, crisp vacuum sunlight oriented from the real **CapySol** Sun (brighter near **Lava World** and cooler out by **Penguin World**), subtle planetshine on the hull, structural under-deck keels, kinetic velocity-reactive space-dust streaks, and dual-layer glowing thruster plumes. Parked platforms now orbit over a sweeping curved 3D planetary horizon featuring each world's real generated map, drifting clouds, atmospheric limb glow, and day/night terminator. *(Est. ~2d by hand / ~45m AI)*
- **Live 3D CapySol Solar System During Interplanetary Transit & Endgame Worlds:** Launching a Space Platform between planets now smoothly transitions from the receding orbital planet into the live 3D **CapySol** solar system directly beneath your ship—aligned with your ship's heading and showing the blazing Sun, concentric orbital rings, live orbiting planets, and a glowing transfer trajectory arc as you cross space before your destination world swells into orbit. Added dedicated deep-space vistas for **Solar System Edge** (looking back at the glowing CapySol system through icy Kuiper dust) and **Booped Planet** (a fractured, glowing promethium-veined world orbited by crustal shards), with automated math, renderer, and UI verification coverage. *(Est. ~2d by hand / ~40m AI)*

## [1.135.1] - 2026-12-15 ([#235](https://github.com/shthed/capygame/pull/235))

- **Faster, More Reliable Autopilot Tutorial Verification:** Accelerated the automated verification suites for **Capytorio** tutorials (covering Starter, Coal Power, Red through Blue Science, Space Science, outer planets, and the full multi-planet campaign) with instant build-phase traversal, shared disk checkpoints, and balanced parallel sharding—eliminating long-run timeouts while keeping every live factory production check and real player pacing behavior untouched (see the [Testing Guide](./TESTING.md)). *(Est. ~1d by hand / ~35m AI)*

## [1.135.0] - 2026-12-15 ([#234](https://github.com/shthed/capygame/pull/234))

- **Compressed Multi-Planet Factory Storage (~85%–93% Smaller Saves):** Capytorio factories reaching \`64 KB\` now automatically compress off the main thread using native gzip and store each planet and orbital platform independently in your browser's IndexedDB storage—freeing nearly all \`localStorage\` space, eliminating autosave frame hitches, and skipping redundant re-saves for untouched planets. Switching browser tabs or backgrounding the app on mobile now flushes your latest factory changes reliably without blocking gameplay (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~45m AI)*
- **Compact \`.json.gz\` Backups & Compressed Cloud Sync:** Added a one-click **Export .gz** button alongside **Export JSON** under **Settings -> Saves & App**, cutting huge megabase backups by ~85%–90% while **Import File** and drag-and-drop automatically detect both \`.json\` and \`.json.gz\` files. **Google Drive** and **Google Play Games** cloud backups now automatically compress large saves (\`> 256 KB\`) so sprawling multi-planet factories stay comfortably inside cloud snapshot limits. *(Est. ~1.5d by hand / ~25m AI)*
- **Upgraded Storage Space Analysis & Clean Save Format:** **Storage Space Analysis** now shows your compressed on-disk footprint alongside uncompressed size and percentage saved per planet, and one-click **Compact** compresses oversized inline factories directly into IndexedDB. Retired legacy save formats for a cleaner, faster single-format save architecture going forward, with full automated coverage for compression, per-planet deduplication, multi-tab pruning safety, and cloud round-trips. *(Est. ~1d by hand / ~20m AI)*

## [1.134.1] - 2026-12-15 ([#233](https://github.com/shthed/capygame/pull/233))

- **Clean Underground Crossings on Autopilot Main Bus Feeders:** Fixed a belt-routing collision in **Full Science & Labs Spine** and sequential science autopilot runs where an Iron plate feeder could cross a sibling Copper, Steel, or Electronic Circuit Main Bus entry tile without placing an underground belt—causing Iron plates to contaminate the Copper plate belt and starve the Iron bus. Sibling Main Bus trunks and entry aprons are now reserved before feeders route, and the autopilot belt builder will no longer silently rotate a live perpendicular belt belonging to another line (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~6h by hand / ~25m AI)*
- **Preserved Assembling Machine Recipes Across Planet Switches:** Fixed a multi-planet background simulation bug where travelling to another world (such as **Penguin World**) caused background planets like **Capys World** to lose saved Assembling Machine recipes—leaving science assemblers showing **Wooden chest** in the inspector when you returned. Background planet workers now hydrate the complete recipe catalog before loading any planet, and the machine inspector now displays **No recipe selected** instead of **Wooden chest** whenever a machine has no assigned recipe. *(Est. ~5h by hand / ~20m AI)*
- **Full Multi-Planet Reset on Map Seed Change:** Changing the Capytorio map seed or resetting your factory now cleanly wipes all secondary planets (including **Penguin World**, **Lava World**, **Zappy World**, and **Swamp World**), Space Platforms, visited-planet history, and background simulation workers so leftover buildings from a previous seed never remain on other worlds. *(Est. ~3h by hand / ~12m AI)*

## [1.134.0] - 2026-12-14 ([#232](https://github.com/shthed/capygame/pull/232))

- **Spine-Native Military & Chemical (Blue) Science with Off-Spine Oil Satellite:** Upgraded the **Military Science** and **Chemical (Blue) Science** autopilot tutorials to slot directly onto the 16-tile central factory spine—tapping **Iron**, **Copper**, **Steel**, and **Electronic Circuits** off the shared Main Bus while building **Oil Refining**, **Sulfur**, and **Plastic** in a roomy off-spine satellite near the oilfield with clean parallel umbilicals back to the spine (so Coal and Plastic never crowd your main corridor). Reordered the Military Steel & Ammo bay so both Steel Furnaces feed ahead of Firearm Magazines (preventing ammo buffering from starving Steel for Blue Science Engines), fixed furnace smelting detection so iron smelters are never mistaken for Steel producers, and kept secondary belt taps strictly off solid ore patches (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~5d by hand / ~2h AI)*
- **Main Bus & Fluid Chase Integration Through Space Science:** Extended **Production (Purple)**, **Utility (Yellow)**, and **Space (White) Science** to tap shared Main Bus lanes, route **Sulfuric Acid** and **Lubricant** cleanly through the reserved 4-tile **Fluid Chase** using back-to-back underground pipes, space production bays with wider 5-tile corridors, and guard the Fluid Chase 48 tiles ahead across every Science tier so crossing belts always tunnel underneath instead of ducking across on the surface. *(Est. ~2d by hand / ~45m AI)*
- **Outer-Planet Autopilot Polish (Lava, Zappy, Swamp & Penguin Worlds):** Upgraded all four Space Age outer-planet tutorials with cleaner back-to-back underground pipe runs (eliminating long surface pipe clutter while preserving Penguin World heating coverage), automatic **Foundation** and **Landfill** fallbacks when lakes, lava pools, or marshes clip ideal build pads (while protecting offshore pump shorelines), zero solid-ore overlap guarantees across all four planets, and outward expansion clearance around late-game Foundries, Electromagnetic Plants, Biochambers, and Cryogenic Plants (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~1h AI)*
- **Full Seed Parity & Multi-Planet Regression Tests:** Added end-to-end Full vs. Sequential \`Red -> Blue\` spine parity verification alongside automated zero-ore and underground-pipe invariant checks across all four outer planets. *(Est. ~1d by hand / ~30m AI)*

## [1.133.2] - 2026-12-14 ([#231](https://github.com/shthed/capygame/pull/231))

- **More Noticeable Map Search Circles Close-Up:** Boosted the ring thickness, black contrast border, building margin, and opacity of Map Search highlight circles at low and mid-zoom altitudes so highlighted machines, recipes, and ore patches stand out cleanly at a glance while keeping the open hollow center readable over buildings (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2h by hand / ~10m AI)*
- **Fly UFO or Glide Remote View to Tapped & Pinned Results:** Tapping any individual Map Search result, 1-item type group, \`<\` / \`>\` step button, or Pinned Watchlist entry now smoothly flies your boarded **UFO** directly toward the target when airborne instead of getting ignored while opening Remote View—and smoothly glides **Remote View** from your current position when on foot or inspecting remotely (with immediate WASD/joystick override at any moment). *(Est. ~3h by hand / ~15m AI)*

## [1.133.1] - 2026-12-14 ([#230](https://github.com/shthed/capygame/pull/230))

- **Cleaner, Transparent Close-Up Map Search Circles (No Center Spikes):** Removed the vertical center spikes from Map Search highlight circles and refined close-up rings to be smaller, slimmer, and semi-transparent when zoomed in over your factory so inserters, poles, and assemblers remain clearly visible underneath—while still smoothly transitioning to bold, high-contrast black-bordered rings when zoomed out over ore and Crude Oil fields (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3h by hand / ~12m AI)*
- **Instant Full-Factory Building & Recipe Search:** Massively raised the building and recipe search result and map-highlight limit to \`4,096\` (32x higher) so every matching machine across large factories lights up simultaneously instead of cutting off at 128. Building and recipe searches now bypass terrain chunk scanning completely and refresh instantaneously as you move low over your factory or place, remove, and reconfigure buildings. *(Est. ~4h by hand / ~15m AI)*
- **Removed Duplicate Center Orbit Button:** Removed the redundant bottom-center **Orbit** pill during UFO air flight now that the compact **Orbit** icon sits directly above Home and Zoom \`+\`/\`-\` on the right rail, keeping the center screen uncluttered over the UFO (only **Land UFO \`[E]\`** appears at bottom-center when hovering over clear landing ground). *(Est. ~1h by hand / ~5m AI)*

## [1.133.0] - 2026-12-14 ([#229](https://github.com/shthed/capygame/pull/229))

- **Grouped Building & Recipe Map Search with Expandable Types:** Map Search (\`[Ctrl+F]\`) now groups placed buildings by machine type and active crafters by recipe across the **Buildings**, **Recipes**, and **All** tabs—showing exact total counts for every placed type even in huge factories (without rare buildings like a Rocket Silo getting crowded out by nearby drills or inserters). Select any type chip in compact mode or any group row in the expanded results list to isolate the 3D map highlight circles strictly to that type, step through its locations with \`<\` / \`>\`, or expand the inline accordion to inspect and jump to individual machines sorted nearest-first; single-instance types jump immediately on tap, and your selected type group is remembered across page refreshes (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1d by hand / ~20m AI)*

## [1.132.4] - 2026-12-14 ([#228](https://github.com/shthed/capygame/pull/228))

- **Steady Camera When Stopping the UFO in Mid-Air:** Fixed a jarring zoom-out/zoom-in camera bounce that triggered every time the UFO decelerated to a halt while flying above the ground. Kept the camera field-of-view completely locked during UFO flight, takeoff/touchdown sequences, and Capytorio's oblique map view while preserving the dynamic speed FOV effect during grounded third-person exploration (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2h by hand / ~10m AI)*

## [1.132.3] - 2026-12-14 ([#227](https://github.com/shthed/capygame/pull/227))

- **12x Faster Distant Crude Oil & Resource Scanning:** Upgraded the planetary terrain generator so distant **Crude Oil** and resource-field searches probe only the requested resource layer per chunk instead of computing every terrain and elevation layer—dramatically cutting autopilot startup pauses on island, rail-world, and far-oil map seeds while staying 100% seed-exact (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~25m AI)*
- **Faster Starter Factory Planning:** Cached validated Iron mining-to-smelting routes across Copper site evaluations during **Starter Factory** layout planning, cutting multi-seed planning time roughly in half with zero change to factory quality. *(Est. ~1d by hand / ~20m AI)*
- **Cleaner In-Place Bay Expansions & Main Bus Tail Protection:** Reserved dead-end belt aprons on in-place bay expansions and the open mouth ahead of extended **Main Bus** trunks so newly routed science belts can never step in front of an Iron plate belt and jam Research Labs on tight seeds. *(Est. ~4h by hand / ~20m AI)*
- **Faster Tutorial Verification Suite:** Added shared planet checkpoints, synchronized \`4x\` autopilot stepping, and deduplicated overlapping tutorial checks to speed up the full Capytorio tutorial test suite without reducing coverage. *(Est. ~1d by hand / ~35m AI)*

## [1.132.2] - 2026-12-14 ([#226](https://github.com/shthed/capygame/pull/226))

- **Eliminated UFO Flight Stutter with Map Search Open:** Fixed severe \`300--400 ms\` frame hitches and memory spikes when flying high in the UFO with **Map Search** active over wide visible regions. Replaced repeated per-tile resource flood-fills across tens of thousands of tiles with cached per-chunk resource summaries, fast cross-chunk merging, and lightweight mined-tile depletion tracking—dropping main-thread search refresh work from hundreds of milliseconds down to ~\`1 ms\` with minimal memory churn. Reserved the primary terrain worker exclusively for foreground terrain streaming during flight, paced background search refreshes cleanly, and avoided redundant highlight updates so UFO flight stays smooth while distant deposits stream in (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1d by hand / ~20m AI)*

## [1.132.1] - 2026-12-14 ([#225](https://github.com/shthed/capygame/pull/225))

- **Complete Full-Screen Map Search Coverage & Distant Scanning:** Fixed a hidden regional scan cap (\`640\` tiles) and removed the 5-second search timeout so **Map Search** now continues sweeping off-thread across distant areas until the entire visible map has been searched or the maximum result limit (\`128\`) is reached—especially helpful when zooming far out to hunt rare Crude Oil fields or Uranium patches. Boosted background worker batch throughput and added a live scan completion percentage indicator so distant sweeps finish smoothly without stalling gameplay (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3h by hand / ~10m AI)*

## [1.132.0] - 2026-12-14 ([#224](https://github.com/shthed/capygame/pull/224))

- **16-Tile Central Spine Corridor with Main Bus & Reserved Fluid Chase:** Expanded the Capytorio factory spine from a narrow aisle into a wide 16-tile central corridor featuring dedicated Feed-Once Main Bus tracks for **Iron Plates**, **Copper Plates**, **Steel Plates**, and **Electronic Circuits**, plus a clear 4-tile **Fluid Chase** reserved for future **Foundry** molten-metal pipelines and fluid mains—keeping Coal and Plastic cleanly off the main bus so they never crowd shared corridors (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4d by hand / ~2h AI)*
- **Exact Parity Between Full Science Spine & Individual Red/Green Tutorials:** Unified the **Full Science & Labs Spine** autopilot to run the exact same sequential **Red Science -> Green Science** spine pipeline as launching each science tutorial one by one—producing identical lab arrays, main bus layout, and clean outward-expanding production bays with zero spaghetti crossover belts inside the Fluid Chase. *(Est. ~2d by hand / ~1h AI)*
- **Conditional Spine Landfill & Protected Fluid Nozzles:** Allowed the spine layout planner to place minimal **Landfill** when ponds clip an otherwise ideal corridor (while preserving 3-tile water aprons around Offshore Pumps), and protected open **Oil Refinery** and **Offshore Pump** output nozzles during Production Science builds so downstream Utility Science pipelines always connect cleanly. *(Est. ~1d by hand / ~30m AI)*

## [1.131.6] - 2026-12-14 ([#223](https://github.com/shthed/capygame/pull/223))

- **Inline World Preset & Seed Row:** Moved the **World Preset** dropdown onto the same compact top line as the **Map Seed**, **Set**, and **Random** controls in the **Worlds & Seed** generator tab—trimming extra blank space from the numeric seed field so the planet selector, terrain preview, and planet stats fit cleanly together on screen (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1h by hand / ~5m AI)*
- **Interactive Pan & Zoom Planet Terrain Preview Modal:** Tapping the planet terrain preview image now opens a large interactive preview modal where you can drag to pan across the procedural world, pinch or scroll to zoom smoothly from close-up ore patches to wide continental coastlines, switch between all five planets, roll new random seeds or presets directly inside the viewer, and recenter on Spawn \`(0, 0)\` at any time. *(Est. ~1d by hand / ~15m AI)*

## [1.131.5] - 2026-12-14 ([#222](https://github.com/shthed/capygame/pull/222))

- **Cleaner Main Menu with FPS & Tech Display Toggles:** Added quick **FPS** and **Tech** visibility toggles directly to the main menu (styled like **Alt-Mode** and saved across sessions) so you can show or hide the top-right FPS readout and Tech progress badge with a single tap, swapped **Pause** to the top-left and **Settings** to the top-right for faster access, and removed the cluttering **DNA** telemetry strip and **JSON Config** button from the main menu (JSON Config remains available inside Settings). *(Est. ~2h by hand / ~10m AI)*
- **Streamlined Top-Left Capytorio Bar:** Removed the top-left Power meter readout to stop narrow mobile screens from colliding with the top-right Tech badge (Power and Production Graphs remain available via \`[P]\`), and replaced the **Remote** button text label with a clean globe icon matching the compact Undo and Search buttons beside it (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1h by hand / ~5m AI)*
- **Combined Worlds & Seed Generator with Preset Dropdown & Map String Modal:** Merged the **Planets** and **Seed** World Generator tabs into a single **Worlds & Seed** view with **Map Seed** controls right at the top—so clicking **Random** immediately updates the live planetary terrain preview right below it without switching tabs or scrolling. Converted **World Preset** choices into a compact dropdown selector and moved **Factorio Map Exchange String** import/export into its own dedicated popup modal. *(Est. ~3h by hand / ~12m AI)*

## [1.131.4] - 2026-12-14 ([#221](https://github.com/shthed/capygame/pull/221))

- **Crisp Black-Bordered Map Search Circles & Smaller Far-Zoom Rings:** Added a sharp solid black inner and outer outline around every hollow **Map Search** circle so Coal, Stone, Iron, Copper, Uranium, and Crude Oil highlights pop unmistakably against bright desert sand and dark terrain alike, and gently scaled circles smaller when zoomed far out so dense map overviews stay clean without overlapping (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2h by hand / ~10m AI)*
- **Full Visible-Map Search Coverage, Default Compact Mode & Cleaner Header:** **Map Search** now always extends across the full visible map extents (including high-altitude UFO flight views), automatically stopping only once the visible screen is covered, the match limit (\`128\`) is reached, or the background scan time limit (\`5 s\`) elapses—so the manual scan-radius button has been removed. Opening **Map Search** now starts in compact mode with the results list tucked away by default and remembers whether you expand or minimize it. *(Est. ~4h by hand / ~15m AI)*
- **Exact Page Refresh Restoration (Map Search & Boarded UFO):** Refreshing the browser now takes you straight back to what you were doing—preserving your open **Map Search** query, category filter, results-list expansion state, Remote View, and whether you are currently boarded and flying in your UFO at your exact position and altitude. *(Est. ~4h by hand / ~15m AI)*
- **Brisker Zoomed-Out On-Foot Running Speed:** Increased on-foot running speed in Capytorio to scale smoothly up with your zoomed-out camera height (capped at a reasonable upper limit well below UFO flight speed) so traversing large factories while zoomed out feels snappy while keeping the UFO essential for rapid cross-continent travel. *(Est. ~1h by hand / ~5m AI)*

## [1.131.3] - 2026-12-14 ([#220](https://github.com/shthed/capygame/pull/220))

- **Immediate UFO Orbit Button & Removed Boost Control:** Boarding the UFO now immediately shows an **Orbit** button right beside **Land UFO** (as well as on the side rail) so you can launch straight into planetary orbit with a single tap instead of manually zooming out first, and removes the unused **Boost** hold button and \`Shift\` boost control to keep flight controls clean. *(Est. ~4h by hand / ~15m AI)*
- **Fixed Planet Disappearing During Orbital Ascent & Descent:** Fixed a camera far-clipping bug where surface draw-distance culling reset the view distance to \`3.5 km\` right before rendering during orbital transitions, causing the planet globe and starfield to vanish into black between ~\`3.5 km\` and \`11,180 km\` altitude when launching to or returning from orbit, and added depth offset to the atmospheric limb shell to prevent horizon edge flicker. *(Est. ~6h by hand / ~20m AI)*

## [1.131.2] - 2026-12-14 ([#219](https://github.com/shthed/capygame/pull/219))

- **Clean Static Hollow Map Search Circles:** Replaced the oversized pulsing discs and solid center dots on **Map Search** highlights with crisp, bold, non-animated hollow rings framed by dark contrast outlines. Each ring leaves the interior completely open and hides vertical map beacons when zoomed out so you can always see the exact ore bed or Crude Oil spots right inside every circle (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2h by hand / ~10m AI)*
- **Grouped Crude Oil Fields Under One Circle:** Nearby Crude Oil wells within the same oil field now group cleanly into a single search result and one enclosing circle centered on the field—eliminating overlapping rings on multi-well oil deposits while keeping separate fields clearly marked. *(Est. ~2h by hand / ~10m AI)*
- **Smooth Background-Thread Map Search While Flying:** Moved uncached regional map search scans off the main gameplay thread onto the multi-core background terrain worker pool and bounded cached scan clustering to the active camera region—eliminating hitches and framerate drops when flying across the planet with Map Search open. *(Est. ~1d by hand / ~20m AI)*

## [1.131.1] - 2026-12-14 ([#218](https://github.com/shthed/capygame/pull/218))

- **Seamless Planetary Orbit Without Concentric Texture Circles (\`300 km\`--\`10,000 km\`):** Eliminated the visible bullseye rings and central gray disc that appeared over the landing zone when zooming far out into Capytorio orbit. High-orbit detail layers now fade out smoothly with altitude using natural, organic shoreline blending instead of sharp geometric circles, while the regional and continental orbital maps are upgraded to \`4x\` denser anti-aliased textures aligned seamlessly to the planet's continents (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~35m AI)*
- **High-Resolution Continental Planet Globes & Smooth Sunset Shading:** Upgraded full-planet maps for all five Capytorio worlds to \`4x\` higher resolution (\`1024x512\`) with continuous, seed-faithful continents across the entire sphere and replaced blocky pixel-edge bump shading with smooth 3D planetary relief—removing the raised square-block look across the planet face and along the dark sunset terminator. *(Est. ~1.5d by hand / ~25m AI)*
- **Smoother High-Altitude Map Layers & Mid-Zoom Ground Sharpness:** Added multi-sample anti-aliasing to the four highest orbital map layers (\`65 km\`--\`300 km\`) to replace sparkling color confetti with smooth blended coastlines, kept close-range 3D terrain at full sharpness through \`135 m\` before handing off cleanly to the high-resolution map layer, and faded out repeated grass micro-detail at mid-zoom to eliminate faint diagonal striping. *(Est. ~1d by hand / ~20m AI)*

## [1.131.0] - 2026-12-14 ([#217](https://github.com/shthed/capygame/pull/217))

- **Zero-Ore Belt, Pipe & Power Pole Routing Across Every Tutorial:** Capytorio autopilot tutorials now strictly keep transport belts, underground belt spans, fluid pipes, splitters, and non-mining electric relay poles off solid ore deposits across Capys World and all outer planets—reserving ore beds exclusively for mining drills and their shortest straight exit strip off the patch so every resource deposit stays clean for full mining expansion (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~35m AI)*
- **Clean Back-to-Back Underground Pipelines & Faster Pipe Laying:** Long straight water, crude oil, sulfuric acid, lubricant, steam, and alien-planet fluid runs now consistently chain tightly packed Pipe to ground pairs (up to 10-tile spans with zero messy alternating surface-pipe gaps), and autopilot runs sprint smoothly across chained underground pipe pairs instead of stopping between every pair. *(Est. ~1.5d by hand / ~25m AI)*
- **Conditional Landfill & Planetary Foundation Support with Protected Pump Shorelines:** Added cost-weighted conditional Landfill and planetary Foundation paving so constrained factory routes and alien-planet layouts (including tight Zappy World Scrap islands and Swamp World marshlands) can bridge minimal water or shallow Heavy oil edge tiles when dry space is pinched while always keeping a protective liquid apron clear around every Offshore pump. *(Est. ~1.5d by hand / ~25m AI)*

## [1.130.0] - 2026-12-14 ([#216](https://github.com/shthed/capygame/pull/216))

- **Auto-Expanding Map Search for Visible Map Extents:** **Map Search** (\`Ctrl+F\`) now automatically expands its scan area to cover everything currently visible on screen as you zoom out or pan around the planet (up to a fast regional ceiling of \`640\` tiles / ~\`2.4 km\` square, warming outer areas smoothly without freezing the frame) so distant Crude Oil, Uranium, and ore patches across your view light up automatically without needing to toggle scan ranges manually (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4h by hand / ~15m AI)*
- **Two-Level Map Search Minimize & Sleeker Search Field:** You can now collapse **Map Search** in two stages—hide just the results list while keeping the search box, category tabs (\`All / Resources / Buildings / Recipes\`), quick resource chips (Crude oil, Iron, Copper, Uranium), and prev/next match steppers right at your fingertips, or minimize all the way down to a single-row top-left bar. The Map Search input is also trimmed to match the compact inventory and crafting search fields and removes the duplicate mobile clear button. *(Est. ~2h by hand / ~10m AI)*

## [1.129.0] - 2026-12-14 ([#215](https://github.com/shthed/capygame/pull/215))

- **Minimizable Map Search Window with Quick Match Stepping:** You can now minimize the **Map Search** window (\`Ctrl+F\`) into a compact single-row bar at the top-left of the screen so the map stays unobstructed while you inspect every highlighted resource patch or building—especially helpful on mobile screens. All search highlights remain live while minimized, previous/next buttons let you step straight between matching patches without reopening the full list, and tapping the pill or pressing \`Ctrl+F\` expands your search right back where you left off (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3h by hand / ~12m AI)*
- **High-Contrast Crude Oil & Zoomed-Out Map Search Highlights:** Crude Oil search highlights now glow in vivid electric magenta with dark contrast outlines, thicker un-dimmed rings, and luminous radar bullseye center dots that automatically keep a clear minimum screen size as you zoom far out across the planet—up to full regional overview altitude and up to 128 simultaneous matches—so even single-spot Crude Oil fields pop unmistakably off every biome. *(Est. ~3h by hand / ~12m AI)*

## [1.128.1] - 2026-12-14 ([#214](https://github.com/shthed/capygame/pull/214))

- **Eliminated Flickering Dark Ore Squares & Z-Fighting:** Fixed a cache-eviction thrashing bug that caused \`16x16\` blocks of darker 3D ore plates and isolated tree clusters to pop in and flicker over iron and other ore patches while flying around. Flat 3D ore beds now match the map-layer ore tones, apply depth offset against the 3D ground mesh to prevent Z-fighting, and dissolve smoothly alongside the close-range 3D ground before the high-resolution planetary map layer takes over. *(Est. ~1d by hand / ~20m AI)*
- **Unified Mid-Altitude Terrain Handoff with 3D-Shaded Map Cliffs & Forests:** Upgraded the first three planetary map layers with directional sunlight-and-shadow cliff relief and forest canopy depth shadows, and unified 3D trees, ore crystals, and cliff walls to hand off smoothly at mid-altitude (\`~450–680 m\`) while keeping factory machines, belts, rails, and Sausage Dogs sharp in full 3D at higher zoom (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~25m AI)*
- **Viewport-Centered UFO Prefetch & Zero-Pop Edge Transitions:** Centered 3D scenery scanning and off-thread terrain prefetching on the true camera ground-horizon center instead of the bottom-of-screen UFO, added velocity-predictive lookahead and a 4x larger prop chunk cache, and added smooth outer-edge height fades so trees and cliffs emerge smoothly at screen borders even at full UFO flight speed. *(Est. ~1d by hand / ~20m AI)*
- **Crisp Moving Belt Items at Mid-Zoom:** Updated Capytorio's zoomed-out conveyor belt item grouping to account for high-DPI phone and desktop displays and wait until individual items shrink below 1.8 physical pixels (\`~300–600 m\` altitude, or earlier only if framerate drops) before merging into colored lane ribbons—keeping individual moving plates, gears, and circuits clearly visible when zooming out over your factory. *(Est. ~3h by hand / ~10m AI)*

## [1.128.0] - 2026-12-14 ([#213](https://github.com/shthed/capygame/pull/213))

- **Ultra-Sharp Continuous Zoom & Terrain Zoom Sharpness Setting:** Zooming out in Capytorio from ground level all the way to orbit now steps smoothly across 10 evenly spaced terrain resolution layers instead of jumping across abrupt quality drops, backed by a multi-core background map generator and subtle continuous surface grain. A new **Terrain Zoom Sharpness** control (\`Auto\`, \`Standard 512px\`, \`Ultra 1024px\`) in Settings automatically enables 4x-denser high-resolution terrain on capable desktop and flagship devices so regional 1--3 km zoom views stay crisp without hurting performance on lighter hardware (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3.5d by hand / ~55m AI)*
- **Eliminated Square Terrain Borders & Top-Edge Detail Bands:** Fixed an issue where dark rectangular chunk outlines could appear while zooming out over uncached regions, replaced blocky edge cutoffs with smooth circular horizon blending, matched ground, shallow lake, and deep ocean shading across near and far zoom layers, and added soft radial blending plus northward horizon coverage so oblique camera and UFO flight views no longer show a hard color seam near the top of the screen. *(Est. ~2d by hand / ~35m AI)*
- **Zero-Pop Edge-to-Edge Cliffs & Smooth 3D Detail Transitions:** Widened off-screen cliff prefetching, prioritized visible screen-edge chunks first, wired full camera framing during UFO flight, and added gentle altitude scale transitions for trees, ore crystals, and cliffs (with baked cliff outlines on the high-detail map layer) so cliffs no longer pop in at screen edges and 3D scenery melts seamlessly into the planetary terrain as you climb. *(Est. ~1.5d by hand / ~25m AI)*

## [1.127.0] - 2026-12-13 ([#210](https://github.com/shthed/capygame/pull/210))

- **Booped Planet Promethium Endgame Autopilot Tutorial:** Launch the 5-phase Space Age finale from Capypedia to build a 75 MW Fusion-powered Flagship with closed-loop Fluoroketone cooling (immune to 1% deep-space solar), layered Railgun, Rocket, and Gun bow defenses, triple daisy-chained stern thrusters, and an onboard Promethium Science Cryogenic Plant. Watch the Flagship fly past Penguin World to cross the Solar System Edge (triggering Space Age Victory), harvest Promethium asteroids toward the Booped Planet, craft Promethium Science Packs in orbit, and drop-pod them straight into your existing Capys World Research Labs without duplicating pads or labs (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4d by hand / ~55m AI)*
- **Numbered Sequential Capytorio Campaign Progression (\`#1\`–\`#18\`):** Capypedia's Capytorio Tutorials now display numbered \`#1\` through \`#18\` campaign badges across Foundations, Science Packs, Factory Systems, and Alien Planets so you can play through every tutorial in order on one save—growing a single cohesive empire across all 5 planets, 3 orbital platforms, and all 12 Space Age science packs to Space Age Victory. *(Est. ~1d by hand / ~20m AI)*
- **Space Platform Asteroid Collector Filters, Balanced Twin Fusion Generators & Victory Banner Fix:** Asteroid Collectors in orbit now respect whitelist and blacklist chunk filters just like Factorio 2.0 so dedicated Promethium collectors never clog during deep-space transit, twin flush Fusion Generators now share reactor plasma evenly in parallel for full 75 MW single-reactor output, and the Space Age Victory Banner now accurately counts and saves harvested Promethium asteroid chunks across reloads. *(Est. ~1.5d by hand / ~25m AI)*

## [1.126.0] - 2026-12-13 ([#209](https://github.com/shthed/capygame/pull/209))

- **Space Platform Interplanetary Transport Ship Autopilot Tutorial:** Launch a new 5-phase orbital tutorial from Capypedia that expands a dedicated conductive Space Platform hull with 22 solar wings (zero electric poles needed) and a 4x4 Cargo Bay, mounts bow gun turrets supplied by perimeter asteroid collectors and an onboard iron-magazine line, plumbs isolated Water, Thruster Fuel, and Thruster Oxidizer chemical plants with zero-stall chunk return loops into twin daisy-chained stern thrusters, adopts your existing Capys World Rocket Silo and Cargo Landing Pad without duplicating them, launches starter cargo, and flies an automated Capys World to Lava World round-trip that keeps running even after you Take Over or reload your save (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4d by hand / ~55m AI)*
- **Smarter Space Platform Turrets, Fixed Booped Planet Asteroid Mix & Solar Edge Routing:** Rocket turrets in orbit now fire loaded Explosive Rockets alongside standard Rockets, space turrets prioritize the highest-tier asteroids in range so heavy Railgun and Rocket ammo is never wasted on smaller rocks, researching Solar System Edge discovery now unlocks routes to the Solar System Edge directly, and the Booped Planet deep-space asteroid stream now properly includes Metallic chunks alongside Carbonic, Oxide, and Promethium asteroids. *(Est. ~1.5d by hand / ~25m AI)*
- **Space Platform Planet-Kernel Sync & Distinct Asteroid Visuals:** Fixed an issue where newly created Space Platforms and outer-planet surfaces could miss attached planet kernels (affecting orbital Fusion power and deep-space progress tracking), tinted Promethium asteroids crimson-rose, and scaled orbital asteroids by size tier so Medium, Big, and Huge asteroids stand out clearly from collectable chunks. *(Est. ~1d by hand / ~20m AI)*

## [1.125.1] - 2026-12-13 ([#208](https://github.com/shthed/capygame/pull/208))

- **Zero-Duplication Expandable Tutorials Across Science, Power, Logistics, Rail, Nuclear & Outer Planets:** Migrated Capytorio's Starter, Coal Power, Science (Red through Space Science), Beeport Logistics, Trains & Rail, Nuclear Power, and Penguin World autopilot tutorials onto the shared expandable factory library. Running tutorials in sequence now detects, taps, and expands your existing production bays and Research Lab rows in-place without building duplicate factories, while every individual tutorial remains 100% playable standalone on a fresh map (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~50m AI)*
- **Faster Large-Factory Simulation & Snappier 4x Autopilot Belt Runs:** Accelerated conveyor belt transport lines, electric power grid demand tracking, sleeping inserters and machines, settled rolling trees and ground items, and factory layout planners—cutting tick overhead on large multi-science bases and making 4x fast-forward tutorial belt runs lay straight conveyor lines smoothly at true 4x speed. *(Est. ~2.5d by hand / ~45m AI)*
- **Blueprint Power-Pole Auto-Wiring & Cleaner Coal Power Undo:** Fixed an edge case where pasting a blueprint containing electric poles could leave newly pasted poles unlinked to adjacent poles on the grid, and aligned Coal Power autopilot Undo behavior with the rest of the tutorial suite. *(Est. ~4h by hand / ~15m AI)*

## [1.125.0] - 2026-12-13 ([#207](https://github.com/shthed/capygame/pull/207))

- **Unified Expandable Factory Library for Tutorials:** Introduced Capytorio's shared modular factory library and live supply registry so autopilot tutorials inspect what your factory already produces, tap existing belt and pipe surplus, expand production bays and Research Lab rows in-place along their reserved outward runways, and build new spine bays only when a line does not yet exist—laying the groundwork for running every tutorial in sequence toward a single cohesive, zero-duplication endgame factory (see the [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~45m AI)*
- **Starter Imports Transparency Badge on Outer-Planet Tutorials:** Outer-planet tutorials that grant bootstrap starter items (such as Holmium plates or Concrete on Penguin World) now display a clear **Starter imports granted** badge with an itemized tooltip right inside the Autopilot Director Bar, and undo cleanly clears the indicator if you step back before the grant. *(Est. ~4h by hand / ~15m AI)*
- **Faster Autopilot Routing, Lighter Director Bar Updates & Unified Planet Helpers:** Migrated the remaining belt, pipe, heat-pipe, hero, power-pole, and Penguin World ocean-pipe routers onto the shared zero-allocation priority queue with cycle-safe path guards, added an instant skip for clean factories during fallen-orange belt sweeps, memoized Director Bar snapshot updates, and consolidated shared planetary build, routing, and control helpers across Lava, Zappy, Swamp, and Penguin World tutorials. *(Est. ~2d by hand / ~35m AI)*

## [1.124.6] - 2026-12-13 ([#206](https://github.com/shthed/capygame/pull/206))

- **Accessible Dialogs, Keyboard Focus & Mobile Tap Targets:** Settings, Privacy, Terms, Feedback, and the Capytorio Machine Inspector now behave as proper accessible dialogs with keyboard focus trapping, \`Escape\` dismissal (closing confirmation prompts before the parent dialog and restoring focus cleanly to the button you opened them from), and comfortable 44 px minimum touch targets on mobile close and confirmation buttons; Settings and Genesis Setup also add arrow-key tab navigation that moves focus directly across tabs plus \`Escape\` dismissal and full screen-reader labels on Genesis Setup controls. *(Est. ~1.5d by hand / ~25m AI)*
- **Smoother Sausage Dog Workers & Faster Felled-Log Collisions:** Fixed edge cases where friendly Living Bio-World worker dogs could briefly stall or spawn without a full physics body when switching shifts at full pack capacity, added safeguards against stale background physics frames and invalid coordinates, and moved rolled felled-tree collisions and dog climbing lookups onto fast spatial indexing so bustling meadows stay smooth even with dozens of rolling logs and active packs. *(Est. ~2d by hand / ~30m AI)*
- **Cleaner 3D Memory Teardown & Distant Log Culling:** Switching between Capytorio themes, completing bee construction jobs, or leaving a factory session now releases temporary building materials and shared Bio-World 3D caches cleanly, and distant felled trees outside camera view skip unnecessary graphics updates. *(Est. ~1d by hand / ~20m AI)*
- **Hardened Recipe & Prototype Data Parser & Refreshed Guides:** Expanded Capytorio's built-in data parser to support full Lua string escapes and operator precedence for future mod and prototype compatibility, and brought the [Capytorio Reference](./CAPYTORIO.md) and [Testing & QA Guide](./TESTING.md) fully up to date with the latest save format, Living Bio-World features, and modular architecture. *(Est. ~1d by hand / ~20m AI)*

## [1.124.5] - 2026-12-13 ([#205](https://github.com/shthed/capygame/pull/205))

- **Faster Capytorio HUD Startup & Slice-Isolated Live Controls:** Lazy-loaded the full machine inspector modal into its own on-demand bundle—shrinking the main Capytorio HUD bundle by over 100 KB (40% smaller)—and moved the live hand-crafting queue strip, blueprint cut/copy/paste bar, and Entity Info belt, fluid, and chest sections onto targeted slice subscriptions and memoized panels so active crafting, clipboard drags, and chest transfers stay silky-smooth with minimal UI work. *(Est. ~2d by hand / ~35m AI)*
- **Modular 3D Building Geometry & Alt-Mode Badge Pipeline:** Split Capytorio's 3D mesh builder into focused procedural geometry/texture, Alt-Mode icon badge, and composite building factory modules while keeping every Classic Mechanical and Living Bio-World model, animation, and visual detail 100% identical. *(Est. ~1.5d by hand / ~30m AI)*

## [1.124.4] - 2026-12-13 ([#204](https://github.com/shthed/capygame/pull/204))

- **Modular Railway & Play Controller Architecture:** Split Capytorio's railway network into focused modules for signal-block pathfinding, train schedules & wildcard interrupts, cargo/fluid/artillery wagon handling, and shared track constants, and split the Capytorio play controller into dedicated modules for rail/belt planning, blueprint clipboard & stamp-dragging, autopilot tutorial direction, and Capybara pathfinding & collisions. Gameplay, train schedules, blueprints, and saves remain 100% unchanged while keeping all bundles lean and cycle-free. *(Est. ~2d by hand / ~35m AI)*

## [1.124.3] - 2026-12-13 ([#203](https://github.com/shthed/capygame/pull/203))

- **Modular Capytorio Simulation & Lighter Factory Bundles:** Split Capytorio's core factory simulation engine into dedicated belt-planning, inserter, belt-topology, and production-step modules—shrinking the main simulation bundle by nearly 80 KB (under 380 KB) for faster factory loading while keeping all gameplay, belt speeds, and save files 100% compatible. Also unified inserter hand-pickup freshness blending and underground belt chain-parity checks into shared, zero-allocation helpers so conveyor lines, smart placement previews, and Meadow Sausage Dogs always follow the exact same rules. *(Est. ~2.5d by hand / ~45m AI)*

## [1.124.2] - 2026-12-13 ([#202](https://github.com/shthed/capygame/pull/202))

- **Unified Pathfinding Queues & Conveyor Belt Tier Definitions:** Consolidated five separate A* priority queues across belt routing, hero navigation, Meadow Sausage Dog pathfinding, train routing, and the rail planner onto one shared zero-allocation heap module, and unified all Yellow, Red, Blue, and Turbo conveyor belt tier specs and underground span rules into a single canonical lookup so belt planning, smart drag, blueprints, and upgrades always agree. *(Est. ~1d by hand / ~20m AI)*

## [1.124.1] - 2026-12-13 ([#201](https://github.com/shthed/capygame/pull/201))

- **Zero-Hitch Capytorio HUD & Coalesced UI Updates:** Moved live Capytorio factory snapshots onto a lightweight subscription store so the outer game shell no longer re-renders 10 times per second during active factory play, with targeted subscriptions for the Tech progress pill, Alt-Mode button, and open modals. Rapid back-to-back build, mine, and drag events now coalesce to a single UI refresh per frame and route autosave dirty-flagging cleanly through one sandbox-safe guard. *(Est. ~1.5d by hand / ~25m AI)*
- **Silky Belt Planner Hover & Instant Belt Network Inspection:** Cached Belt Planner route previews across repeated pointer hovers on the same tile, reused pathfinding scratch buffers across drags for zero per-hover memory churn, switched internal machine lookups to instant ID indexing, and stopped moving belt items from invalidating the cached belt network highlight every frame while inspecting active conveyor lines. *(Est. ~1d by hand / ~20m AI)*

## [1.124.0] - 2026-12-13 ([#200](https://github.com/shthed/capygame/pull/200))

- **100% Living Bio-World Coverage — Space Age Planets & Orbital Structures (17 Variants):** Completed Capytorio's Living Bio-World 3D visual theme across all 112 buildings, rails, and vehicles with custom ground-seated models for every outer planet and orbital Space Platform—including the **Magma-Tortoise Basalt Foundry** on Lava World, **Termite-Jaw Recycler**, **Storm-Lotus Electromagnetic Plant**, **Storm-Reed Lightning Rod**, and **Storm-Umbrella Lightning Collector** on Zappy World, **Pitcher-Pod Biochamber**, **Vine-Arm Agricultural Tower**, **Canopy Conservatory Biolab**, and **Royal Meadow Doghouse Sanctuary** on Swamp World, **Frost-Igloo Cryogenic Plant** on Penguin World, plus orbital **Giant Lily-Pad Landing Pads**, **Acorn-Silo Cargo Bays**, **Timber-Arch Unloading Bays**, a **Glass-Domed Orbital Terrarium Space Platform Hub**, **Space-Helmeted Chameleon Asteroid Collectors**, **Beetle-Mandible Space Crushers**, and **Firefly-Plasma Blossom Thrusters**. Every Factorio mechanic stays 100% unchanged and hot-swaps instantly with the Classic Mechanical theme in **Settings -> Theme**. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~5d by hand / ~45m AI)*
- **Living Bio-World Rail Networks, Acorn Artillery Wagon & Drivable Vehicles (10 Variants) + Penguin Mega-Dog Polish:** Extended instant theme-swapping to your entire rail and vehicle fleet—weathered **Cedar-Tie & Burnished-Bronze Meadow Tracks**, **Root-Arch Viaduct Pillars** and **Timber Trestle Ramps**, **Wooden Meadow Whistle-Stop Stations**, color-glowing **Firefly Traffic Toadstool Signals**, an **Acorn-Mortar Rail Artillery Wagon**, a glossy **Giant Beetle Buggy** car, an **Armored Giant Tortoise** tank with a rotating acorn-cannon turret, and a **Bamboo-Legged Leaf-Strider Capytron** riding 8 articulated bamboo legs. Also gave **Penguin World** Turbo Belt Mega-Dogs a sleek tuxedo-black arctic coat with a crimson collar so all icy planet belts match cohesively. *(Est. ~4d by hand / ~35m AI)*

## [1.123.1] - 2026-12-13 ([#199](https://github.com/shthed/capygame/pull/199))

- **Faster Megabase Conveyor Belts & Zero-Stutter Factory Editing:** Upgraded Capytorio's belt simulation so curved conveyor chains reuse their compiled transport buffers without rebuilding from scratch, placing or removing walls, poles, or assemblers skips belt topology rebuilds completely, belt edits only recompile the local connected belt neighborhood instead of the whole map, open-ended belts with item spilling stay on the fast O(1) belt stepper without falling back to per-tile sorting, and clean belt lines skip per-item scans each tick. *(Est. ~2d by hand / ~35m AI)*
- **Smoother Power Grids, Sleeping Machines, Quality Keys & Hero Pathfinding:** Replaced the electric grid's full machine-to-pole scan with a pooled spatial grid for faster power rebuilds on large bases, eliminated per-tick key string allocations for quality-tiered items and perishable containers, removed per-craft closures in assemblers, optimized sleeping machine wake checks so idle electric inserters and buffered machines skip redundant scans, and accelerated long-range Capybara obstacle path smoothing from quadratic to logarithmic line-of-sight search. *(Est. ~1.5d by hand / ~25m AI)*

## [1.123.0] - 2026-12-13 ([#198](https://github.com/shthed/capygame/pull/198))

- **Living Bio-World Oil, Chemistry, Nuclear & Fusion Buildings (11 Variants):** Expanded Capytorio's Living Bio-World theme with custom ground-seated 3D organic models across oil refining, chemical processing, and thermal/atomic energy—including a nodding **Timber Siphon Pumpjack**, **Alchemist Still-Gourd Oil Refinery**, **Mushroom-Cauldron Chemical Plant**, **Whirling Nautilus Centrifuge**, **Pitcher-Plant Inline Pump**, **Ancient Heartwood Nuclear Reactor**, **Hot-Spring Moss Heat Exchanger**, **Volcanic Compost Heating Tower**, **Glowing Amber Ember-Root Heat Pipes** that brighten smoothly with temperature, **Starlight Lotus Fusion Reactor**, and **Bioluminescent Jellyfish Fusion Generator**. Every Factorio mechanic, footprint, and thermal/fluid network rule stays 100% identical, and you can still swap instantly between Living Bio-World and Classic Mechanical themes in **Settings -> Theme**. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~4d by hand / ~35m AI)*
- **Living Bio-World Heavy Defense, Owl Radar & Mycelium Logic-Stone Circuits (16 Variants):** Added organic 3D models for every remaining fortification, heavy turret, and circuit building—seamless **Living Briar & Mossy Cobble Walls**, retracting **Birch Vine Gates**, camouflaged **Puffball Land Mines**, **Pinecone-Mortar Rocket Turrets**, **Storm-Orchid Tesla Turrets**, **Giant Acorn-Catapult Artillery Turrets**, **Crystal-Beetle Railgun Turrets**, **Perched Owl Lookout Radars**, **Root-Bridge Power Switches**, **Hanging Firefly Lanterns**, **Morning-Glory Horn Speakers**, **Bark-Frame Display Signposts**, and a unified **Mycelium Logic-Stone** family for all four combinators (**Constant**, **Arithmetic**, **Decider**, and **Selector**) sharing carved mossy river-slate desks, copper-vine signal buds, and color-coded glowing firefly glyphs. *(Est. ~4d by hand / ~35m AI)*

## [1.122.3] - 2026-12-13 ([#197](https://github.com/shthed/capygame/pull/197))

- **True Factorio-Parity Power Switches & Persistent Copper Wires:** Upgraded electric grids so copper wires connect once when placing electric poles (up to 5 nearby poles) and persist cleanly across reloads—manually cutting a copper wire now stays cut instead of snapping back on the next tick. Power Switches now model separate left and right copper terminals that bridge only when the switch is closed and never auto-wire across an open breaker, so nearby poles just 2–4 tiles apart stay completely isolated until you close the switch. *(Est. ~2d by hand / ~35m AI)*
- **Accurate Blueprint Underground Pairing, Quality Filters & Import Hardening:** Blueprint captures and factory exports now save explicit underground belt input/output roles (and pair legacy strings by spatial order so shuffled underground belts never cross-pair), splitter and inserter quality filters now persist on pasted machines, survive save/reload, and filter by quality tier at runtime, versionless Factorio 2.0 blueprint JSONs now detect 16-way directions accurately, and deeply nested blueprint books or oversized raw JSON strings (> 4 MB) fail gracefully with clear messages. *(Est. ~1.5d by hand / ~30m AI)*
- **Fair Rail Block Reservations & Clean Red-Signal Stops:** Upgraded train signaling so active braking reservations persist across ticks and trains update in rotating round-robin order—eliminating array-order starvation at busy merges. Alternate-route probes no longer leak partial reservations when blocked, and trains stopping at red signals zero their speed cleanly instead of retaining phantom velocity. *(Est. ~1d by hand / ~20m AI)*

## [1.122.2] - 2026-12-13 ([#196](https://github.com/shthed/capygame/pull/196))

- **Safer Belt Planner Replacement & Full Dual-Lane Underground Routing:** Fixed an issue where the Belt Planner's **Replace Existing** mode could accidentally step onto and demolish an adjacent parallel bus lane—replacement now strictly follows the connected belt chain between your endpoints. Underground routes planned by the Belt Planner also now enter underground hoods straight-on instead of turning directly into an entrance, preserving full dual-lane throughput, with cleaner optimal pathfinding alongside existing buses. *(Est. ~1.5d by hand / ~25m AI)*
- **Unified Belt Highlighting, Smarter Underground Drag Safety & Undo:** Unified belt, underground hood, and splitter feed rules across the live factory simulation and belt network highlighter so closed underground rear bulkheads and opposing hoods or splitters are never misreported as connected. Smart-drag obstacle jumps and underground belt drags now check for collinear same-tier underground pairs before placing so existing tunnels are never hijacked, and every underground alignment adjustment records cleanly in your Undo history. *(Est. ~1d by hand / ~20m AI)*
- **Fluid Pipe Trace Protection:** Unified the empty-pipe volume threshold across fluid-mixing checks and network rebuilds so a negligible trace of another fluid in an almost-empty pipe can never wipe out a full connected pipe network when merging pipes. *(Est. ~4h by hand / ~10m AI)*

## [1.122.1] - 2026-12-13 ([#195](https://github.com/shthed/capygame/pull/195))

- **Accurate Spoilage & Pup Hatching Everywhere:** Fixed several spoilage edge cases across Swamp World and Bio-World factories—perishable items held in stalled electric or burner inserter claws now continue spoiling instead of staying frozen, stacked Sausage Pups and Swamp Pups hatching on belts, in chests, in machines, or mid-flight with logistic bots now hatch every pup in the stack (up to a safe per-event limit, converting any excess cleanly to spoilage rather than vanishing), downsizing a chest now preserves the exact freshness of overflow items refunded to your pocket, and demolished machine spoilage records are pruned cleanly from saves. *(Est. ~1.5d by hand / ~25m AI)*
- **Zero-Loss Recycler Overflow & Smarter Factory Wakeups:** Recyclers whose 12-slot output buffer fills mid-cycle now hold any remaining salvage safely in a persistent overflow queue and pause until space opens—eliminating silent item loss when recycling multi-output or quality-upgraded gear, even across save/reload. Also fixed two subtle simulation cache bugs so split conveyor lines wake immediately without delay and mining drills automatically clear their depleted status when ore deposits are refreshed or changed. *(Est. ~1d by hand / ~25m AI)*

## [1.122.0] - 2026-12-13 ([#194](https://github.com/shthed/capygame/pull/194))

- **Deterministic Factory Simulation & Upgraded Capytorio Save Format (v2):** Upgraded Capytorio's factory simulation so quality upgrades, productivity bonuses, mining drill depletion, and probabilistic recipes run from a persisted per-planet random sequence with exact mid-craft progress and consistent machine update order across reloads. Because this clean v2 save format adds first-class per-planet time, crafting progress, and deterministic simulation state, older v1 Capytorio factory saves start fresh while your Infinite Zoom, Forest Games, and Settings progress remain intact. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~35m AI)*
- **Independent Day/Night Cycles Across Background Planets:** Fixed an issue where off-world planets running in the background could copy your active planet's time of day or stay frozen at a single sun level. Every planet in the CapySol system now advances its own authentic solar cycle independently whether you are on another world or aboard an orbital Space Platform. *(Est. ~1d by hand / ~20m AI)*
- **Clean Bee-Hum Audio Exit, Circuit Tutorial Recipes & Graphics Cleanup:** Fixed an issue where the Living Bio-World bee-hum could keep playing after leaving Capytorio for Forest Games or Infinite Zoom, enabled circuit-controlled assemblers placed by autopilot tutorials to switch recipes cleanly without unlocking technologies, and closed a small graphics memory leak when recycling Power Switches and Programmable Speakers. *(Est. ~6h by hand / ~15m AI)*

## [1.121.0] - 2026-12-12

- **Intelligent Non-Clipping Capytron Leg Stepping:** Upgraded the 8-legged **Capytron** mech walker so every leg inspects nearby terrain and factory footprints before choosing where to plant each foot—stepping cleanly onto open ground around assemblers, belts, poles, and obstacles instead of passing or clipping through buildings as you stride across your base. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~45m AI)*
- **Frictionless Capytorio Tutorials, Minimisable Guide & UFO Planet Flights:** Every Capytorio autopilot tutorial can now build all of its machines and recipes freely right away—without requiring pocket inventory, locking behind unresearched technologies, or altering your tech tree. Added a **Minimise** toggle to the live Tutorial Director Bar so it collapses into a compact pill on phones and small screens while continuing to run, grouped Capypedia's Tutorials cleanly by category, and upgraded remote-planet tutorials so launching an off-world guide from **Capys World** walks your Capybara straight to the **UFO** and flies you to the destination planet before starting (or begins building immediately if you are already there). See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~3d by hand / ~1.5h AI)*
- **Reliable Long-Range Chemical & Oil Autopilot:** Fixed an issue where the **Chemical & Oil** tutorial could report that no Crude Oil was found on the default map seed (\`421337\`) or sparser Rail World maps once the starter factory shifted the build center past 480 tiles. Oil search now expands progressively up to 2,400 tiles, automatically skips isolated lake-island wells that cannot connect back to the mainland, and scales long-range Big Electric Pole, pipe, coal, and belt routing cleanly across distant oilfields—backed by new multi-seed default-map and Rail World verification tests. See [Testing & QA](./TESTING.md) for details. *(Est. ~1.5d by hand / ~40m AI)*
- **Build Toolchain & Loading Sync:** Brought our dependency records in line with the latest build tools and tidied how tutorial data is bundled, so automated checks and releases run cleanly and the game keeps loading quickly. *(Est. ~2h by hand / ~15m AI)*

## [1.120.0] - 2026-12-10 ([#192](https://github.com/shthed/capygame/pull/192))

- **All 4 Space Age Planet Autopilot Tutorials (Lava, Zappy, Swamp & Penguin Worlds):** Launch dedicated, interactive autopilot guides right from Capypedia (\`? Help\`) for every outer planet in the CapySol system—complete with planet-specific live Director Bar telemetry, Pause/Speed (\`0.1x\`--\`4x\`), atomic step Undo, and Take Over anytime. Watch your Capybara build a 400% solar and Acid Neutralisation Foundry outpost forging **Metallurgic Science Packs** on **Lava World**; shield a lightning-harvesting Scrap Recycling and Accumulator island crafting **Electromagnetic Science Packs** on **Zappy World**; balance fertile Yuzu/Lotus Agricultural Towers, nutrient-fueled Biochambers, Heating Tower spoilage purges, and Swamp Pup breeding for fresh **Agricultural Science Packs** on **Swamp World**; and pave 2-step Ice Platform + Concrete ocean bridges warmed by an orthogonal Heat-Pipe thaw lattice, Fusion power, and a closed Fluoroketone cooling loop crafting **Cryogenic Science Packs** on **Penguin World**. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~10d by hand / ~4h AI)*
- **Space Age Planetary Physics, Thermal, Recycling & Space-Route Fixes:** Fixed several underlying planetary simulation edge cases discovered while live-testing all four outer worlds—planetary solar panels and equipment grids now accurately scale to each planet's true solar intensity (\`400%\` on Lava World down to \`1%\` on Penguin World), Heating Towers now burn organic and carbon fuels (\`Spoilage\`, \`Lotus Jelly\`, and \`Carbon\`) reliably, Recyclers now trigger \`Holmium Processing\` tech unlocks and clear idle \`Full\` inspect warnings properly, Biochambers keep nutrient fuel separate from crafting ingredients while inserters purge spoiled inputs cleanly, Fusion Reactors report true power demand and satisfaction cleanly, Offshore Pumps can now be placed directly onto bare Ice Platforms, and Heat Pipe thermal networks stay numerically stable at high simulation speeds. Also added automated multi-stop route scheduling support for interplanetary Space Platforms. *(Est. ~3d by hand / ~1.5h AI)*
- **Leaner Lazy Planet Bundles & Faster Verification:** Split every planet tutorial into its own on-demand bundle so cold-boot download size stays untouched, throttled repetitive factory-status scans inside planet autopilot runners for smoother frame pacing, and added fast plus multi-seed planetary simulation suites aligned with our automated test budgets. See [Testing & QA](./TESTING.md) for details. *(Est. ~1.5d by hand / ~30m AI)*

## [1.119.0] - 2026-12-10 ([#191](https://github.com/shthed/capygame/pull/191))

- **Multi-Planet Living Bio-World Crews (All 5 Planets & Orbital Space Platforms):** Your Living Bio-World workers now adapt to every world across the Capytorio solar system. Build with glowing magma-furred volcanic crews on **Lava World**, bioluminescent moss-coated crews on **Swamp World** (who happily snack on native **Yuzu Melons**), lightning-charged cobalt crews on **Zappy World**, waddling tuxedo **Penguin** workshop and belt crews on **Penguin World**, and full **Space-Helmeted EVA** dogs, belts, and orbiting bees aboard **Space Platforms**. Also fixed an off-world shift deadlock so enabling **Dog Work Shifts** on Capys World never stalls factories on other planets, and preserved your Bio-World settings automatically when traveling between worlds. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~3d by hand / ~35m AI)*
- **Interactive 4-Phase Living Bio-World Autopilot Tutorial:** Launch the brand-new **Living Bio-World (Autopilot)** guide right from Capypedia (\`? Help\`) to watch your Capybara showcase the entire biological ecosystem live on your map—four **Starter Companion Bees** physically assemble a Bio Workshop, your Capybara leashes and assigns a bandana-wearing dog from the **Friendly Meadow Kennel** to craft Iron Gears, **Forager Bees** pollinate blooming citrus trees into fallen oranges and golden **Honey** at a powered Beehive Beeport, and a second bandana dog tethers onto an **Uncommon Electric Mining Drill** to ripple-deliver ore onto a standing **Sausage-Dog Belt**—complete with live phase telemetry, Pause/Speed/Undo controls, and Take Over anytime. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2.5d by hand / ~30m AI)*

## [1.118.0] - 2026-12-10 ([#190](https://github.com/shthed/capygame/pull/190))

- **Compost Geyser Boilers, Puffball Steam Power & Shoreline Waterwheel Pumps:** Living Bio-World now brings your entire steam and water grid to life right on bare grass. **Compost Geyser Boilers** glow warmly from buried mulch hearths, **Puffball Steam Engines** and multi-cap **Puffball Steam Turbines** spin wooden waterwheels and spore rotors as power demand rises, and **Frog & Beaver Shoreline Pumps** scoop water with spinning shoreline paddles (and stay cleanly clear of mining dog overlays). See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~22m AI)*
- **Living Vine Fluid Pipes, Root-Arch Burrows & Botanical Dew-Gourd Tanks:** Fluid pipes in Living Bio-World transform into hollow leaf-budded **Living Vines** joined at gnarled root knots with glowing translucent sap-dewdrop windows that tint live to water, steam, crude oil, and every Space Age fluid. Pair them with **Mossy Root-Arch Vine Burrows** for underground runs and ribbed **Botanical Dew-Gourd Cisterns** for storage, with instant switching back to Classic steel pipes anytime in Settings. *(Est. ~1.5d by hand / ~18m AI)*
- **Botanical Boop Turrets, Giant Glowing Dandelion Rocket Silo & Reactive Solar/Firefly Power:** Defend your meadow with three aiming floral turrets—**Snapdragon Pollen-Pod Turrets**, **Dewdrop Prism-Flower Laser Turrets**, and **Chamomile Mist-Sprayer Turrets**—and launch into space from a **Giant Glowing Dandelion Rocket Silo** whose luminous seedhead rises as rocket parts complete before soaring skyward. **Heliotrope Sunflowers** now tilt dynamically from midday sun to dusk while staying fully GPU-batched, and **Firefly Mason Jar Accumulators** brighten and dim smoothly with stored charge. *(Est. ~2.5d by hand / ~25m AI)*
- **Giant Caterpillar / Sled-Dog Trains & Translucent Honeypot-Ant Fluid Wagons:** Rail networks in Living Bio-World swap seamlessly into organic rolling stock—**Giant Caterpillar / Sled-Dog Express Locomotives**, **Woven Timber & Acorn Cargo Wagons**, and **Translucent Honeypot-Ant Fluid Wagons** whose glowing glass-like abdomen bulbs tint dynamically to whatever fluid is onboard. *(Est. ~2d by hand / ~20m AI)*
- **Procedural Living Bio-World Soundscape:** Added a cozy, distance-attenuated Web Audio soundscape crafted exclusively for Living Bio-World—warm marimba pollen chimes when construction bees finish a building, gentle tongue slurps when nearby Frog Inserters grab items, brass leash clips, cheerful double barks for belly-rubs and workshop assignments, juicy orange crunches, sleepy yawns when tired dogs head back to the Kennel, pentatonic mycelium shimmers when placing mushroom power poles or beacons, and a soft ambient bee hum when hive bees are flying overhead. *(Est. ~2d by hand / ~20m AI)*

## [1.117.3] - 2026-12-10 ([#189](https://github.com/shthed/capygame/pull/189))

- **Stronger world-gen, autopilot & release-pipeline verification:** Expanded automated checks across all four map quadrants and outer cliff bands, tightened Science autopilot assertions to verify powered Labs and continuous Red Science delivery after Green Science expansion, added versioned checkpoint validation and sharding contract guards so test titles never drift silently, and upgraded the CI build cache action to the latest Node 24 runtime. See [Testing & QA](./TESTING.md) for details. *(Est. ~4h by hand / ~15m AI)*

## [1.117.2] - 2026-12-10 ([#188](https://github.com/shthed/capygame/pull/188))

- **Faster automated releases & zero slow fast-suite checks:** Upgraded CapyGame's continuous integration pipeline with shared build and type-checking caches plus parallel bundle, Play Store preflight, and offline PWA verification, and split multi-seed Space Science regression checks for parallel execution so every update builds, verifies, and publishes faster with full test coverage. See [Testing & QA](./TESTING.md) for details. *(Est. ~4h by hand / ~15m AI)*

## [1.117.1] - 2026-12-10 ([#186](https://github.com/shthed/capygame/pull/186))

- **Reliable focused Red & Green Science autopilot builds:** Fixed several routing and verification issues when running the standalone **Red Science** and **Green Science** autopilot tutorials along the dual-sided Science Spine. Copper, Iron Gear, Belt, and Inserter half-belt T-mergers now connect flush with zero 1-tile belt gaps, stay clear of adjacent bay output lanes, and reserve their entry aprons so plate taps never cut across Lab feed lines—ensuring Red and Green Science packs flow directly into your Labs and complete promptly without waiting on unbuilt stages. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~1d by hand / ~25m AI)*
- **Eliminated autopilot fallen-orange belt ping-pong loops:** Fixed a bug where the Capybara autopilot could abandon active factory construction and pace back and forth for over a minute chasing a single fallen orange riding a distant moving belt across the map. Autopilot now tracks moving oranges smoothly along adjacent belts within the active build zone, applies a brief cooldown after clearing, and saves full-factory orange sweeps for idle Lab verification phases. *(Est. ~4h by hand / ~15m AI)*
- **Faster automated test verification & checkpoint sharing:** Deduplicated slow unit tests by aligning procedural cliff checks with cached map chunks, splitting multi-seed Space Science regressions for parallel workers, and adding checkpoint-affinity sharding for Science tutorial stages so regressions are caught faster with zero reduction in test coverage. See [Testing & QA](./TESTING.md) for details. *(Est. ~1d by hand / ~20m AI)*

## [1.117.0] - 2026-12-10 ([#185](https://github.com/shthed/capygame/pull/185))

- **Bare-grass standing Sausage-Dog Belts with smooth 90-degree bent corners:** Transport belts in Living Bio-World now stand directly on the meadow grass with mechanical tracks completely hidden—two side-by-side wild-identical Sausage Dogs stand on short dachshund legs and paws with expressive heads, floppy ears, colorful collars, and wagging tails while ore and plates ride centered right on top of their backs. Both twin-lane Sausage-Dog Belts and chunky dual-lane **Mega-Sausage-Dog** Turbo/Legendary belts now bend smoothly around every 90-degree corner with planted corner paws, seamless dorsal ripples around the turn, automatic T-merge straightening, and continuous bridging through Splitters and Underground Tunnels. See [Capytorio Reference](./CAPYTORIO.md) for the complete guide. *(Est. ~2d by hand / ~25m AI)*
- **Stretched wild-identical Tethered Sausage-Dog Miners:** Burner, Electric, and Big Mining Drills in Living Bio-World now sit directly on bare grass as rocky ore pits (with a warm crackling campfire on Burner drills) staffed by stretched wild-identical Sausage Dogs hitched between twin mushroom-cap timber posts—watch real 3D ore chunks travel in ripples up each mining dog's back and step straight onto adjacent Sausage-Dog Belts. *(Est. ~1d by hand / ~18m AI)*
- **Botanical Labs, Heliotrope Sunflowers, Firefly Mason Jars, Timber Dog-Gate Splitters & Mole-Burrow Tunnels:** Five more core factory buildings now have cozy ground-seated Living Bio-World 3D designs with zero flat concrete slabs—**Treehouse Botanical Conservatory Labs** with sunlit glass domes and orbiting gyro rings, **Heliotrope Sunflower** solar panels, glowing **Firefly Mason Jar** accumulators, open **Rustic Timber Dog-Gate Splitters** that Sausage Dogs walk right through, and **Earthy Mole-Burrow Underground Belts** for seamless subterranean turns. *(Est. ~2d by hand / ~20m AI)*

## [1.116.4] - 2026-12-10 ([#184](https://github.com/shthed/capygame/pull/184))

- **Reliable Red & Green Science autopilot production:** Fixed a bug where the Science & Labs autopilot skipped building dedicated Iron Gear, Transport Belt, Inserter, and Electronic Circuit feeder bays when a Starter Mall was already on the map, leaving new Red and Green Science assemblers waiting on ingredients. Science builds now wire up their own dedicated supply lines so packs flow straight into your Labs across all stages. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~4h by hand / ~15m AI)*
- **Calmer fallen trees, rolling oranges & snappier big factories:** Fixed a physics quirk at fast simulation speeds where chopped trees and dropped oranges could keep micro-bouncing indefinitely instead of coming to rest, and made placing new machines, routing underground belts, checking spoilage, and syncing newly placed fluid machines (like Fusion generators) much lighter so large late-game factories stay smooth and responsive. *(Est. ~2d by hand / ~25m AI)*
- **Faster automated verification with per-test time guards:** Upgraded the automated test runner with cross-suite multi-core sharding, shared tutorial checkpoints, per-test time limits, and automatic slow-test review reporting so regressions and stalled builds are caught rapidly before release. See [Testing & QA](./TESTING.md) for details. *(Est. ~1d by hand / ~20m AI)*

## [1.116.3] - 2026-12-10 ([#183](https://github.com/shthed/capygame/pull/183))

- **Leaner game bundles & dramatically faster release builds:** Upgraded CapyGame's build pipeline to a next-generation native bundler and trimmed redundant icon and background-worker packaging so game downloads stay lean and every update builds and publishes up to 6x faster with zero changes to your saves or controls. *(Est. ~1d by hand / ~15m AI)*

## [1.116.2] - 2026-12-10 ([#182](https://github.com/shthed/capygame/pull/182))

- **Smoother Autopilot Tutorial positioning around large buildings:** Fixed an edge case where your Capybara could pace back and forth beside even-sized buildings like Substations during the Smart Starter Factory tutorial instead of placing them right away. Autopilot now measures arrival from each building's exact center and never resets stuck recovery during short detours. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~3h by hand / ~10m AI)*
- **More reliable offline play & leaner factory bundles:** Guarded optional micro-scale forest dioramas so launching offline never triggers background load errors when a scenic layer hasn't been cached yet, and split smart belt and pipe drag controls into a separate module to keep Capytorio's core simulation bundles fast and well within mobile loading budgets. *(Est. ~4h by hand / ~12m AI)*

## [1.116.1] - 2026-12-10 ([#181](https://github.com/shthed/capygame/pull/181))

- **Cleaner collapsible sections in Capypedia PR previews:** Pull request preview guides inside Capypedia now render expandable disclosure sections (such as Modified Files and readiness checklists) as neat click-to-expand panels instead of raw markup, keeping the Human Testing checklist focused and easier to scan. *(Est. ~2h by hand / ~8m AI)*

## [1.116.0] - 2026-12-10 ([#180](https://github.com/shthed/capygame/pull/180))

- **Silky-smooth panning across huge factories & forests:** Trees, ore patches, and ground props now stream cleanly in cached map sectors across a few frames as you pan and zoom instead of freezing the camera during large view jumps, while fluid pipes, heat pipes, and copper power wires only rebuild when your layout or fill levels actually change. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~20m AI)*
- **Mega-scale belt engine & wide-zoom lane ribbons:** Upgraded straight transport belts to a Factorio-style gap-encoded simulation that handles thousands of backed-up or streaming items effortlessly while keeping existing saves, inserters, splitters, freshness, quality, and circuit stops 100% compatible. Straight belt items now glide smoothly directly on your graphics card, and zooming far out swaps tiny individual items for clean color-coded lane ribbons so massive factories stay silky at wide overview altitudes. *(Est. ~4d by hand / ~35m AI)*
- **Grounded machine contact shadows & selective active glow:** Every Capytorio machine now casts a soft, always-on contact shadow under its base—dramatically grounding assemblers, furnaces, chests, poles, and inserters even on Performance presets with full shadows turned off. Active furnace hearths, science lab cores, status lamps, and beacons now emit tuned luminous highlights that glow crisply without washing out daylight terrain. *(Est. ~1d by hand / ~15m AI)*
- **Smart Auto-Opt visual upgrades when your GPU has headroom:** When **Auto GPU Optimizer** is enabled and your frame rate is cruising smoothly with extra headroom, CapyGame now automatically steps visual clarity up for you—sharpening render resolution toward full 1.0x, unlocking crisp edge smoothing and subtle machine glow, and on capable desktop GPUs unlocking soft directional shadows—while stepping back smoothly if factory load climbs. Turning Auto-Opt off keeps your chosen graphics preset strictly locked. *(Est. ~2d by hand / ~20m AI)*

## [1.115.0] - 2026-12-10 ([#178](https://github.com/shthed/capygame/pull/178))

- **Living Bio-World default theme & dedicated Theme settings tab:** Capytorio now welcomes you into a sunlit, living biological factory by default while keeping every classic mechanical machine and copper wire intact as a live-switchable **Classic Mechanical** theme pack in its own dedicated **Settings -> Theme** tab. Mix and match freely with six independent gameplay toggles—**Dog Work Shifts, Feeding & Breaks** (OFF by default so you can test working factories freely, automatically staffing working dogs into every existing building when enabled), Honey Fuel, Dog Leash Mining, Ripple Ore Physics, Deep-Dig Quality Ore, and Bee Construction—or pick one-click **Relaxed Bio**, **Full Living Bio**, and **Classic Rules** presets anytime. See [Capytorio Reference](./CAPYTORIO.md) for the complete guide. *(Est. ~2d by hand / ~20m AI)*
- **Mushroom Mycelium power & Spore Beacons:** Overhead power poles and copper wires give way in Living Bio-World to four tiers of glowing **Mycelium Mushrooms** and **Spore-Broadcast Mushroom Beacons** linked by pulsing subterranean mycelium hyphae veins (lighting up into a bright root web while placing power). Higher-Quality mushrooms physically grow larger and expand both supply area and underground reach. *(Est. ~2d by hand / ~20m AI)*
- **Ground-seated living workshops, molten plate-mould smelters, Frog inserters & Giant Snail chests:** Workbenches, smelters, beehives, and hitching posts sit directly on the green meadow grass with zero flat slabs. Wild-identical working **Meadow Sausage Dogs** sit in front of every workbench and smelter—physically picking items from piled Input Buffer Stacks, crafting on the wooden bench or feeding raw ore into the smelter as glowing liquid molten ore pours into open-top **square plate moulds** and cools into gleaming metal plates, then stacking outputs into the Output Buffer Stack—alongside **Frog, Chameleon, and Bullfrog Inserters** and **Giant Spiral-Shell Snail** storage and logistic chests. *(Est. ~3d by hand / ~25m AI)*
- **Beehive Beeports, Flower Pollination, Honey Fuel & Queen Bees:** Beeports become tiered golden **Beehives** that scale in size, bee housing, and honey capacity with Quality. Idle Forager Bees visit flowering fruit trees to gather nectar (triggering natural ripe fruit drops and **Meadow Harmony** bonuses near blooming orchards and mushrooms), brew it into **Honey** to fuel faster flights (falling back to a gentle limp speed at zero honey so factories never deadlock), and use **Royal Jelly** to breed physically larger crowned **Quality Queen Bees** that fly faster, haul bigger stacks, and build dramatically quicker. *(Est. ~3d by hand / ~25m AI)*
- **Universal Bee Construction with 4 Starter Companion Bees:** Every building you place—from early wooden chests to rocket silos—spawns a translucent ghost assembled piece-by-piece from the ground up with warm pollen weld sparks by four cheerful **Starter Companion Bees** orbiting your Capybara from minute one, plus hive Worker and Queen Bees as your colony expands. *(Est. ~2d by hand / ~20m AI)*
- **Symbiotic Dog Workforce, Unlimited-Length Dogs & Bee Herding:** A welcoming **Starter Friendly Meadow Kennel** near your landing site houses rested, bandana-wearing tamed Meadow Sausage Dogs that never raid your belts and are immune to turret fire. Walk dogs on a physical rope leash using the desktop/mobile action pill (\`[F]\`), feed fallen fruit with **no maximum length cap** so longer dogs work dramatically longer shifts (with extra tail length coiling cozily beside workshops), give **Orange**, **Honey**, or **Royal Jelly Biscuit** treats or **\`[Space]\` Belly-Rubs** to recharge stamina mid-shift, and let hive **Herding Bees** airlift rested or wild dogs back to vacant stations (teaming up in 2-bee and 3-bee squads for giant mega-dogs). *(Est. ~3d by hand / ~30m AI)*
- **Tethered Sausage-Dog Miners, Dorsal Ripple Ore & Sausage-Dog Belts:** Hitch a Sausage Dog to a mine rim to watch it stretch down into the ore patch while freshly eaten ore chunks ride physically in traveling waves down its back—occasionally slipping and bouncing off to the side until the dog swings back to eat them! The deeper a dog digs, the richer the ore it unearths, unlocking up to **Legendary** quality ore directly. Standard belts now run as readable **Twin-Lane Sausage Dogs**, while **Turbo** and **Legendary** belts upgrade into a giant **Mega-Sausage-Dog** carrying both lanes at once. *(Est. ~3d by hand / ~30m AI)*

## [1.114.0] - 2026-12-10 ([#179](https://github.com/shthed/capygame/pull/179))

- **Beeport Logistics Network autopilot tutorial:** Launch **Beeport Logistics Network (Autopilot)** from the Capypedia Tutorials menu to watch your Capybara find open ground clear of ore patches and existing factories, power a 4x4 Beeport hub, place Passive Provider, Active Provider, Storage, Buffer, and Requester chests inside its 50x50 logistic zone, deploy Forager and Worker Bees, and automate live item deliveries without belts—safely adopting your existing Beeport if re-run. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~1d by hand / ~15m AI)*
- **Trains & 16-Direction Rail autopilot tutorial:** Launch **Trains & 16-Direction Rail (Autopilot)** to build a smooth one-way closed loop across dry, cliff-free ground with named **Ore Load** and **Ore Unload** stops, multi-block Rail Signals, powered loading, unloading, and refueling stations aligned to the parked Cargo Wagon, and a coupled Locomotive + Cargo Wagon running a live 2-stop automatic ore shuttle. *(Est. ~2d by hand / ~20m AI)*
- **Nuclear Power Plant autopilot tutorial:** Launch **Nuclear Power Plant (Autopilot)** to watch your Capybara tap shoreline cooling water, align twin 5x5 Nuclear Reactors strictly flush for the +100% neighbor bonus (160 MW thermal), wire a short Heat Pipe bus into 500°C Heat Exchangers and directly coupled Steam Turbines (generating over 5 MW of clean 500°C steam power with zero water/steam mixing), and set up Uranium Processing, Uranium Fuel Cell assembly, and automated spent-cell extraction so reactors never stall full. *(Est. ~2d by hand / ~20m AI)*
- **Live Systems HUD telemetry & technology gates:** The Autopilot HUD bar now shows dedicated live counters for Beeport Logistics (Beeports, Foragers, Workers, Delivered), Trains & Rail (Rails, Blocks, Trains, Unloaded), and Nuclear Power (Reactors, Neighbor Bonus, Temperature, Megawatts) alongside clickable **Queue Prereqs** research prompts whenever survival technology unlocks are required. *(Est. ~4h by hand / ~10m AI)*
- **Flying bees, nuclear heat & multi-planet scanning reliability fixes:** Fixed an issue where saving while Forager or Worker Bees were mid-flight could lose active bees on reload, ensured demolishing or undoing a Beeport cleanly clears active bot assignments, synced thermal heat networks immediately on save reload and paused undo/redo so restored reactors retain 500°C warmth and neighbor bonuses with zero ghost heat nodes, guarded rail placement cleanly while the railway subsystem is loading, and fixed multi-planet ore scanning so switching between planets on the same seed refreshes ore detection and treats Sulfuric Acid, Lithium Brine, and Fluorine vents consistently with Crude Oil. *(Est. ~6h by hand / ~12m AI)*

## [1.113.0] - 2026-12-10 ([#177](https://github.com/shthed/capygame/pull/177))

- **Production (Purple) & Utility (Yellow) Science autopilot tutorials:** Launch **Production (Purple) Science** and **Utility (Yellow) Science** directly from the Capypedia Tutorials menu. The autopilot extends your dual-sided corridor spine with 1:1 direct-insertion Rails, Electric Furnaces, and Productivity Modules for Purple Science, plus a strictly separated, non-mixing Lubricant and Sulfuric Acid chemical complex feeding Batteries, Electric Engines, Processing Units, Low Density Structures, and Bee Frames for Yellow Science—adopting existing factory lines and keeping every ore patch clear for miners. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~20m AI)*
- **Space (White) Science, Rocket Silo & Orbital Space Platform autopilot:** Launch **Space (White) Science & Rocket Silo** to watch your Capybara automate Rocket Fuel, construct a powered 9x9 Rocket Silo and 8x8 Cargo Landing Pad with an Unloading Bay, launch your first Space Platform Starter Pack into orbit, expand conductive orbital foundation with 300% Solar Panels, three Asteroid Collectors feeding a shared closed chunk belt loop across all three Crushers, and an Electric Furnace, and drop-pod zero-gravity Space Science straight onto your surface Lab belt (watch orbit live anytime via **Remote View (\`M\`)**). *(Est. ~2d by hand / ~25m AI)*
- **Live science telemetry & research gates across all focused tutorials:** Fixed the Autopilot HUD bar so every individual Science tutorial (**Red**, **Green**, **Military**, **Blue**, **Purple**, **Yellow**, and **Space**) now displays live lab pack counters across all seven science packs alongside clickable **Queue Prereqs** research prompts that automatically walk prerequisite technology trees whenever a stage waits on a technology unlock. *(Est. ~3h by hand / ~8m AI)*
- **Custom map seed preserved on Space Platform launch:** Fixed a bug where launching your first Space Platform Starter Pack or initializing a secondary surface on a custom map seed could reset terrain and ore generation back to the default seed on your home planet. *(Est. ~2h by hand / ~6m AI)*

## [1.112.1] - 2026-12-10 ([#176](https://github.com/shthed/capygame/pull/176))

- **Locked 60 FPS & 60 UPS on massive Capytorio factories:** Overhauled how large factories render and simulate so 2,000-machine megabases with thousands of belt items run smoothly at full 60 FPS and 60 UPS with zero visual downgrades. Stationary views now skip redundant static GPU buffer uploads while keeping animated inserter arms, spinning gears, furnace flames, and moving belt items completely fluid. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~25m AI)*
- **Faster panning & wide-area visibility culling:** Machines and belts are now indexed into 16x16 spatial map chunks so off-screen factory sectors are skipped in one quick check per chunk, empty flat belts bypass extra curve checks, and Alt-Mode inserter drop arrows only refresh when your factory layout or view changes. *(Est. ~1d by hand / ~15m AI)*
- **Leaner power, belt & freshness simulation:** Eliminated repeated full-factory scans across electric grids, boilers, generators, beacons, and item-transfer wakeups, and spread idle freshness checks cleanly across frames when no perishable items are active—slashing simulation overhead by over 4x while preserving exact spoilage timing the moment perishables enter your base. *(Est. ~1d by hand / ~15m AI)*

## [1.112.0] - 2026-12-09 ([#174](https://github.com/shthed/capygame/pull/174))

- **Smarter, cleaner Capytorio tutorial factory layouts:** Autopilot science tutorials now arrange your factory cleanly along both sides of a slim central corridor rather than scattering disconnected islands across the map. Production lines stay flush-aligned at the corridor edge and expand cleanly outward on both sides, placing each supplier close to what it feeds (such as shared Iron Gears across the corridor from Red Science and Belt/Inserter lines, and direct-insertion 3:2 Copper Cable to Electronic Circuit rows right below Inserters) with automatic half-belt merging, reused corridor tracks, and straight underground crossings. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~2d by hand / ~25m AI)*
- **Seed-adaptive orientation, ore protection & existing-factory adoption:** The layout planner chooses whichever open direction best fits your map seed with zero compass bias, skews or bends around lakes and cliffs, never builds over ore patches (leaving full room around every patch for future miners), and adopts existing player-built or earlier-stage rows automatically without duplicating what you already built. Research Lab arrays now carry all 8 science pack lanes (Red+Green, Purple+Yellow, Military, and Blue+Space) inside the same compact 9-tile expandable row. *(Est. ~1d by hand / ~15m AI)*
- **Separate autopilot tutorials for Starter and each Science pack:** The Tutorials menu now lets you launch **Starter Factory (Mining, Smelting & Mall)**, **Coal Power Plant**, **Automation (Red) Science & Labs**, **Logistic (Green) Science**, **Military (Black) Science**, **Chemical (Blue) Science & Oil**, or the **Full Science Spine** individually—each adopting your live factory and focusing purely on the subsystem you chose. *(Est. ~4h by hand / ~10m AI)*

## [1.111.0] - 2026-12-09 ([#173](https://github.com/shthed/capygame/pull/173))

- **Smart Capytorio Research List & lab science tracking:** Researchable technologies now appear automatically at the top of the Technology window (**Active** and **Queued** first, followed by **Ready**, **Need Sci**, **Locked**, and **Done** at the bottom). Capytorio now remembers which science packs have actually been supplied to your labs across saves and planets—even in Free Build mode—marking technologies that require unsupplied packs as **Need Sci** with highlighted missing packs while still letting you select or queue them ahead of time. See [Capytorio Reference](./CAPYTORIO.md) for details. *(Est. ~1d by hand / ~12m AI)*
- **Status, Sort & Science Pack filters:** Filter the Research list by status (**All**, **Ready**, **Need Sci**, **Locked**, **Done**), sort by **Smart**, **Cost**, **Name**, or **Catalog**, and toggle compact science pack chips (plus a **Trigger** filter) using multi-select AND matching, automatically revealing only unlocked or lab-supplied science packs to keep mobile screens uncluttered. *(Est. ~6h by hand / ~8m AI)*

## [1.110.1] - 2026-12-09 ([#172](https://github.com/shthed/capygame/pull/172))

- **Cleaner, player-friendly release notes:** Removed the introductory boilerplate from the top of the Changelog and rewrote recent updates into clear, scannable sections that explain what changed, why it matters, and what players should know—without internal filenames or code jargon. *(Est. ~3h by hand / ~15m AI)*
- **Cleaner public & in-game Changelog views:** Automatically strip internal effort estimates when publishing to the public repository and when viewing the Changelog inside **Capypedia**, and updated Capypedia's Changelog description to focus purely on player release notes. *(Est. ~2h by hand / ~8m AI)*

## [1.110.0] - 2026-12-09 ([#169](https://github.com/shthed/capygame/pull/169))

- **Belt Network Inspector & live 3D tracing:** Inspect any belt, underground belt, or splitter—or tap **Belts** / **Trace Connected Belts** on any machine—to light up both its input and output belt networks in 3D from **Producers** (green) through **Intermediaries** (amber) to **Consumers** (cyan). Includes glowing outlines, altitude-scaled flow chevrons, clickable **Broken** badges that jump straight to problem tiles, dual-lane item filter pills, and an **All Map** same-item toggle. *(Est. ~1d by hand / ~12m AI)*
- **Intelligent Belt Planner (\`Alt+B\`):** Open via **\`Alt+B\`**, the floating belt-tool pill, or the belt card's **Plan** shortcut to draw Start-to-End routes with live touch/mouse drag previews, tap-to-adjust endpoints with **Reset** and **Chain** mode, smart machine snapping, minimal-turn pathing with tier-matched underground obstacle jumps (\`5\`/\`7\`/\`9\`/\`11\` tiles), and foreign-belt contamination guards. Committing replaces belts atomically with 100% refunds, belt-item rescue, single **\`Ctrl+Z\`** Undo, and 3D construction-ghost fallback when you are short on items. *(Est. ~1d by hand / ~15m AI)*
- **Optimize mode & 1-click tier upgrades:** Check any traced belt network with optional **Suggested Optimal Ghosts**, instant \`Optimal · 0 issues\` feedback, and a 1-click **Upgrade Network Tier** button (\`Yellow -> Red / Blue / Turbo\`). *(Est. ~4h by hand / ~6m AI)*
- **Area Cleanup & Auto-Repair:** Scan via Box/Lasso drag or 1-tap **Screen** and **Surface** scans to repair misoriented belts, broken corner turns, reversed chains, and unpaired underground hoods in place—plus optional dead-end **Spurs** pruning (with **Keep w/ Items** on by default so loaded belts stay safe). *(Est. ~4h by hand / ~7m AI)*
- **Tool-free Move mode & Capypedia guide:** Cycle the Quickbar Inspect button (\`Inspect -> Pipette -> Unselected / Move\`), re-tap an active Quickbar slot, or tap **Move** on Belt Network cards to pan and tap-walk freely without inspecting new tiles or clearing your active belt highlight. Click the **\`?\`** help button on the planner bar to open **Capypedia -> Guide -> Intelligent Belt Planner** (also documented in [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4h by hand / ~5m AI)*

## [1.109.13] - 2026-12-09 ([#171](https://github.com/shthed/capygame/pull/171))

- **Release mirror test stability:** Updated automated offline and telemetry tests to use neutral preview hostnames so public mirror builds and beta-channel checks stay reliably green. *(Est. ~1h by hand / ~5m AI)*

## [1.109.12] - 2026-12-09 ([#170](https://github.com/shthed/capygame/pull/170))

- **Machine-only recipes in the crafting menu:** Unlocked furnace, chemical, and fluid recipes (such as Steel plate, Iron plate, Copper plate, Stone brick, and Plastic bar) now appear when browsing or searching your Character Crafting menu. Players can immediately check ingredients, see which crafting station builds them (for example, \`Made in: Furnace\`), and jump straight to **Capypedia**, while non-hand-craftable recipes stay visually dimmed and excluded from the **Craftable** filter so hand-crafting stays uncluttered. *(Est. ~2h by hand / ~8m AI)*

## [1.109.11] - 2026-12-09 ([#168](https://github.com/shthed/capygame/pull/168))

- **Major large-base performance boost:** Overhauled how Capytorio draws factory machines—including inserters with articulated arms, assemblers, drills, furnaces, splitters, underground belts, power poles, chests, walls, solar panels, and accumulators—so massive factories run dramatically smoother with far less rendering overhead. *(Est. ~1d by hand / ~15m AI)*
- **Smoother zoom-out & mining:** Simplified zoomed-out tree geometry to halve distant GPU load and decoupled cliff updates from ore mining and belt building, eliminating noticeable frame hitches when mining or panning wide across the map. *(Est. ~4h by hand / ~10m AI)*

## [1.109.10] - 2026-12-09 ([#166](https://github.com/shthed/capygame/pull/166))

- **Level starting plains & realistic cliff plateaus:** Fixed phantom raised hills and unexpected belt slowdowns on cliff-free starting plains. Elevated 3D plateaus now only rise in real cliff regions—keeping open meadows, starting sanctuaries, and cliff-free worlds smoothly level while preserving dramatic escarpments and blasted-cliff ramps wherever cliffs naturally form. *(Est. ~4h by hand / ~10m AI)*

## [1.109.9] - 2026-12-09 ([#167](https://github.com/shthed/capygame/pull/167))

- **No more accidental recipe changes on tap:** Tapping to inspect an assembling machine on touchscreens or trackpads now ignores stray follow-up clicks right as the window opens, preventing accidental recipe swaps and phantom tooltips. *(Est. ~2h by hand / ~5m AI)*
- **Cleaner assembling machine inspector:** Redesigned the inspector to show the active recipe header and an \`Ingredients -> Craft Progress -> Products\` flow right at the top. The full recipe grid and quality selector now sit behind an explicit **Change recipe** button so inspecting a running machine is faster and safer. *(Est. ~2h by hand / ~5m AI)*

## [1.109.8] - 2026-12-09 ([#165](https://github.com/shthed/capygame/pull/165))

- **Smoother map panning & zoom-out:** Moved detailed terrain map baking onto a background thread, expanded the terrain cache so nearby map rings stay ready in memory, and skipped redundant main-thread terrain work on flat cliff-free regions for noticeably steadier frame pacing while exploring. *(Est. ~6h by hand / ~12m AI)*

## [1.109.7] - 2026-12-09 ([#164](https://github.com/shthed/capygame/pull/164))

- **Megabase framerate & mining spike fixes:** Eliminated long frame stutters caused by ore mining recalculating nearby terrain heights, and sped up 3D synchronization across belts, inserters, pipes, spoilage checks, and distant map layers so large factories hold smoother frame rates. *(Est. ~1.5d by hand / ~20m AI)*
- **More accurate performance stats:** Updated the in-game performance profiler to report spoilage overhead separately and reflect combined draw calls and triangles across both the main 3D scene and crisp UI overlays. *(Est. ~2h by hand / ~4m AI)*

## [1.109.6] - 2026-12-09 ([#163](https://github.com/shthed/capygame/pull/163))

- **Stronger automated UI & simulation testing:** Split large automated test suites into focused checks and added live UI markup verification for HUD readouts, vehicle bars, remote views, and victory banners to catch visual or control regressions before release (see [Testing & QA](./TESTING.md)). *(Est. ~1.5d by hand / ~20m AI)*

## [1.109.5] - 2026-12-09 ([#161](https://github.com/shthed/capygame/pull/161))

- **Cliffs stay visible at screen edges & wide zooms:** Fixed 3D cliffs vanishing near the edges of widescreen displays, during wide zoom-outs, or when dynamic FPS throttling trims distant foliage. Cliff visibility now tracks the full camera view independently and scales seamlessly for sprawling cliff networks. *(Est. ~4h by hand / ~15m AI)*

## [1.109.4] - 2026-12-09 ([#162](https://github.com/shthed/capygame/pull/162))

- **Offline PWA cache fix:** Fixed a bug where offline caching warmed an older cache name instead of the active one, ensuring returning players reliably load the latest game assets offline. *(Est. ~4h by hand / ~5m AI)*
- **Broader automated test coverage:** Expanded automated testing across Forest Games, Infinite Zoom scale transitions, background workers, audio, saves, blueprints, and cloud-sync error handling to keep updates dependable across browsers and devices (see [Testing & QA](./TESTING.md)). *(Est. ~1.5d by hand / ~17m AI)*

## [1.109.3] - 2026-12-09 ([#157](https://github.com/shthed/capygame/pull/157))

- **Faster, more thorough release verification:** Sped up automated testing and added live offline PWA checks to every release build so broken offline caches or missing catalog updates are caught automatically before shipping (see [Testing & QA](./TESTING.md)). *(Est. ~1d by hand / ~18m AI)*

## [1.109.2] - 2026-12-09 ([#158](https://github.com/shthed/capygame/pull/158))

- **Grounded mining drills over uneven ore:** Fixed mining drills sinking into the ground or hiding their dark base and yellow-black output chute when mining uneven or center-excavated ore patches. Drills now rest solidly on their outer footprint and output seam while still settling naturally as the whole patch is mined away, and ore crystals stay neatly tucked underneath without poking through the base. *(Est. ~3h by hand / ~6m AI)*
- **Ore Underneath readout on drills & pumpjacks:** Inspecting any mining drill or pumpjack now displays an **Ore Underneath** panel showing total expected resources across its full mining area (\`2x2\`, \`5x5\`, or \`13x13\`), per-ore remaining bars, the currently tapped tile, a compact ore footprint mini-map, and a quick ore total pill on mobile cards. *(Est. ~3h by hand / ~6m AI)*

## [1.109.1] - 2026-12-09 ([#156](https://github.com/shthed/capygame/pull/156))

- **Authentic Factorio-style cliffs & blasted passes:** Rebuilt cliff generation and 3D escarpments so cliffs form clean, one-sided rock walls aligned to natural terrain plateaus, carve smooth walkable ramps when cleared with **Cliff explosives**, and keep the starting Landing Pad cleanly grounded. *(Est. ~1.5d by hand / ~30m AI)*

## [1.109.0] - 2026-12-09 ([#155](https://github.com/shthed/capygame/pull/155))

- **Smarter, higher-capacity inserters:** Bulk and Stack inserters now gather multiple items per swing from belts and containers, scale hand capacity with researched bonuses (\`2\`–\`12\` for Bulk, \`4\`–\`16\` for Stack) and survival belt stack heights (\`1\` / \`2\` / \`4\`), and swing faster at higher item quality (\`+30%\` per tier). Stack inserters wait for a full hand before swinging so belt stacks pack neatly, and mid-swing held items are preserved across saves and reloads. *(Est. ~12h by hand / ~8m AI)*
- **Quality bonuses for orbital cargo & equipment grids:** Higher-quality orbital **Cargo bays** grant extra storage slots (\`20\` up to \`50\` at Legendary), and higher-quality personal armor and vehicles (such as **Capytron** expanding from \`10x6\` up to \`14x10\` and the **Tank** from \`6x8\` up to \`10x12\`) unlock larger equipment grids with stronger Personal Beeports and Discharge Defense. *(Est. ~12h by hand / ~6m AI)*
- **Capytron personal logistics:** Your **Capytron** can now configure personal logistic requests and receive automatic resupplies from nearby Beeport networks directly into its trunk inventory. *(Est. ~8h by hand / ~4m AI)*
- **Programmable Speaker instruments & musical pitch:** **Programmable speakers** can now map incoming circuit signal values directly to musical pitch, switch between synthesized instruments (\`Chime\`, \`Piano\`, \`Bass\`, \`Lead\`, \`Alarm\`, and \`Drumkit\`) in the inspector, and preserve speaker setups across Factorio 2.0 blueprints (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~8h by hand / ~4m AI)*

## [1.108.1] - 2026-12-09 ([#154](https://github.com/shthed/capygame/pull/154))

- **Seamless belt & splitter item gliding:** Items side-loading from perpendicular belts or entering/exiting underground tunnels now glide smoothly at full belt speed across tile seams with natural turns and zero throughput loss. Trailing items maintain clean bumper-to-bumper spacing without overlapping, inserter claws track gliding items accurately on flat or sloped belts, and items glide smoothly sideways inside \`2x1\` splitter sorting hoods. *(Est. ~6h by hand / ~15m AI)*

## [1.108.0] - 2026-12-09 ([#152](https://github.com/shthed/capygame/pull/152))

- **Zoom level saved in the URL:** Your exact camera height is now stored in the page URL across Capytorio, Forest Games, and Infinite Zoom, so reloading or sharing a link brings you right back to the same framing. *(Est. ~4h by hand / ~5m AI)*
- **Better autopilot tutorials & Copy/Paste teaching:** You now have full manual zoom control during autopilot tutorials alongside wider automatic framing of active work. Starter Iron/Copper smelting and Red/Green Science tutorials now demonstrate and perform live Copy (\`Ctrl+C\`) and Paste (\`Ctrl+V\`) expansion from a 4-building starter module (\`4 -> 8 -> 12 -> 16+\`). *(Est. ~1d by hand / ~12m AI)*
- **Smarter Capybara pathfinding around cliffs & lakes:** Upgraded long-distance hero pathfinding with two-level routing and cliff-edge sliding so clicking Home or walking across winding cliffs and lakes never gets your Capybara stuck. *(Est. ~1d by hand / ~10m AI)*
- **Crisper zoomed-out terrain & smooth factory transitions:** Expanded zoomed-out map detail so wide views stay sharp without a dark center seam, and replaced the abrupt boxy factory zoom snap with smooth, textured industrial silhouettes and gradual belt-item tapering. *(Est. ~6h by hand / ~8m AI)*

## [1.107.1] - 2026-12-09 ([#153](https://github.com/shthed/capygame/pull/153))

- **Accurate belt side-loading:** Perpendicular feeder belts now merge onto the exact physical lane of the target belt (and onto the open half of underground belts) without items jumping sideways or snapping backward. *(Est. ~4h by hand / ~6m AI)*
- **Smarter belt, tunnel & splitter placement:** Single belts and underground exits auto-orient to match nearby feeders and unpaired upstream tunnels, smart belt drags avoid accidental 1-tile reversals and automatically tunnel over cliffs, underground belt dragging reaches its full max span and fast-replaces existing belts in one click, and splitters auto-align to belts, straddle 2-lane buses cleanly, and nudge around adjacent obstacles. *(Est. ~10h by hand / ~10m AI)*
- **Clearer 3D placement previews & direction arrows:** Hover previews now render real translucent 3D models (including curved belts and underground entrance/exit hoods) with bold gold/red direction arrows, glowing partner links between underground belts, permanent arrows on placed splitters and enlarged tunnel hoods, and clear orientation arrows whenever inspecting or rotating buildings. *(Est. ~10h by hand / ~9m AI)*

## [1.107.0] - 2026-12-09 ([#151](https://github.com/shthed/capygame/pull/151))

- **Full 3D rolling terrain & sculpted cliffs:** Capytorio worlds now feature continuous rolling hills, ocean basins, and elevated biome-textured plateaus bordered by stratified 3D rock walls, rim crags, and loose base scree instead of flat boulder tiles. *(Est. ~1d by hand / ~12m AI)*
- **Excavated ore quarries & sloped conveyor belts:** Solid ore patches start as raised mounds that gradually sink into excavated quarry pits as drills mine them out. Belts running up out of miner pits pitch smoothly across tile seams, slow down realistically on climbs, and sprout animated conveyor scoop buckets to haul ore uphill. *(Est. ~6h by hand / ~8m AI)*
- **Extended drill coverage:** Electric (\`5x5\`) and Big (\`13x13\`) mining drills show live emerald \`+\` mining-area overlays and now gather all ore within reach—even underneath adjacent buildings. *(Est. ~2h by hand / ~5m AI)*

## [1.106.0] - 2026-12-09 ([#150](https://github.com/shthed/capygame/pull/150))

- **Authentic turret balance, turn speeds & quality range:** Aligned firing rates, arcs, and ranges across Gun, Laser, Flamethrower (\`120 deg\` arc, \`6\`–\`30\` tiles), Tesla, Rocket (\`15\`–\`36\` tiles), Railgun (\`40 deg\` piercing cone with zero friendly building damage), and Artillery (\`224\` auto / \`560\` manual remote) turrets with realistic turret rotation speed and quality range bonuses (\`+0%\` to \`+50%\`). *(Est. ~1d by hand / ~8m AI)*
- **Full combat tech scaling & gun ammo fixes:** Weapon damage, firing speed, and turret attack technologies now boost all turrets, handheld guns, vehicles, escort bee capsules, discharge defense, and land mines. Fixed an off-by-one bug in gun turret magazine durability and added full quality ammo recognition that persists across saves. *(Est. ~6h by hand / ~6m AI)*
- **Cross-surface artillery, armed mines & scaled Sausage Dogs:** You can now use the **Artillery targeting remote** on any planet surface, **Land mines** arm after \`2.0 s\` and apply a \`2.0 s\` non-lethal dizzy stun, and **Meadow Sausage Dog** tiers scale cleanly in health and resistances while preserving zero Capybara/building damage and 100% stolen-item return (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~6h by hand / ~6m AI)*

## [1.105.0] - 2026-12-09 ([#149](https://github.com/shthed/capygame/pull/149))

- **Cross-surface Spoilage & Freshness:** Perishable items now track authentic freshness across every surface—including Capys World (and Biolabs), all 5 planets, and Space Platforms—carrying spoilage cleanly across chests, cargo wagons, rocket silos, space hubs, machine buffers, player pockets, and in-flight logistic bees. *(Est. ~1d by hand / ~10m AI)*
- **Freshest/spoiled-first sorting & crafting propagation:** Inserters set to **Spoiled first** or **Freshest first** pull the exact oldest or freshest stack from containers, recipes respect always-fresh outputs while propagating ingredient freshness into crafted results, and full spoilage state persists cleanly when saving and reloading (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1d by hand / ~10m AI)*

## [1.104.0] - 2026-12-09 ([#148](https://github.com/shthed/capygame/pull/148))

- **Authentic steam & thermal power physics:** Boilers, Heat exchangers, Steam engines, Steam turbines, and Solar panels now use realistic fluid heat capacities, respect recipe temperature bounds, scale cleanly with entity quality (\`1.0x\` to \`2.5x\`, with matching fuel burn on Boilers), and stop generating free power from cold \`15 C\` steam. *(Est. ~1d by hand / ~10m AI)*
- **Full Penguin World fusion plasma thermodynamics:** Fusion reactors and Fusion generators now route real piped cold fluoroketone -> superheated \`1,000,000 C\`–\`10,000,000 C\` fusion plasma -> hot fluoroketone coolant loops with full extreme-temperature save/load support (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4h by hand / ~8m AI)*

## [1.103.0] - 2026-12-09 ([#146](https://github.com/shthed/capygame/pull/146))

- **Capytorio Sim Lab in Capypedia:** Added an interactive **Sim Lab** right inside **Capypedia** (\`#simlab\`) where you can watch and tinker with \`24\` live 3D simulation showcases (\`312+\` scenarios covering factories, power grids, fluids, nuclear heat, circuits, bees, 16-direction & elevated railways, Meadow Sausage Dogs, Space Age planets, Space Platforms, blueprints, and autopilot tutorials) without loading anything extra on startup. *(Est. ~2.5d by hand / ~20m AI)*
- **Watch, speed-control & tinker safely:** Watch scenarios build step by step with 3D target beacons and live verification rings, control playback speed (\`0.25x\`–\`16x\`, play/pause/step), toggle **Tinker in Sandbox** to edit freely, run **Verify Suite** or **Play All 3D** playlists, and return to your personal factory save completely untouched in one click (see [Testing & QA](./TESTING.md)). *(Est. ~1.5d by hand / ~15m AI)*

## [1.102.1] - 2026-12-09 ([#147](https://github.com/shthed/capygame/pull/147))

- **Zero factory distance clipping:** Your entire player-built Capytorio factory now stays visible when panning or zooming across wide bases—removing distance cutoffs on machines, belts, belt items, dropped items, fluid and heat pipes, rail signals, trains, and vehicles. Rendering capacities also grow automatically on demand for massive megabases and expanded Alt-Mode icons. *(Est. ~1d by hand / ~15m AI)*

## [1.102.0] - 2026-12-09 ([#144](https://github.com/shthed/capygame/pull/144))

- **Quality scaling for power, pumps & trains:** Higher-quality **Accumulators** store more energy (\`5 MJ\` up to \`12.5 MJ\`) and charge/discharge faster (\`0.3 MW\` up to \`0.75 MW\`), **Pumps** and **Offshore pumps** scale flow up to \`3,000/s\`, **Beacons** cut power draw down to \`0.1667x\`, and quality trains gain expanded **Cargo wagon** capacity (\`40\` to \`100\` slots), stronger **Locomotives** (\`1.0x\`–\`2.0x\` power), and higher top speeds (\`+15%\`). *(Est. ~1d by hand / ~9m AI)*
- **Quality science packs & rocket parity:** Labs and Biolabs now honor quality science pack durability (\`1x\` / \`2x\` / \`3x\` / \`4x\` / \`6x\`) combined with lab quality efficiency (persisted across saves), and Rocket silos align rocket-part requirements, payload weights, and fluid gas temperatures with Space Age rules (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4h by hand / ~6m AI)*

## [1.101.5] - 2026-12-09 ([#145](https://github.com/shthed/capygame/pull/145))

- **License clarity & compliance updates:** Tightened the wording of the [Code License](./LICENSE) (**CapyBoop Games Noncommercial Share-Alike License v1.0**) to clarify direct licensing, share-alike modifications, complete license-text notice requirements, and third-party library carve-outs, and synced the updated language across [README](./README.md), [Assets License](./ASSETS_LICENSE.md), [Third-Party Licenses](./THIRD_PARTY_LICENSES.md), [Contributing](./CONTRIBUTING.md), and Capypedia. *(Est. ~0.5d by hand / ~8m AI)*

## [1.101.4] - 2026-12-09 ([#143](https://github.com/shthed/capygame/pull/143))

- **Fixed invisible belt items on dense factories:** Resolved a bug where newly placed belts of common items (like Iron or Copper plates) could become invisible once a dense factory exceeded \`2,048\` on-belt items of the same shape. Item rendering pools now grow automatically up to \`32,768\` per shape while keeping mobile startup lightweight and prioritizing belts closest to your camera. *(Est. ~0.5d by hand / ~12m AI)*

## [1.101.3] - 2026-12-08 ([#141](https://github.com/shthed/capygame/pull/141))

- **Updated source code license & attribution:** Adopted the **CapyBoop Games Noncommercial Share-Alike License v1.0** in [Code License](./LICENSE) (adding mandatory share-alike and network disclosure terms alongside commercial licensing), audited all dependencies for license compatibility, and synced **CapyBoop Games** attribution across [README](./README.md), [Assets License](./ASSETS_LICENSE.md), [Third-Party Licenses](./THIRD_PARTY_LICENSES.md), [Contributing](./CONTRIBUTING.md), Terms of Service, and Capypedia. *(Est. ~0.5d by hand / ~10m AI)*

## [1.101.2] - 2026-12-08 ([#139](https://github.com/shthed/capygame/pull/139))

- **Authentic building inventories & turret limits:** Updated entity storage rules across Capytorio so **Beeports** split into \`7\` dedicated bee slots plus \`7\` repair-pack slots, **Agricultural towers** enforce \`3\` seed input and \`3\` harvest output slots, **Recyclers** hold \`12\` output slots, **Artillery wagons** stack \`100\` shells (\`15\` for **Artillery turrets**), **Labs** and **Biolabs** enforce 1 slot per science pack with \`50%\` Biolab pack drain, and **Flamethrower turrets** show their \`6\`–\`30\` tile range and \`100\`-unit internal oil buffer. *(Est. ~1d by hand / ~12m AI)*

## [1.101.1] - 2026-12-08 ([#140](https://github.com/shthed/capygame/pull/140))

- **Fixed stale cube belt items for returning players:** Returning players with cached offline files could temporarily see plain cube placeholders for belts and inserters riding on belts after an update. Switched catalog manifests to check the network first with automatic cache busting and self-healing, and boosted belt and inserter miniature contrast so they read crisply on mobile screens. *(Est. ~0.5d by hand / ~10m AI)*

## [1.101.0] - 2026-12-08 ([#138](https://github.com/shthed/capygame/pull/138))

- **Sculpted 3D miniatures on belts & inserters:** Replaced plain cube placeholders with \`65\` sculpted multi-color 3D item miniatures across all \`318\` Capytorio buildings and items—including recognizable tiny Transport belts, Underground belts, Splitters, and Inserters riding along your factory lines. *(Est. ~3d by hand / ~30m AI)*
- **318 unique unified 2D & Alt-Mode icons:** Gave every building (\`112\`), fluid (\`22\`), and solid item (\`184\`) its own crisp, theme-coherent icon shared across Inventory, Crafting, Quickbar, Chests, Tooltips, Entity Inspectors, 3D Alt-Mode medallions, Capypedia, and the 275-node Technology Tree (including science-pack and unlock icons). *(Est. ~3d by hand / ~35m AI)*

## [1.100.1] - 2026-12-08 ([#137](https://github.com/shthed/capygame/pull/137))

- **Interactive turret ammo slots & deposit fix:** Gun, Rocket, Artillery, and Railgun turrets now have interactive 1-slot ammo inventories right in their inspector, aligned stack sizes (\`200\` for magazines and shotgun shells, \`100\` for flamethrower ammo) and fuel/burnt slots across buildings, and fixed \`+All\` chest/turret deposits so they only transfer items you actually carry even in Free Build Mode. *(Est. ~1.5d by hand / ~20m AI)*
- **Always-available Boop & cleaner mobile selection card:** The on-foot **Boop** button now stays visible whenever any Sausage Dog is within reach (even peaceful or retreating dogs), and the mobile tile/entity info card now floats neatly in the top-right corner so it never covers bottom controls. *(Est. ~0.5d by hand / ~8m AI)*
- **Cleaner autopilot tutorial layouts:** Removed unnecessary underground belt chains on open straight runs in tutorials, redesigned Green Science's belt and inserter feeders into clean expandable rows, and improved the Starter tutorial to pick off-patch smelter space before aiming mining drills. *(Est. ~1.5d by hand / ~20m AI)*

## [1.100.0] - 2026-12-08 ([#136](https://github.com/shthed/capygame/pull/136))

- **Live Power & Production Statistics graphs:** Press **\`P\`** in Capytorio (or click the new top-HUD **MW satisfaction bar**) to open interactive **Power & Production Graphs** with per-planet tabs and \`5s\`, \`1m\`, \`10m\`, and \`1h\` rolling timelines. Track electric power generation vs. consumption by building type, accumulator charge (\`MJ\`), and per-minute item/fluid production and consumption rates with interactive scrub tooltips, Factorio alias search, and a portrait mobile layout. *(Est. ~4d by hand / ~38m AI)*
- **Updated pause shortcut in Capytorio:** Because **\`P\`** now opens Power & Production Graphs inside Capytorio, pausing Capytorio moved to **\`Shift+Space\`** (\`P\` still pauses in other game modes). *(Est. ~1h by hand / ~2m AI)*

## [1.99.0] - 2026-12-08 ([#135](https://github.com/shthed/capygame/pull/135))

- **Expanded Starter Mall & cleaner factory spacing:** Restored generous \`12\`-tile breathing room between the Starter Mall, ore patches, drills, and smelters, kept drills strictly on pure ore, and expanded the Starter Mall into a dedicated base-building hub automating Transport belts, Inserters, Assembling machine 1s, Electric mining drills, Iron gear wheels, and Stone bricks. *(Est. ~1.5d by hand / ~25m AI)*
- **Dedicated extendable Red & Green Science wings:** Decoupled the Science & Labs tutorial from Starter Mall chests by splitting Iron and Copper plate buses into extendable Gear, Electronic Circuit, and Belt/Inserter feeder lines supplying 10-assembler Red and 12-assembler Green Science wings that merge cleanly onto one Lab belt. *(Est. ~2d by hand / ~35m AI)*
- **Smarter Capybara obstacle routing in tutorials:** Improved hero pathfinding so your Capybara routes smoothly around buildings, avoids getting squeezed into tight gaps, replans immediately when you place new structures, and stands cleanly out of the way of active tutorial builds. *(Est. ~1.5d by hand / ~25m AI)*

## [1.98.0] - 2026-12-08 ([#134](https://github.com/shthed/capygame/pull/134))

- **Smarter Sausage Dog pathfinding & smoother eating animations:** Meadow Sausage Dogs now navigate intelligently around factory buildings, walls, gates, water, kennels, and trees rather than bumping into walled-off areas, and fixed a physics glitch where a dog's head could stretch away from its body while snacking on belt items. *(Est. ~2d by hand / ~25m AI)*
- **Balanced hit-stun, turret pacing & Factorio-style pollution raids:** Turret hits, handheld shots, and player boops now apply a brief dizzy hit-stun that pauses eating and movement so turrets reliably shrink raiding dogs until they drop their stolen items and run home. Added a real chunk-based pollution grid where grass, trees, and kennels absorb factory emissions—keeping early starter setups calm while raids ramp up naturally as your base grows (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~25m AI)*

## [1.97.0] - 2026-12-08 ([#133](https://github.com/shthed/capygame/pull/133))

- **Linear building drag & freehand tile painting:** Hold left-drag on desktop (or toggle the new **\`Build Drag\`** / **\`Paint Drag\`** pill on mobile) to lay neatly spaced lines of buildings or paint continuous strokes of Landfill, Concrete, Stone brick, and Hazard concrete—even while walking with \`WASD\`. *(Est. ~1.5d by hand / ~18m AI)*
- **Contextual mobile controls & bottom-sheet inspector:** Added quick touch action pills (\`Rotate\`, \`Flip H\`, \`Flip V\`, live inserter drop-lane badges like \`Far Lane\` / \`Near Lane\`, and tap-to-paste \`Copy Config\` / \`Paste Config\` for assemblers with modules, splitters, inserters, logistic chests, pumps, and combinators), plus a compact collapsible bottom-sheet inspector on small screens that gently pans the 3D camera upward so you can still see your building while configuring it. *(Est. ~2d by hand / ~22m AI)*
- **Cleaner touch gestures & modal scrolling:** Pinch-zoom and two-finger panning immediately cancel hold-to-mine/demolish gestures so zooming never accidentally deletes buildings, and scrolling inside drawers or modals no longer zooms the 3D world behind them. *(Est. ~1d by hand / ~12m AI)*

## [1.96.0] - 2026-12-08 ([#132](https://github.com/shthed/capygame/pull/132))

- **Full Factorio 2.0 circuit network modes:** Added complete circuit control across transport belts (\`Pulse\`, \`Hold\`, \`Whole belt\` spanning underground tunnels, and \`Enable/disable\`), crafting machines (\`Set recipe\` with automatic clearing of mismatched inputs, \`Read ingredients\`, \`Read contents\` including fluids, \`Read working\`, and \`Read recipe finished\`), partitioned **Beeports** (network contents or bee counts on configurable signals), **Nuclear reactors** & **Heating towers** (temperature in \`°C\` and fuel), and **Mining drills** & **Pumpjacks** (\`This drill\` vs. \`Entire patch\` ore readouts plus pumpjack enable/disable). *(Est. ~2.5d by hand / ~22m AI)*
- **Upgraded Decider & Selector combinators:** **Decider combinators** now support multi-clause \`AND\`/\`OR\` logic, per-wire Red/Green input filters, custom constant outputs, and \`Each\` iteration; **Selector combinators** refine candidate filtering and quality comparisons; and all settings persist across saves, blueprints, and the updated interactive circuit inspector (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2d by hand / ~18m AI)*

## [1.95.0] - 2026-12-08 ([#131](https://github.com/shthed/capygame/pull/131))

- **Stall-free autopilot tutorials:** Starter Factory, Coal Power Plant, and Science & Labs autopilot tutorials now build smoothly without pocket-crafting stalls, hand-mining delays, or missing starter supplies—while leaving your personal **Free Build Mode** setting completely untouched. *(Est. ~1.5d by hand / ~20m AI)*
- **Full-belt starter mines & expandable smelter columns:** Upgraded the Starter Factory tutorial to place full-yellow-belt Iron and Copper drill arrays paired with outward-facing Electric Furnace columns and protected \`24\`-tile runways so you can easily keep expanding your smelting lines. *(Est. ~2d by hand / ~25m AI)*
- **15x–20x faster tutorial planning:** Sped up Starter and Science & Labs layout planning dramatically (cutting typical Science layout time from nearly 6 seconds to under 0.4 seconds) with tighter intra-wing grouping, cleaner spacing between districts, and fewer underground belts on straight supply lines. *(Est. ~2d by hand / ~25m AI)*

## [1.94.0] - 2026-12-08 ([#130](https://github.com/shthed/capygame/pull/130))

- **Upgraded railway signaling & crossings:** Ground track crossings and ramp bases now automatically merge into shared signal blocks (while elevated overpasses stay independent), **Rail chain signals** support full 4-state (\`green\`/\`yellow\`/\`red\`/\`blue\`) signaling with live open-platform repathing, stops and signals bind strictly to right-hand track sides with proper bidirectional one-way checks, and sloped ramps cleanly prevent invalid signal placement. *(Est. ~2d by hand / ~25m AI)*
- **Straight-rail docking & 3D alignment guides:** Added straight-rail docking checks for Locomotives, Cargo/Artillery wagons, and perpendicular Fluid wagon pumps, fixed Bulk and Stack inserter multi-stack transfers across wagons and Captive kennels, and added 3D translucent 5-car alignment guides when hovering stops, signals, or rolling stock. *(Est. ~1.5d by hand / ~20m AI)*
- **Train Stops 2.0, interrupts & in-place quality upgrades:** Added Train Stop **Priority** (\`0\`–\`255\`), en-route-aware **Train Limits**, direct Red/Green circuit control (enable/disable, set priority/limit, read train contents, stopped train ID, and train count), **Named Train Groups**, expanded **Schedule Interrupts** with \`Ctrl+Click\` / mobile **Go Here** temporary stops, quality-scaled trains (up to \`100\` Cargo slots, \`125,000\` Fluid capacity, and \`+50%\` Artillery range), and in-place Worker Bee rolling-stock upgrades without losing cargo or schedules (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~35m AI)*

## [1.93.1] - 2026-12-08 ([#129](https://github.com/shthed/capygame/pull/129))

- **Faster automated testing & catalog startup:** Accelerated the automated test suite with bytecode caching, multi-core sharding, and precompiled catalog loading so updates verify faster while keeping full gameplay coverage intact (see [Testing & QA](./TESTING.md)). *(Est. ~1.5d by hand / ~30m AI)*

## [1.93.0] - 2026-12-08 ([#128](https://github.com/shthed/capygame/pull/128))

- **Universal horizontal & vertical building flipping:** Press **\`H\`** or **\`V\`** to flip inserters, Pumpjacks, Burner mining drills, fluid-active Assembling machines, Refineries, Chemical plants, Biochambers, Electromagnetic & Cryogenic plants, Foundries, Thrusters, Fusion buildings, and blueprints (keeping train stops and rail signals right-handed). Survey Beacon return moved to **\`Home\`** and Camera Mode toggle moved to **\`Shift+V\`**. *(Est. ~2d by hand / ~18m AI)*
- **Inserter drop-lane control & 8-way flamethrowers:** Inserters now support exact far/near and left/right drop-lane selection with yellow lane chevrons in Alt-mode and placement previews, clean splitter input routing, **Spoiled first** / **Freshest first** priority, and 8-way diagonal **Flamethrower turrets** with rear passthrough ports. *(Est. ~2d by hand / ~20m AI)*
- **Smarter fluid networks & pipe gauges:** Added non-merging fluid mixing locks with pulsing Alt-mode warnings and one-click **Flush Conflicting Fluid**, higher fluid throughput for speed/productivity-boosted late-game factories, **Pump** fluid filters and circuit/unpowered check valves, direct circuit wire readouts on pipes, and live animated pipe and tank fill gauges (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2.5d by hand / ~25m AI)*

## [1.92.0] - 2026-12-08 ([#127](https://github.com/shthed/capygame/pull/127))

- **Smarter hand-mining & pipette hints:** Attempting to hand-mine pressurized fluid wells (\`Crude oil\`, \`Sulfuric acid\`, \`Lithium brine\`, \`Fluorine\`), \`Uranium ore\`, or \`Tungsten ore\` now shows helpful tool hints instead of stalling, fluid wells respect minimum-yield floors, **\`Q\`** pipette picks the right harvester for the resource under your cursor, and Swamp World marsh foraging spots persist cleanly across saves. *(Est. ~1d by hand / ~10m AI)*
- **Full fluid barreling pipeline:** Enabled all \`9\` barrelable fluids (\`18\` Fill/Empty barrel recipes unlocked via **Fluid handling**) with dynamic fluid output ports on Assembling machines 2 & 3, zero-loss output backpressure, Factorio 1.1/2.0 blueprint barrel import support, and full filter picker visibility. *(Est. ~1.5d by hand / ~12m AI)*
- **Authentic module rules & quality preservation:** Enforced Factorio 2.0 rules for **Quality modules** (disallowed on asteroid reprocessing) and **Productivity modules** (intermediate recipes, Labs/Biolabs, and Recyclers), automatically ejecting incompatible modules cleanly when switching recipes and preserving module quality tiers across blueprints, saves, and refunds. *(Est. ~1.5d by hand / ~15m AI)*
- **Richer Beeport ghost & Upgrade Planner fidelity:** Construction ghosts and **Upgrade planner** swaps across Surface, Personal, and Vehicle Beeports now preserve flipped orientation, quality tiers, combinator/splitter/train-stop settings, socketed quality modules, and pending circuit wires—including same-building quality upgrades. *(Est. ~1.5d by hand / ~15m AI)*

## [1.91.3] - 2026-12-08 ([#126](https://github.com/shthed/capygame/pull/126))

- **Cleaner bundle loading & startup crash prevention:** Eliminated circular module dependencies across the Capytorio engine and background workers, and added automated build-time startup checks so production releases cannot ship with module initialization crashes. *(Est. ~7h by hand / ~22m AI)*

## [1.91.2] - 2026-12-08 ([#125](https://github.com/shthed/capygame/pull/125))

- **Independent underground belt lanes:** Fixed underground belts so a backed-up lane no longer blocks the opposite lane from flowing smoothly through entrance and exit hoods, with proper open-half side-loading. *(Est. ~4h by hand / ~10m AI)*
- **New 3D underground belt hoods & smooth splitter flow:** Rebuilt underground belts with distinct Factorio-style sloped entrance/exit armored hoods, recessed subterranean pits, and animated descending/rising ramps, and smoothed item transitions entering and exiting splitters so items never pop at tile seams. *(Est. ~1.5d by hand / ~25m AI)*

## [1.91.1] - 2026-12-07 ([#124](https://github.com/shthed/capygame/pull/124))

- **Cleaner clipboard, deconstruct & rotate controls:** Activating Copy, Cut, Paste, or Deconstruct now puts away any held building (hiding stray power-wire, fluid-port, and rail previews), selection boxes stay anchored to the world while walking with \`WASD\`, and picking up or pipetting an item clears the previously inspected building so pressing **\`R\`** rotates only what is in your hand. *(Est. ~4h by hand / ~12m AI)*

## [1.91.0] - 2026-12-07 ([#123](https://github.com/shthed/capygame/pull/123))

- **Smoother desktop & mobile building controls:** Hid the touch joystick circle during mouse drags, added right-click path-and-run movement around obstacles on empty ground, enabled \`WASD\` smart belt dragging with automatic underground tunneling across perpendicular belts, made desktop blueprint clicks build immediately with smart-drag tiling while preserving mobile ghost placement, allowed **\`Q\`** or inspecting to exit copy/paste right away, and added a mobile **Inspect / Pipette** toggle on the Quickbar. *(Est. ~2d by hand / ~25m AI)*
- **Streamlined HUD & menus:** Moved **Settings** to the top-left of the menu with uniform button sizing, removed redundant top-bar and Quickbar clutter (showing **Return** only while in Remote View and **Space Platforms** once built), and kept the **Boop** weapon bar tucked away until a raiding Sausage Dog comes within reach. *(Est. ~1d by hand / ~12m AI)*

## [1.90.0] - 2026-12-07 ([#122](https://github.com/shthed/capygame/pull/122))

- **Search using familiar Factorio names:** Added automatic search aliases across Inventory, Crafting, Assembler recipe pickers, Chest filters, the Technology list and 275-node Tree, Capypedia, Map Search, and the Blueprint Library. Players searching classic Factorio terms (like Roboport, Spidertron, Kovarex, Nauvis, Vulcanus, Gleba, Fulgora, Aquilo, Yumako, Jellynut, or Bioflux) immediately find their Capytorio equivalents while keeping all in-game lore 100% Capy-native. *(Est. ~1d by hand / ~12m AI)*

## [1.89.0] - 2026-12-07 ([#121](https://github.com/shthed/capygame/pull/121))

- **Original Capytorio world & creature lore:** Completed Capytorio's clean-room lore identity across all planets, catalogs, and saves—introducing **Capys World**, **Lava World**, **Swamp World**, **Zappy World**, **Penguin World**, **Booped Planet**, **Cascade enrichment**, **Beeports** with **Worker**, **Forager**, and **Escort Bees**, **Capytron**, **Yuzu melon**, **Lotus nut**, **Bio-nectar**, **Sausage pups**, and **Swamp Dogs** while preserving full Factorio 2.0/2.1 Blueprint and Map Exchange String compatibility (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4.5d by hand / ~53m AI)*
- **New 3D models & Penguin World wildlife:** Added custom 3D models and 2D icons for the golden hexagonal **Beeport**, flapping striped **Bees**, Capybara-eared **Capytron** walker, and lively tuxedo **Penguins** that waddle along **Penguin World** shorelines and hop excitedly when your Capybara walks up. *(Est. ~1.5d by hand / ~15m AI)*

## [1.88.0] - 2026-12-07 ([#119](https://github.com/shthed/capygame/pull/119))

- **Cleaner, faster multi-planet save format:** Introduced a structured Capytorio save format that separates player inventory, universe state, per-planet factories, and Space Platforms—speeding up startup, fixing multi-planet machine counts and large-save overflow storage, and keeping your outer CapyGame profile (coins, DNA, Sanctuary buildings, cosmetics, and settings) intact. *(Est. ~4.5d by hand / ~50m AI)*

## [1.87.4] - 2026-12-07 ([#120](https://github.com/shthed/capygame/pull/120))

- **Fixed Capytorio startup crash:** Resolved a production bundle loading crash that prevented Capytorio from opening after \`1.87.2\`, and added automated startup checks across all lazy game chunks so future builds cannot ship with loading errors. *(Est. ~5h by hand / ~18m AI)*

## [1.87.3] - 2026-12-07 ([#118](https://github.com/shthed/capygame/pull/118))

- **Cleaner Infinite Zoom & Forest Games codebase:** Reorganized the Infinite Zoom and Forest Mini-Games subsystems into dedicated modules without changing gameplay or startup speed (see [Game Architecture](./GAME.md)). *(Est. ~5h by hand / ~13m AI)*

## [1.87.2] - 2026-12-07 ([#117](https://github.com/shthed/capygame/pull/117))

- **Modularized Capytorio architecture:** Organized Capytorio's simulation, network, planet, rendering, tutorial, and UI files into focused feature folders to speed up ongoing development while preserving lazy-loading performance (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1.5d by hand / ~20m AI)*

## [1.87.1] - 2026-12-07 ([#116](https://github.com/shthed/capygame/pull/116))

- **Reliable multi-planet background simulation:** Inactive planets running in the background now properly load and simulate their planet-specific rules, rails, vehicles, and wildlife without race conditions when you travel back and forth. *(Est. ~1.5d by hand / ~18m AI)*
- **Preserved loadouts & blueprints across planet travel:** Fixed hero weapons, Energy Shield charge, and complex blueprint libraries (wires, tiles, rails, train schedules, and parameters) so nothing is lost or duplicated when switching planets, and improved large-save IndexedDB storage reliability. *(Est. ~1.5d by hand / ~18m AI)*
- **Lighter lazy chunks:** Rebalanced Capytorio's lazy-loaded bundles so features stay fast to load on mobile and desktop browsers. *(Est. ~1d by hand / ~14m AI)*

## [1.87.0] - 2026-12-07 ([#115](https://github.com/shthed/capygame/pull/115))

- **Stage 3 Oil Processing & Chemical (Blue) Science tutorial:** Expanded the **Science & Labs** autopilot tutorial to place and power a Pumpjack on Crude Oil (unlocking Oil Processing naturally), build an Oil Refinery plus Sulfur and Plastic pipelines, assemble Advanced (Red) Circuits and Engine Units, and feed Chemical Science Packs into a 4-color Lab array (\`Red\`, \`Green\`, \`Military\`, \`Blue\`). *(Est. ~3d by hand / ~35m AI)*
- **Infinite tutorial scaling & smart power checks:** Re-running the Science tutorial now cleanly extends your Lab and science wings along protected runways, and automatically calls in Coal Power expansion whenever planned power demand approaches grid capacity. *(Est. ~2d by hand / ~20m AI)*
- **Pumpjack triggers & pipe/belt routing fixes:** Powered Pumpjacks now unlock mining trigger technologies naturally, mining drills only expose sulfuric-acid ports when placed over Uranium ore (stopping pipe conflicts beside regular mines), and tutorial belt/pipe routing avoids cross-contamination. *(Est. ~1.5d by hand / ~18m AI)*

## [1.86.4] - 2026-12-07 ([#114](https://github.com/shthed/capygame/pull/114))

- **Faster Forest Games & smoother Capytorio panning:** Cut per-frame CPU work across Forest Games trees, pools, and Sanctuary buildings, hid empty Capytorio rendering pools until needed, and halved terrain deck rebuilds while panning. *(Est. ~2.5d by hand / ~25m AI)*
- **Faster startup & mode switching:** Eliminated duplicate sky-lighting compilation on launch, deferred Capybara model building while starting in deep space, and moved audio setup off the critical click path so switching modes stays responsive. *(Est. ~1d by hand / ~10m AI)*

## [1.86.3] - 2026-12-07 ([#113](https://github.com/shthed/capygame/pull/113))

- **Eliminated mid-game FPS-governor shader stutters:** Replaced shadow-quality swaps during adaptive FPS scaling with seamless shadow-resolution throttling so dynamic performance tuning never triggers distracting mid-session shader pauses, and trimmed cold-entry shader work across Capytorio and Forest Games. *(Est. ~2.5d by hand / ~27m AI)*

## [1.86.2] - 2026-12-07 ([#112](https://github.com/shthed/capygame/pull/112))

- **Cleaner skies in Capytorio & Forest Games:** Removed the floating sky light-streak cones that followed the player camera, making scenes clearer while slightly reducing GPU draw work. *(Est. ~1h by hand / ~3m AI)*

## [1.86.1] - 2026-12-07 ([#111](https://github.com/shthed/capygame/pull/111))

- **Stutter-free mode switches:** Eliminated shader recompile pauses when switching between Infinite Zoom, Forest Games, and Capytorio by replacing extra dynamic lights with glow meshes, keeping shadow pipelines stable, and pacing idle shader warmup gently in the background. *(Est. ~2d by hand / ~20m AI)*
- **Faster Capytorio loading:** Split Capytorio into tiered lazy modules—loading core starter gameplay first while deferring railways, Space Platforms, alien planets, and Capypedia until you need them—backed by a precompiled item catalog and faster initial terrain generation. *(Est. ~2.5d by hand / ~25m AI)*
- **Smoother Forest Games frame pacing:** Instanced clouds, boulders, lily pads, and corals, loaded distant Forest districts on demand as you approach, and trimmed background HUD updates for steadier 60 FPS gameplay. *(Est. ~2d by hand / ~20m AI)*

## [1.86.0] - 2026-12-06 ([#110](https://github.com/shthed/capygame/pull/110))

- **Faster, smarter autopilot tutorials & belt orange cleanup:** Modularized all Capytorio autopilot tutorials into lightweight lazy chunks and added automatic **belt orange cleanup** so fallen fruit from chopped trees gets scooped into your pocket instead of jamming tutorial belts. *(Est. ~2d by hand / ~20m AI)*
- **Cross-tutorial district spacing & protected runways:** Starter, Coal Power, and Science tutorials now detect each other's footprints, maintain generous \`12\`-tile breathing room between districts, steer belts and pipes around future expansion runways, and keep Coal Power's expansion lane clear even after Science completes. *(Est. ~3.5d by hand / ~35m AI)*

## [1.85.0] - 2026-12-06 ([#109](https://github.com/shthed/capygame/pull/109))

- **All 275 technologies live:** Completed the full 275-technology tree across Base, Quality, Elevated Rails, and Space Age—including \`32\` gameplay trigger technologies (working from minute one on your starter planet) and \`25\` infinite repeatable upgrade families with Factorio 2.1's \`+300%\` productivity cap and cross-planet research sync (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~4.5d by hand / ~45m AI)*
- **Interactive Visual Technology Tree & 7-slot Research Queue:** Toggle between **List** and **DAG Tree** in the Technology drawer to pan and zoom the full interactive tech graph with planet filter tabs (\`All\`, \`Nauvis\`, \`Space\`, \`Vulcanus\`, \`Fulgora\`, \`Gleba\`, \`Aquilo\`), trigger and level badges, a quick node inspector, and a saved **7-slot Research Queue** that automatically queues prerequisites. *(Est. ~2d by hand / ~20m AI)*

## [1.84.0] - 2026-12-06 ([#108](https://github.com/shthed/capygame/pull/108))

- **Full handheld weapon & throwable capsule arsenal:** Added all \`8\` handheld weapons (Pistol, Submachine gun, Shotgun, Combat shotgun, Flamethrower, Rocket launcher, Tesla gun, and Railgun) and \`7\` non-lethal throwable capsules (Grenade, Cluster grenade, Citrus repellent capsule, Slowdown capsule, and Defender/Distractor/Destroyer escort capsules) with dedicated icons and Capypedia entries. *(Est. ~2d by hand / ~20m AI)*
- **Live combat clouds & escort capsules:** Slowdown clouds slow raiding dogs by \`75%\` for \`30 s\`, Citrus repellent clouds gently steer raiders into retreat without harming buildings, and orbiting Defender, Distractor, and Destroyer escort drones follow your Capybara into battle. *(Est. ~2.5d by hand / ~25m AI)*
- **3-slot Hero Weapon & Ammo Bar:** Added a saved 3-slot on-foot weapon bar (\`Tab\` to cycle slots, \`Space\` or holdable **Fire / Boop** button to fire pocket ammo with automatic melee Boop fallback when unarmed, plus tap-to-throw ground targeting for capsules and ballistic Atomic bombs). *(Est. ~1.5d by hand / ~15m AI)*

## [1.83.0] - 2026-12-06 ([#107](https://github.com/shthed/capygame/pull/107))

- **Unified armor & vehicle Equipment Grids:** Added all \`16\` equipment modules across Personal Armor (\`Modular\`, \`Power\`, \`Power MK2\`, \`Mech\`) and Vehicles (\`Tank\`, \`Spidertron\`)—including Battery MK3, Toolbelt, Energy Shield MK2, Personal Laser Defense, and Discharge Defense—with an interactive grid editor, keyboard navigation, and one-tap auto-fit. *(Est. ~2d by hand / ~22m AI)*
- **Live equipment abilities & targeting remotes:** **Personal Roboports** build nearby ghosts, repair structures, and clear marked cliffs around you; **Energy Shields** recharge from grid batteries and absorb Fulgora lightning shocks; **Nightvision** brightens nighttime views; **Personal Laser** and **Discharge Defense** non-lethally shoo raiding dogs; and the **Artillery targeting remote** calls non-lethal strikes onto any tile. *(Est. ~2d by hand / ~20m AI)*
- **Non-lethal Land mines & expanded Tank/ammo options:** Added walkable cushioned **Land mine** boop-pads that automatically place rebuild ghosts after popping raiders, added all \`7\` remaining ammo variants (including Shotgun shells, Explosive/Uranium cannon shells, Explosive rockets, and non-lethal 35-tile Atomic bombs), and added a 3-weapon Tank HUD switcher (\`Cannon\` / \`Flamer\` / \`SMG\`). *(Est. ~1.5d by hand / ~18m AI)*

## [1.82.0] - 2026-12-06 ([#106](https://github.com/shthed/capygame/pull/106))

- **43 new Space Age recipes & planning tools:** Added \`13\` new items (Refined hazard concrete, Gleba Artificial & Overgrowth soils, Blueprint/Deconstruction/Upgrade planners, Red/Green/Copper wires, and Cliff explosives) and \`43\` industrial recipes covering Vulcanus Foundry casting and Acid neutralisation, Gleba Biochamber nutrient and husbandry chains, orbital asteroid reprocessing, and Aquilo Ammonia rocket fuel. *(Est. ~2d by hand / ~20m AI)*
- **Paintable surface tiles & speed bonuses:** Added \`12\` paintable ground tiles (Landfill, Stone brick, Concrete, Hazard/Refined concrete, Ice platform, Foundation, and Gleba soils) with 3D decals, authentic \`130%\`–\`150%\` walking and vehicle speed boosts, water-building support, orchard soil rules, blueprint export, and save persistence. *(Est. ~2d by hand / ~20m AI)*
- **Procedural cliffs & Cliff explosives:** Enabled procedural planet-themed 3D cliffs across Nauvis, Vulcanus, Gleba, and Fulgora (with Map Exchange String settings, guaranteed clear starting areas, zero cliffs on Aquilo, rail-ramp clearance, and permanent clearing via Cliff explosives or construction bots). *(Est. ~2.5d by hand / ~25m AI)*

## [1.81.0] - 2026-12-06 ([#105](https://github.com/shthed/capygame/pull/105))

- **Full Factorio 2.0/2.1 Space Age blueprint compatibility:** Upgraded blueprint import and export to cover all \`111\` live Capytorio buildings, 16-direction and elevated rails, per-tier underground belts, item/recipe quality, module requests, circuit & copper power wires, combinator/lamp/speaker/display/logistic-chest settings, train schedules/groups/interrupts, ground tiles, snap-to-grid, nested blueprint books, and interactive **Blueprint Parameterization** prompts on paste (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~3d by hand / ~25m AI)*
- **Combinator input/output terminals & power-switch wiring:** Circuit networks now distinguish combinator input vs. output wire terminals (enabling 1-tick self-feedback combinator clocks) and preserve explicit copper pole and power-switch links across saves. *(Est. ~1d by hand / ~10m AI)*

## [1.80.0] - 2026-12-06 ([#104](https://github.com/shthed/capygame/pull/104))

- **Full mouse-only desktop play:** You can now play Capytorio smoothly on desktop without touching the keyboard—left-drag with Hand/Inspect, building tools, vehicles, trains, UFO flight, or Remote View for a floating virtual joystick; middle-drag to move with any tool; right-drag on empty ground to move while keeping smart-drag tools equipped; quick right-click (or click the active Quickbar slot) to return to Hand/Inspect; and in 3D Chase camera, left-drag to walk and right-drag to orbit. *(Est. ~1d by hand / ~12m AI)*
- **Hold-to-fire, UFO Boost & right-click reverse rotate:** Added press-and-hold continuous firing on the vehicle **Fire** button, a holdable **Boost** button during UFO air flight, and right-click counter-clockwise rotation on Quickbar and Blueprint rotate buttons. *(Est. ~3h by hand / ~5m AI)*

## [1.79.0] - 2026-12-06 ([#102](https://github.com/shthed/capygame/pull/102))

- Upgraded Capytorio turret defense so Laser turrets emit continuous, rapid-fire 3D beams that pop all stolen items off Sausage Dogs and immediately extinguish when a dog retreats, while Gun, Laser, Flamethrower, Tesla, Rocket, and Railgun turrets intelligently split targets across separate enemies in range and never fire on retreating dogs. *(Est. ~1d by hand / ~12m AI)*
- Added a **Deconstruct** mode (\`[Alt+D]\`) to the Copy/Cut/Paste toolbar with independent **Buildings**, **Trees** (mass chopping), and **Ground Items** (collecting fallen items without touching belt items) toggles, and enabled dropped items and fruit falling from chopped trees to land directly onto transport belts and ride downstream like inserter-placed items. *(Est. ~1.5d by hand / ~18m AI)*
- Refined Capybara underground belt suction so players only enter an underground belt when sitting idle and dragged in by a moving belt, and attempting to move while inside immediately exits from the exit belt; added an FFF-426-inspired **Map Search** tool (\`[Ctrl+F]\` or Remote View **Find**) to search ore patches, oil fields, buildings, assemblers by active recipe, train stops, and chests with 3D highlight beacons and live-updating pinned resource counts. *(Est. ~2d by hand / ~25m AI)*

## [1.78.0] - 2026-12-06 ([#103](https://github.com/shthed/capygame/pull/103))

- Cleanly split **Earth** (\`1.00 AU\`, Forest Games home world with Moon and procedural blue-marble globe) and **Nauvis** (\`1.24 AU\`, Capytorio starting planet rendered 100% with Factorio mapgen and zero Forest hemisphere), replacing the legacy opposite-hemisphere toggle with a 6-planet CapySol orbital navigation bar (\`Vulcanus\`, \`Earth\`, \`Nauvis\`, \`Gleba\`, \`Fulgora\`, \`Aquilo\`) and full 3-phase interplanetary UFO transfers between Nauvis (or any Space Age world) and Earth. *(Est. ~1.5d by hand / ~25m AI)*
- Strictly isolated Capytorio Factory mode from Earth's Forest Games so booting or playing Capytorio never shows or loads \`ForestDistrictBuilders\`, the \`4.24 MB\` Rapier3D physics worker, Earth PBR textures, Alpine mountains, Woodland grove, or the legacy Forest ocean (\`camera.position.x < 680\`) unless the player explicitly flies their UFO to Earth and lands. *(Est. ~1d by hand / ~15m AI)*

## [1.77.1] - 2026-12-06 ([#101](https://github.com/shthed/capygame/pull/101))

- Fixed WebGL2 \`GL_INVALID_VALUE\` errors during async PBR texture upgrades by disposing \`2x2\` placeholder storage before resizing \`DataTexture\`s, eliminated multi-second D3D11 shader recompile stalls by restricting \`RectAreaLight\` to the \`ultra\` preset and deduplicating shader warmup by program signature, froze static archipelago matrices and hidden Forest NPC matrix updates, and switched scale-band thumbnails to non-blocking async \`toBlob\`. *(Est. ~1.5d by hand / ~20m AI)*
- Plugged confirmed WebGL, worker, and memory leaks across Sanctuary placement ghosts, Capytorio per-instance machine materials and inactive machine pools, fallback terrain preview workers, \`SeamlessUniverseSimulator\` diorama disposal, \`AudioService\` lifecycle listeners, and derived item metadata caches; optimized Capytorio empty bot/circuit ticks, revision-gated static rail rendering, conditional fluid pipe uploads, lazy terrain kernel compilation, and \`CapyGameView\`/\`CapytorioHud\` memoization and pointermove layout caching. *(Est. ~1d by hand / ~15m AI)*

## [1.77.0] - 2026-12-05 ([#100](https://github.com/shthed/capygame/pull/100))

- **100% live Capypedia catalog (379/379 entries):** Implemented the final four missing Factorio 2.1.26 items with full gameplay, save persistence, inspector controls, and custom 3D models (\`84\` total): **Portable fusion reactor** (\`4x4\` armor/vehicle equipment delivering \`2.5 MW\` continuously), **\`2x2\` Power switch** (manual and circuit-controlled copper breaker with red/green status LED), **\`1x1\` Programmable speaker** (circuit alerts and musical pitch synth with \`Test Chime\` / \`Cycle Pitch\`), and **\`1x1\` Display panel** (conditional circuit icon/label rules and Alt-Mode icon rendering), while marking all \`7\` already-live items and technologies as active (\`111\` live placeables, \`249\` live recipes, \`74/74\` live technologies). *(Est. ~3d by hand / ~25m AI)*

## [1.76.0] - 2026-12-05 ([#98](https://github.com/shthed/capygame/pull/98))

- Added a **Max Sausage Dog Length** gameplay slider (\`2\`–\`63\` segments, default \`24\`) in **Settings -> Capytorio** so players can configure how long Meadow Sausage Dogs grow before heading home, with live runtime cap enforcement, full \`64\`-node PBD spine support, and \`version: 7\` save persistence. *(Est. ~4h by hand / ~8m AI)*
- Upgraded wild **Sausage Dog Kennels** into interactive chests: returning full dogs now walk into the south Kennel doorway and disappear inside segment-by-segment while depositing all carried items into the Kennel chest (collectible via the Kennel Inspector UI, walking nearby, pressing \`[E]\`, or adjacent Inserters, and preserved on Gleba wild kennel capture). Kennels grow visually in proportion to fullness, warm toward treasure gold, and spawn progressively more dogs as they fill until reaching their \`200\`-item soft limit—at which point spawning pauses and a pulsing golden ground halo, floating \`!\` 3D beacon, and clickable HUD alert prompt the player to collect their items, while returning dogs still enter and overfill freely with no hard cap. *(Est. ~2d by hand / ~25m AI)*

## [1.75.0] - 2026-12-05 ([#99](https://github.com/shthed/capygame/pull/99))

- Added a **Capytorio Performance** Capypedia guide (\`capytorio_performance\`) documenting all Graphics settings, Capytorio dynamic zoom-out Level of Detail presets/sliders/6-tier FPS shedding, Auto Opt & Simulation UPS, and how per-alert CPU/GPU diagnostic reports work and what every section means. *(Est. ~6h by hand / ~10m AI)*
- Removed the redundant "Select any specific line / Select All" helper bar from the Alert Diagnostic & Debug Log modal and added a direct **Capytorio Performance Guide** button linking straight into Capypedia. *(Est. ~2h by hand / ~5m AI)*

## [1.74.1] - 2026-12-05 ([#97](https://github.com/shthed/capygame/pull/97))

- Upgraded Capytorio pause (\`[P]\` or **Menu -> Pause**) to a non-blocking interactive simulation freeze: instead of displaying the full-screen blurred **Simulation Paused** modal, Capytorio now shows only a small amber paused icon button in the top-right corner (tap or press \`[P]\` to resume) and freezes belts, inserters, production, power/fluid/heat/day-night ticks, trains/vehicles, bots, Sausage Dogs, fallen trees, and machine animations while keeping camera orbit/pan/zoom, walking, Remote View, inspection, building, rotating, demolishing, blueprints, and Undo/Redo fully usable. *(Est. ~6h by hand / ~12m AI)*

## [1.74.0] - 2026-12-05 ([#96](https://github.com/shthed/capygame/pull/96))

- Added full per-alert CPU/GPU diagnostic report capture for every frame-drop performance alert (zero allocation on healthy frames; automatically upgrades grouped alerts when a worse spike occurs), recording the exact spike-frame CPU phase & nested Capytorio sub-phase breakdown, rebuild counters fired on that frame, bottleneck classification, primary CPU/GPU culprit summary, rolling 60-frame profiler analysis, scene/Capytorio context, and GPU draw/VRAM snapshot. *(Est. ~1d by hand / ~15m AI)*
- Made every performance alert row in the Performance & FPS Governor popover tappable to open its full diagnostic report in the scrollable debug viewer (with text selection and one-tap Copy), displayed the primary CPU/GPU culprit directly on each alert card, and updated the per-row copy button to copy the alert's full diagnostic report. *(Est. ~4h by hand / ~10m AI)*

## [1.73.1] - 2026-12-05 ([#95](https://github.com/shthed/capygame/pull/95))

- Fixed zoomed-out belt and thin-geometry aliasing by keeping real WebGL2 hardware MSAA active (\`4x\` on High/Ultra, \`2x\` on Balanced) even when SSAO depth capture is enabled (via WebGL2 \`resolveDepthBuffer\` on \`sceneCaptureTarget\`), suppressing CAS sharpening amplification on harsh 1px high-contrast edges before FXAA, and enabling full trilinear mipmapping with \`16x\` anisotropic filtering on both Capytorio belt albedo and ribbed bump textures. *(Est. ~4h by hand / ~10m AI)*

## [1.73.0] - 2026-12-05 ([#93](https://github.com/shthed/capygame/pull/93))

- **Aquilo & Shattered Planet Endgame:** Launched the frozen endgame world with Ammonia Ocean platform layering (**Ice platform** + Concrete or **Foundation**), sub-30 C building freezing thawed by **Heat pipes** and **Heating towers**, the \`5x5\` **Cryogenic plant** (\`8\` module slots, \`2.0x\` speed, Fluoroketone cooling loops, and Cryogenic science packs), **Fusion reactors** (\`10 MW\` startup, \`+100%\` neighbor bonus) powering \`50 MW\` **Fusion generators**, \`40\`-tile **Railgun turrets**, the **Solar System Edge** (\`100,000 km\`, Space Age Victory Banner) and **Shattered Planet** (\`4,000,000 km\`, Promethium asteroid harvesting, zero-gravity Promethium science packs, repairable space wear, and infinite Research productivity), plus \`4\` new 3D building models (\`81\` total) and save persistence (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~2.5w by hand / ~35m AI)*
- **Cross-planet visual & tile inspection fixes:** Cleared power-wire, rail, and building caches cleanly when switching planets so Nauvis wires never linger on Vulcanus, fixed planetary globe handoffs so zooming out on Vulcanus always shows Vulcanus rather than Earth, audited all \`102\` Space Age ground and liquid tiles (displaying accurate \`Lava\`, \`Oil Ocean\`, \`Ammoniacal Ocean\`, \`Marsh\`, and \`Water\` badges, fluid icons, Capypedia links, and glowing Vulcanus lava), and tightened underground pipe alignment. *(Est. ~1.5d by hand / ~20m AI)*

## [1.72.0] - 2026-12-05 ([#94](https://github.com/shthed/capygame/pull/94))

- Upgraded Capytorio zoom-out Level of Detail to keep full 3D factory models, curved belts, belt and spilled items, Sausage Dogs, rails/trains, wires/pipes, and 3D terrain detail rendered until they become visually sub-pixel on screen (adapting automatically to viewport resolution and camera FOV) instead of cutting off early at \`260-420 m\`, with expanded horizontal draw distances and belt/item/tree/ore instance budgets. *(Est. ~1.5d by hand / ~20m AI)*
- Added a 6-tier progressive FPS governor (60 FPS default, plus \`30/45/60/90/120/144 Hz\` and \`requestAnimationFrame\` display refresh-rate auto-detection) that steps down least-noticeable details first only when sustained FPS dips below target and restores full detail when headroom returns, configurable in **Settings -> Capytorio** with Detail Distance presets (\`Auto (Full)\`, \`High\`, \`Balanced\`, \`Classic\`), Dynamic FPS toggle, Target FPS selector, Advanced per-category max LOD height sliders, and a live LOD status badge. *(Est. ~1d by hand / ~15m AI)*

## [1.71.0] - 2026-12-05 ([#92](https://github.com/shthed/capygame/pull/92))

- **Gleba Space Age planet & Spoilage:** Launched full **Gleba** gameplay (loaded lazily on demand) featuring \`3x3\` **Agricultural towers** tending \`7x7\` Yumako, Jellynut, and timber orchards, nutrient-fueled \`3x3\` **Biochambers** (\`2.0x\` speed, \`+50%\` built-in productivity, \`4\` module slots, and Agricultural science packs), and real-time Factorio 2.0 **Spoilage** across belts, machine buffers, chests, and pockets with Quality freshness bonuses, freshness-scaled Lab research, and non-lethal egg hatching (harmless in Peaceful Mode). *(Est. ~2w by hand / ~30m AI)*
- **Captive kennels, Stack inserters, Biolabs & Marsh Hounds:** Added the \`5x5\` **Captive kennel** (captured via Capture bot rockets for Bioflux-fed egg production), **Stack inserter** 4-high belt stacking (\`240 items/s\` on Turbo belts), Nauvis-only \`5x5\` **Biolabs** (\`2.0x\` speed, \`50%\` science pack drain, \`4\` module slots), \`36\`-tile **Rocket turrets**, non-lethal **Gleba Marsh Hounds** countered by Rocket and chain-slowing Tesla turrets, \`6\` new 3D building models, and full Gleba save persistence. *(Est. ~1.5w by hand / ~25m AI)*

## [1.70.0] - 2026-12-05 ([#91](https://github.com/shthed/capygame/pull/91))

- **Fulgora Space Age planet & Lightning harvesting:** Launched full **Fulgora** gameplay (loaded lazily on demand) featuring elevated plateaus surrounded by Heavy oil oceans bridged by elevated Rail supports, 12-output **Scrap** recycling in the \`2x4\` **Recycler**, nocturnal \`180 s\` lightning storms harvested into Accumulator banks by **Lightning rods** (\`15\`-tile radius) and **Lightning collectors** (\`25\`-tile radius), and non-destructive \`2.5 s\` machine overload stuns plus playful Capybara static-fur hops outside storm cover. *(Est. ~1.5w by hand / ~25m AI)*
- **Electromagnetic plants, Tesla turrets & Mech armor:** Added the \`4x4\` **Electromagnetic plant** (\`+50%\` built-in productivity, \`5\` module slots, Electromagnetic science packs, and upgraded electronics crafting), \`4x4\` chain-lightning **Tesla turrets**, **Mech armor** jetpack hovering over liquids and buildings (\`10x12\` grid), enemy-free Fulgora rules, \`4\` new 3D building models, and full Fulgora save persistence. *(Est. ~1w by hand / ~20m AI)*

## [1.69.0] - 2026-12-05 ([#90](https://github.com/shthed/capygame/pull/90))

- **Vulcanus Space Age planet & Molten metallurgy:** Launched full **Vulcanus** gameplay (loaded lazily on demand) where Offshore pumps draw \`1,500 C\` Lava from volcanic shorelines, Pumpjacks tap Sulfuric acid geysers, \`5x5\` **Big mining drills** extract Tungsten ore with \`50%\` resource drain, \`5x5\` **Foundries** cast Molten iron, Molten copper, Steel, Tungsten plates, and Metallurgic science packs with \`+50%\` built-in productivity, and \`60 items/s\` **Turbo transport belts**, \`11\`-tile Turbo underground belts, and Turbo splitters accelerate megabase logistics. *(Est. ~1.5w by hand / ~25m AI)*
- **Artillery & Lava Mega-Sausage-Dogs:** Added \`224\`-tile **Artillery turrets** and coupled **Artillery wagons** alongside outer Vulcanus territories patrolled by \`64\`-segment non-lethal **Lava Mega-Sausage-Dogs** that glide across lava, hoard Tungsten and Calcite, drop their entire stash onto dry rock when shrunk to 3 segments, and permanently retire so you can claim outer territories safely (with \`7\` new 3D models and full save persistence). *(Est. ~1w by hand / ~20m AI)*

## [1.68.3] - 2026-12-05 ([#89](https://github.com/shthed/capygame/pull/89))

- Fixed Capytorio orbital navigation, Remote View, and UFO flight controls: stopped parent re-renders from canceling Hold-Home fast dives or sticking button highlights, kept Space Platforms in deep-space void and remote planets on their own sky/globe in Remote View, prevented Forest hemisphere orbit zooms from triggering forced landing too early, aligned mouse-look pitch limits across Solar System and orbital views, cleared stale flight-assist flags on mode/orbit transitions, fixed world-space near-surface daylight shading, and eliminated inner-4 macro terrain double-baking and overview cache wipes on planet switches. *(Est. ~1.5d by hand / ~25m AI)*
- Fixed WebGL2 GPU timer query ring-buffer desync and no-timer render-submit backpressure classification in the Auto GPU Optimizer, allowed manual trains on parallel twin tracks to pass without bumper dead-stops while blocking disconnected cross-track coupling and rotating reversed locomotives 180 degrees, and hardened the Science & Labs autopilot tutorial (respecting manual player research switches, fixing cross-stage Undo and re-run Lab anchors, and adding bounded raw-resource stall guards). *(Est. ~1.5d by hand / ~25m AI)*

## [1.68.2] - 2026-12-05 ([#88](https://github.com/shthed/capygame/pull/88))

- Hardened Capytorio multi-planet saves and Settings storage compaction: fixed circuit-wire machine ID preservation during compaction, preserved blueprints, equipment grids, active research progress, and quickbar pins across planet switches and background-worker recalls, persisted turning Alt Mode off across reloads, added inline confirmation plus IndexedDB megabase compaction and multi-tab revision synchronization to the Storage Space Analysis panel, and guarded async saves against overwriting newer resets or imports. *(Est. ~1.5d by hand / ~25m AI)*
- Fixed pre-load planet switching on fresh saves, added safe texture fallbacks if background texture baking fails, cleaned up background worker lifecycles, moved Space Platform modules to lazy on-demand loading, and updated privacy policy storage disclosures. *(Est. ~6h by hand / ~15m AI)*

## [1.68.1] - 2026-12-05

- Added a maintainer workflow for replying to public community feedback issues, with an automatic privacy scan on every reply before it is posted. *(Est. ~2h by hand / ~10m AI)*

## [1.68.0] - 2026-12-05

- Closed the Capytorio multi-planet background worker save gap and orbit/landing persistence bugs: offloaded planets now isolate per-planet terrain kernels and stream periodic checkpoints so synchronous and unload saves always include background worker progress, returning to an offloaded planet preserves player pocket inventory and unlocked research, non-Nauvis and cleared-kennel machines survive hydration intact, and non-factory stats saves can no longer clobber active factories or newer IndexedDB overflow pointers. *(Est. ~2d by hand / ~35m AI)*
- Compacted Capytorio v7 saves (omitting empty buffers/belts, default variants/tiers/lanes, and duplicated secondary-surface shared research/blueprints/pockets) and minified procedural world config storage to significantly shrink browser storage usage while keeping 100% backward compatibility with existing v7 saves. *(Est. ~1d by hand / ~20m AI)*
- Added a **Storage Space Analysis** panel to **Settings -> Saves & App** showing exact total save storage across \`localStorage\`, \`IndexedDB\`, and \`sessionStorage\`, itemized per-category and per-planet Capytorio breakdowns, and a one-click safe **Compact** button to reclaim legacy keys, stale IndexedDB revisions, and verbose defaults. *(Est. ~1.5d by hand / ~25m AI)*

## [1.67.5] - 2026-12-05

- Updated the **Land in Capytorio** (and **Land on <Planet>**) button to use the new cloud-free low-orbit zoom-in landing sequence: orbital descent smoothly aligns overhead at ~11,180 km, hands off seamlessly into high-altitude \`air_flight\` over the Landing Pad, zooms smoothly down through the unified globe and clipmap renderer to ground level, and completes physical UFO touchdown and disembark automatically. *(Est. ~4h by hand / ~10m AI)*

## [1.67.4] - 2026-12-05

- Fixed the sharp camera-angle and UFO flip jump cut when transitioning above 10,000 km between high-altitude surface flight and orbital spaceflight: removed the 1.18 rad Capytorio orbital pitch clamp cap, smoothly aligned angled orbital descents overhead before handing off into high-altitude flight, blended UFO saucer attitude smoothly between level flight and spaceflight chase orientation, and matched the high-altitude planet focal center across the handoff boundary. *(Est. ~1d by hand / ~15m AI)*

## [1.67.3] - 2026-12-05

- Unified Capytorio UFO ground-to-orbit zoom and orbital descent with the new cloud-free low-orbit globe zoom (~11,180 km), keeping the tangent-locked planet globe, sapphire Rayleigh limb glow, scaled Milky Way stars, overhead framing, and crisp log-space altitude damping seamless all the way from ground takeoff into orbital spaceflight, Solar System view, and back down to landing. *(Est. ~1d by hand / ~20m AI)*

## [1.67.2] - 2026-12-05

- Expanded Capytorio on-foot zoom smoothly past 259 km all the way to full low-orbit globe framing (~12,610 km) without auto-entering orbital UFO flight, complete with log-space altitude camera smoothing, depth-occluded curved planetary globe, sapphire Rayleigh horizon limb glow above 630 km, properly scaled Milky Way stars, thousands-formatted km altitude readouts, and an accelerated Hold-Home fast dive back to the UFO. *(Est. ~1d by hand / ~20m AI)*

## [1.67.1] - 2026-12-05

- Fixed the high-altitude zoom-out blue screen bug by locking the curved planetary globe tangent to ground level across 32 km--260 km+ surface views, suppressing additive Rayleigh washout when looking down, preventing background off-planet map bakes from starving coarse macro clipmap rings, and synchronously baking center macro chunks directly under the camera on frame 1. *(Est. ~1.5d by hand / ~25m AI)*
- Removed cloud strata across Capytorio clipmaps, planetary globes, and world skies so planetary land stays unobstructed and sharp from high altitudes. *(Est. ~3h by hand / ~10m AI)*
- Added live camera view altitude inline next to the map coordinates in Capytorio's top-right info window so altitude reads out continuously while zooming on foot, in Remote View, or flying the UFO. *(Est. ~2h by hand / ~10m AI)*

## [1.67.0] - 2026-12-05

- Calibrated the orbit-to-surface planet shader and clipmap ring handoff (removing double tonemapping, matching linear Rayleigh haze and daylight exposure, unifying the 32 km globe activation altitude, and fixing world-space orbital pyramid anchor alignment) so planetary surface textures stay seamless from ground level to orbit and back. *(Est. ~2d by hand / ~35m AI)*
- Massively expanded on-foot Capytorio zoom out to Low Earth Orbit (~260 km) without auto-entering orbital flight; tapping **Home** runs the capybara flush up to touching the UFO so **Board** is immediately ready, while holding **Home** rapidly dives the camera back down as you return. *(Est. ~1d by hand / ~20m AI)*
- Upgraded zooming out from planet orbit into a top-down **Solar System Map** with labelled planets and orbital rings (tap any planet to fly straight to its orbit, or keep zooming out smoothly to Galaxy and Multiverse space), paired with the orbital space flight menu (\`Solar\`, \`Vulcanus\`, \`Nauvis\`, \`Gleba\`, \`Fulgora\`, \`Aquilo\`) for instant solar-map or planet selection. *(Est. ~1.5d by hand / ~35m AI)*

## [1.66.0] - 2026-12-05 ([#81](https://github.com/shthed/capygame/pull/81))

- **Orbital Rocket Silos & Cargo Landing Pads:** Upgraded Capytorio's **Rocket silo** to an authentic \`9x9\` orbital launch complex (\`50\` Rocket parts per launch, \`1,000 kg\` payload limits, auto-fulfill requests, and Space platform starter packs) paired with \`8x8\` **Cargo landing pads**, chained \`4x4\` **Cargo bays** (\`+20\` slots, \`+2\` drop-pod hatches), directional unloading bays for direct inserter-to-belt extraction, and automated orbital drop-pod deliveries. *(Est. ~1w by hand / ~20m AI)*
- **Buildable zero-gravity Space Platforms:** Added buildable orbital **Space Platforms** (loaded lazily on demand) with conductive foundation decks, \`8x8\` **Space platform hubs**, **Asteroid collectors** harvesting drifting asteroid chunks, **Crushers**, zero-gravity Space science pack production, daisy-chainable dual-propellant **Thrusters** with continuous solar scaling across all 5 planets (\`600%\` Vulcanus down to \`60%\` Aquilo), and live 3D orbital markers across CapySol. *(Est. ~1.5w by hand / ~25m AI)*
- **Trigger Technologies & Instant Remote View:** Added Factorio 2.1 gameplay Trigger Technologies (unlocking via crafting, building, mining, capturing, or orbital launches), Instant **Remote View** (**\`M\`**) for inspecting and managing distant planets without moving your Capybara, \`7\` new 3D space building models (\`60\` total), and backward-compatible multi-planet save persistence (see [Capytorio Reference](./CAPYTORIO.md)). *(Est. ~1w by hand / ~20m AI)*

## [1.65.0] - 2026-12-05

- Added full manual train driving in Capytorio: press \`Enter\` (or click **Board Train** / **Board & Drive**) to board and exit locomotives onto dry ground, use \`W\`/\`S\` to accelerate, brake, and reverse, and steer upcoming rail Y-junctions with \`A\`/\`D\` (with a live 3D switch chevron and HUD driving bar). *(Est. ~2d by hand / ~40m AI)*
- Added directional head-and-tail wagon auto-coupling when placing rolling stock on connected tracks plus explicit **Couple (\`G\`)** and **Decouple (\`V\` or Train Inspector car-split dividers)** controls with visible 3D steel coupler drawbars between cars. *(Est. ~1.5d by hand / ~30m AI)*
- Upgraded the Rail Planner to a blueprint-style lock-and-confirm workflow so clicking or dragging locks a translucent ghost rail in place where you can reposition it, rotate all 16 headings (\`R\`/\`Shift+R\`), or toggle Ground/Elevated layers (\`G\`) before confirming via the **Build Rail** toolbar button (\`Enter\`). *(Est. ~1.5d by hand / ~25m AI)*

## [1.64.0] - 2026-12-05

- Added the **Science & Labs Autopilot Tutorial** in Capytorio, which adopts an existing Starter Factory (or auto-bootstraps Starter first on a fresh map) to build a powered 4-Lab dual-corridor array and automate Red, Green, and Military science packs across any Nauvis seed. *(Est. ~3d by hand / ~1h AI)*
- Kept player research choice completely intact with an inline Military Tech unlock gate (\`stone_wall\`, \`military\`, \`steel_processing\`, \`military_2\`) offering direct **Open Tech (T)** and optional **Queue Prereqs** controls before automatically expanding into Steel smelting, Piercing Rounds, Grenades, Stone Walls, and Military Science. *(Est. ~1d by hand / ~20m AI)*

## [1.63.2] - 2026-12-04

- Fixed Capytorio player pathfinding and dense-forest weaving with neighbor-aware trunk squeezing, tangential trunk gliding, and tree-aware A* routing so the capybara never gets stuck in thick groves. *(Est. ~4h by hand / ~15m AI)*
- Upgraded Meadow Sausage Dog navigation and collision squeezing so dogs smoothly steer around and slip through adjacent building seams and diagonal corners like the player while keeping stone walls, gates, and water impassable. *(Est. ~4h by hand / ~15m AI)*
- Renamed the \`Boop / Shoo\` action button to \`Boop\` and enabled press-and-hold (button or \`Space\`) rapid booping to sweep through all nearby Sausage Dogs. *(Est. ~1.5h by hand / ~10m AI)*
- Updated OpenGraph, Twitter, and structured social-preview metadata so shared links on Discord and social apps display as **Capytorio** without the old banner image. *(Est. ~30m by hand / ~5m AI)*

## [1.63.1] - 2026-12-04

- Repositioned Capytorio action toasts (such as \`"Undid: ..."\`) directly beneath the top-left Undo/Redo bar so they never obscure Undo, Redo, or Planet controls on narrow mobile screens. *(Est. ~1h by hand / ~5m AI)*
- Improved Capytorio tutorial interactivity by keeping the Inspect tool active throughout running tutorials, letting players walk around and inspect machines near the active step without interrupting autopilot, auto-pausing if the player walks too far away (\`> 35 m\`), and auto-resuming once they return near the target beacon and settle idle. *(Est. ~4h by hand / ~15m AI)*

## [1.63.0] - 2026-12-04

- Decoupled Capytorio factory simulation (fixed 60 UPS with an adaptive frame-yield scheduler and off-thread background planet worker) from 60 FPS rendering so megabases stay visually smooth while reporting live FPS, UPS, tick time, sleeping entity share, and belt transport lines in the HUD and Performance Log. *(Est. ~3d by hand / ~50m AI)*
- Accelerated factory and physics simulation with Factorio-style entity sleep/wake activation, contiguous zero-splice belt transport lines, packed numeric tile occupancy lookups, \`SpatialHashGrid2D\` broadphases for spilled items, Sausage Dogs, Kennels, and Forest static circle/OBB colliders, and early-exit hero collision passes. *(Est. ~2.5d by hand / ~45m AI)*
- Updated Meadow Sausage Dog Kennels to spawn strictly at authentic Factorio Nauvis \`enemy-base\` (\`biter-spawner\` / \`spitter-spawner\`) nest locations outside the starting area and gated raids behind an expanding active-factory pollution cloud so passive early layouts stay peaceful until real industrial emissions reach a Kennel. *(Est. ~1d by hand / ~20m AI)*

## [1.62.0] - 2026-12-04

- Offloaded four major CPU-heavy main-thread workloads to Web Workers with zero-copy transferable buffers and automatic synchronous fallbacks: Capytorio gameplay \`32x32\` chunk prefetch and WorldGen Drawer previews on the existing WASM SIMD terrain worker, procedural PBR normal/ORM/albedo baking with instant placeholder textures and in-place GPU uploads, periodic factory autosave JSON serialization and IndexedDB staging (\`capy_game_factory_idb_v1\`) while preserving multi-tab ownership and synchronous unload durability, and double-buffered Sausage Dog PBD spine and dog-vs-dog collision physics during busy raids. *(Est. ~3d by hand / ~45m AI)*

## [1.61.0] - 2026-12-04

- Implemented authentic Factorio 2.1 (FFF-377) Radius-13 curved rails (\`curved-rail-a\`, \`curved-rail-b\`, and \`half-diagonal-rail\` across all 16 headings on both ground and elevated layers) with smooth multi-slice curved track/viaduct rendering, full 2D diamond and curved crossing signal-block merging (keeping elevated overpasses independent), curve-attached regular and chain signals, and authentic rail item costs (\`1\` straight/diagonal, \`2\` half-diagonal, \`3\` per curve) across building, ghost materialization, demolition, and undo/redo. *(Est. ~3d by hand / ~1h AI)*
- Upgraded the Rail Planner to support both Factorio-style green build-arrow click-to-plan chaining on open rail ends and click-and-drag curved routing (including S-bends, 90-degree turns, 26-tile U-turns, auto-merge snapping, and elevated curve pier support), bumping serialized rails to schema v2 so pre-2.1 rail networks cleanly reset on load without affecting factory machines or inventory. *(Est. ~2d by hand / ~40m AI)*

## [1.60.8] - 2026-12-04

- Fixed the Auto GPU Optimizer on phones without a hardware GPU timer so CPU-bound frames stop lowering graphics tiers and automatically unwind prior GPU quality reductions back to Tier 1, while splitting Capytorio's world simulation profiler into depth-3 sub-phases for fallen trees, rails, vehicles, spilled items, and Sausage Dog kennels, AI, and solid collisions. *(Est. ~1d by hand / ~25m AI)*
- Sped up Capytorio's factory machine loop (skipping inert buildings and empty belts while caching neighbor links, belt curves, and drill ore lookups until factory layout changes) and cut Sausage Dog simulation and rendering overhead via cached standing-tree and solid-machine tile lookups, exact collision pass early-outs, throttled raiding target rescans, and tighter camera-coupled render LOD. *(Est. ~1.5d by hand / ~30m AI)*

## [1.60.7] - 2026-12-04

- Sausage dogs more than about 60 tiles from the Capybara now update a quarter as often (catching up on the skipped time each update) and skip dog-to-dog shoving, roughly halving the dog simulation cost with 48 raiding dogs. Nearby dogs behave exactly as before, far dogs still jam belts every frame, and the performance log now shows how many dogs are in the far band ([#86](https://github.com/shthed/capygame/pull/86)). *(Est. ~4h by hand / ~25m AI)*

## [1.60.6] - 2026-12-04

- Combined the three performance debug log tabs (Summary, Analysis, and Full Detail) and the separate Analysis button into one Debug Log containing the system summary, performance summary, CPU/GPU profiler analysis, scene context, graphics and memory telemetry, and the incident log, so one copy captures everything ([#85](https://github.com/shthed/capygame/pull/85)). *(Est. ~3h by hand / ~15m AI)*

## [1.60.5] - 2026-12-04

- Performance reports (Summary, Analysis, and Detail) now start with a full system summary: app version, Android build number, commit, build time, release channel, page URL, device, GPU, memory, scene, and sausage dog state, so every pasted report shows exactly which build and device produced it ([#84](https://github.com/shthed/capygame/pull/84)). *(Est. ~3h by hand / ~15m AI)*

## [1.60.4] - 2026-12-03

- Applied the first round of Capytorio performance quick wins found by the new district profiler: sausage dogs skip collision checks against far-away dogs and kennels and reuse tile lookups within a frame, belt items stop re-uploading empty or unused GPU buffers every frame, tree/ore props and the ground deck rebuild less often while walking, HUD snapshots stop deep-copying the blueprint library, tutorial autopilot skips repeated line-of-sight scans, and the auto-optimizer no longer lowers graphics quality when the CPU (not the GPU) is the bottleneck ([#83](https://github.com/shthed/capygame/pull/83)). *(Est. ~2d by hand / ~40m AI)*

## [1.60.3] - 2026-12-03

- Broke the in-game Performance Analysis report's "Active District Logic" line into a nested Capytorio breakdown (hero and autopilot, factory sim networks and machine loop, background planets, 3D scene sync sections, and HUD snapshots) with per-second rebuild counters and factory gauges, so slow frames can be traced to the exact subsystem on real devices ([#82](https://github.com/shthed/capygame/pull/82)). *(Est. ~1d by hand / ~25m AI)*

## [1.60.2] - 2026-12-03 ([#80](https://github.com/shthed/capygame/pull/80))

- **4x–7x faster Starter tutorial planning:** Sped up Capytorio Starter Factory layout planning so launching interactive tutorials feels snappy right away. *(Est. ~1d by hand / ~15m AI)*
- **Faster automated release checks:** Consolidated automated test runs into a faster parallel runner so pull requests and releases verify more quickly while keeping full local coverage (see [Testing & QA](./TESTING.md)). *(Est. ~1d by hand / ~20m AI)*

## [1.60.1] - 2026-12-03 ([#79](https://github.com/shthed/capygame/pull/79))

- Hardened Capytorio Meadow Sausage Dog belt jamming so upstream belts, drills, splitters, tunnels, and inserters wait cleanly behind jammed tiles without stuffing extra items, while Peaceful mode and active Autopilot tutorials immediately clear belt jams as dogs retreat home. *(Est. ~1d by hand / ~15m AI)*
- Refined underground belt tunnel suction, splitter lane routing, and open-gate navigation so dogs never get re-sucked from exit hoods across consecutive tunnel chains, avoid blocked splitter exits while honoring splitter output priority, keep smooth wall clearance while emerging underground, let Smart-Drag walk effortlessly through hero-opened Gates, and always resume cleanly whenever a tutorial pauses, undoes, or resets. *(Est. ~1.5d by hand / ~18m AI)*

## [1.60.0] - 2026-12-03 ([#75](https://github.com/shthed/capygame/pull/75))

- Completed Capytorio Milestone 2 railways and vehicle controls with a dedicated Train Inspector modal featuring Factorio 2.0 Train Groups, dynamic Fuel-Low, Wildcard, and Circuit Interrupts, and 1-tap Quick Presets alongside effortless 3-sleeper smart rail dragging, playful non-lethal train boop-hops, explicit \`Drive\` / \`[Enter]\` boarding, dual auto-target plus manual weapon firing, and detailed multi-part 3D models for Locomotives, Cargo and Fluid Wagons, Cars, tracked Tanks with rotating cannon turrets, and 8-legged IK Spidertrons. *(Est. ~1.5w by hand / ~30m AI)*
- Completed non-lethal Meadow Sausage Dog factory raids with sculpted rounded dachshund heads, floppy ears, noses, collars, wagging tails, and articulated walking millipede legs alongside activity- and pollution-scaled evolution waves (\`Small\` through \`Behemoth\`), belt snacking and physical belt jamming, playful underground belt tunnel suction and \`2x1\` splitter squeeze-through, Wall channeling and automatic Gate logic, Gun, Laser, and Flamethrower turret counterplay, on-foot Capybara Boop/Shoo, a Free Build Mode \`Spawn Raid\` test button, and 100% protected dry-land recovery for popped stolen items. *(Est. ~1.5w by hand / ~30m AI)*
- Upgraded Capytorio factory saves to schema \`v7\` (persisting railways, blueprint rail ghosts, articulated trains, vehicles, felled rolling trees, wild Kennels, and Sausage Dogs while keeping outer profile, Forest Games, and Infinite Zoom saves intact) and expanded automated verification to 30 deterministic unit suites plus full \`390px\` mobile Playwright 3D E2E coverage. *(Est. ~2d by hand / ~15m AI)*

## [1.59.7] - 2026-12-03 ([#72](https://github.com/shthed/capygame/pull/72))

- Fixed a Capytorio tutorial power-routing edge case where distant ore outposts (90+ tiles away) could be left unpowered when Big electric poles or Substations ran out mid-bridge, ensuring every tutorial outpost cleanly transitions to Medium and Small electric poles across all map seeds. *(Est. ~1d by hand / ~15m AI)*

## [1.59.6] - 2026-12-03 ([#78](https://github.com/shthed/capygame/pull/78))

- Improved long Capytorio Meadow Sausage Dog body physics with softer elastic angular compliance and sharper cornering (~62 degrees per segment) so elongated bodies curve smoothly around tight corners and U-turns without whip-snapping when bumping obstacles. *(Est. ~1d by hand / ~12m AI)*
- Added bidirectional reverse-and-forward unstuck maneuvers plus realistic 3D jumping and climbing so stuck Sausage Dogs smoothly back up with reversing millipede legs or leap up and arch cleanly over other dogs, fallen logs, and solid factory obstacles while staying out of water. *(Est. ~1.5d by hand / ~18m AI)*

## [1.59.5] - 2026-12-03 ([#74](https://github.com/shthed/capygame/pull/74))

- Streamlined pull request automation so verified changes with passing builds and full readiness checks merge and deploy automatically without waiting on manual sign-off, while keeping explicit human-review holds available for changes that need owner intervention. *(Est. ~4h by hand / ~12m AI)*

## [1.59.4] - 2026-12-03 ([#77](https://github.com/shthed/capygame/pull/77))

- Fixed Starter Factory tutorial belt routing so Iron and Copper ore/plate belts no longer cut across the open expansion area in front of off-patch smelting arrays, keeping room ahead of every smelting column clear for effortless furnace expansion. *(Est. ~4h by hand / ~15m AI)*
- Sped up Steam Power tutorial water pipe laying so long straight pipe runs lay continuously at running speed (with smooth flank walking and bulk pocket crafting in survival mode) instead of pausing slowly one pipe at a time. *(Est. ~3h by hand / ~12m AI)*

## [1.59.3] - 2026-12-03 ([#76](https://github.com/shthed/capygame/pull/76))

- Gave every Capytorio Meadow Sausage Dog body segment its own pair of articulated walking legs and paws that ripple in a traveling millipede-style gait wave from chest to tail, matching the elongated Forest Sanctuary Capybara dachshund body as dogs grow longer carrying oranges. *(Est. ~4h by hand / ~10m AI)*

## [1.59.2] - 2026-12-03 ([#73](https://github.com/shthed/capygame/pull/73))

- Fixed a Three.js environment lighting blur clipping warning during startup by keeping the prefiltered studio-and-sky reflection blur radius within the GPU's 20-sample Gaussian limit, preventing reflection banding artifacts and console noise. *(Est. ~1h by hand / ~5m AI)*

## [1.59.1] - 2026-12-03 ([#71](https://github.com/shthed/capygame/pull/71))

- Fixed Google Analytics 4 reporting by switching Consent Mode v2 to region-aware defaults that stay cookieless in the EEA, UK, and Switzerland while enabling first-party analytics elsewhere so live and standard dashboards populate without ad tracking or cookie banners. Added app-level event tagging, \`?ga_debug=1\` DebugView support, and updated the Privacy Policy and Settings disclosures. *(Est. ~4h by hand / ~10m AI)*

## [1.59.0] - 2026-12-03 ([#63](https://github.com/shthed/capygame/pull/63))

- Added live 2x3 Flamethrower turrets with oil-only rear passthrough pipe connections (accepting Crude, Heavy, and Light oil while blocking water or steam in any placement order), swiveling projector nozzles, and directional fire-cone counterplay that pops stolen oranges off Meadow Sausage Dogs without hurting factory buildings. *(Est. ~3d by hand / ~20m AI)*
- Added Factorio Map Exchange String round-trip support and World Gen controls for Peaceful Sausage Dogs (\`peaceful_mode\`) and Sausage Dog Kennel Frequency (\`enemy-base\` / \`no_enemies_mode\`), letting players tune wild Kennel density or import peaceful worlds seamlessly. *(Est. ~1.5d by hand / ~12m AI)*
- Promoted remaining Milestone 2 combat and defense recipes (\`Flamethrower\`, \`Flamethrower ammo\`, \`Cannon shell\`, \`Rocket launcher\`, \`Spidertron remote\`, \`Uranium rounds magazine\`, \`Nightvision\`, \`Energy shield\`, and \`Coal liquefaction\`) to live status and made \`Spidertron\` 100% craftable on Nauvis. *(Est. ~1d by hand / ~10m AI)*

## [1.58.1] - 2026-12-03 ([#70](https://github.com/shthed/capygame/pull/70))

- Replaced segmented Sausage Dog torso capsules with a smooth, continuous curved dachshund body that flows seamlessly from chest to rump around tight turns with zero seams, gaps, or zig-zag offsets while keeping carried oranges aligned cleanly along the spine. *(Est. ~1d by hand / ~12m AI)*

## [1.58.0] - 2026-12-03 ([#69](https://github.com/shthed/capygame/pull/69))

- Fixed \`CapytorioRailRenderer\` world-origin alignment (\`CAPYTORIO_WORLD_ORIGIN_X/Z\`) and camera culling so 3D railways, elevated viaducts, signals, trains, and drivable vehicles render directly on Capytorio Island right where you build them. *(Est. ~1d by hand / ~10m AI)*
- Added effortless Factorio-style Smart Rail Dragging drawn live as translucent 3-sleeper ghost tracks: hover with the Rail tool to see a live ghost rail under your cursor, hold-drag to route smooth 16-direction curves and elevated overpasses with auto-inferred headings, existing-rail tangent snapping, \`[R]\` mid-drag heading rotation, \`[G]\` Ground/Elevated toggle, and \`Shift\`-drag (or low-stock fallback) for persistent blueprint rail ghosts saved in \`v6\` saves with zero HUD clutter. *(Est. ~4d by hand / ~25m AI)*

## [1.57.0] - 2026-12-03 ([#67](https://github.com/shthed/capygame/pull/67))

- Enforced strict 3D solid-body collision physics across Capytorio so the Capybara player and Meadow Sausage Dogs can no longer pass through each other, their own elongated dachshund bodies, wild Kennels, standing grove trees, felled rolling logs, solid buildings, water shorelines, or the parked UFO. *(Est. ~1.5d by hand / ~20m AI)*

## [1.56.0] - 2026-12-03 ([#60](https://github.com/shthed/capygame/pull/60))

- Added 16-direction ground and elevated railways with a Factorio 2.0 Smart Rail Planner that auto-routes smooth curved tracks and inserts concrete ramps and viaduct piers over buildings and water once Elevated Rails is researched. Includes a quick Ground/Elevated layer toggle (\`[G]\` or HUD button) designed for both desktop and narrow mobile screens. *(Est. ~1.5w by hand / ~25m AI)*
- Added automated rail block partitioning and deadlock-safe regular and chain signals (\`Green\`, \`Yellow\`, \`Red\`, and \`Blue\` states), plus articulated multi-car trains with Locomotives, Cargo wagons, and 50,000-unit Fluid wagons that dock with station pumps and support Train Groups and dynamic Fuel-Low, Wildcard, and Circuit Interrupts. *(Est. ~1.5w by hand / ~25m AI)*
- Added drivable Cars, armored Tanks with pivot steering and tree-clearing treads, and 8-legged IK Spidertrons that step smoothly over factory buildings, belts, pipes, and shallow water and follow autonomous remote waypoints. Press \`[Enter]\` or tap the vehicle button to hop in and drive with WASD or the mobile touch joystick. *(Est. ~1w by hand / ~20m AI)*

## [1.55.1] - 2026-12-03 ([#68](https://github.com/shthed/capygame/pull/68))

- Fixed assembling machines so crafted items stay in their internal output buffer instead of auto-ejecting directly into adjacent storage chests or belts, matching authentic Factorio logistics where inserters must extract finished goods into provider chests, storage chests, belts, or downstream machines. *(Est. ~1d by hand / ~15m AI)*
- Updated the Smart Starter Factory tutorial Mall with dedicated output inserters feeding the Transport belt and Inserter pickup chests so every assembling machine in the tutorial uses authentic inserter extraction. *(Est. ~1d by hand / ~15m AI)*

## [1.55.0] - 2026-12-03 ([#66](https://github.com/shthed/capygame/pull/66))

- Refactored Capytorio's autopilot tutorial planners onto a shared modular spatial core and unified belt, fluid pipe, heat pipe, power pole, and walking pathfinder so all future Space Age stage tutorials build on one tested foundation. *(Est. ~3d by hand / ~25m AI)*
- Added a declarative parametric blueprint stamp engine and a data-driven production ratio solver with live factory bottleneck auditing, laying the groundwork for an intelligent guided-tour and factory-optimizer agent all the way to the Shattered Planet endgame. *(Est. ~4d by hand / ~25m AI)*

## [1.54.2] - 2026-12-03 ([#65](https://github.com/shthed/capygame/pull/65))

- Scaled Capytorio Meadow Sausage Dogs, their articulated dachshund spines, and wild Kennels up to match the Capybara player's world-space height and bulk so pups feel eye-to-eye on the meadow while keeping carried oranges authentic fruit size perched snugly on their backs. *(Est. ~2h by hand / ~8m AI)*

## [1.54.1] - 2026-12-03 ([#64](https://github.com/shthed/capygame/pull/64))

- Configured the default cookieless Google Analytics 4 tag for production builds on \`capyboop.com\`, keeping zero \`_ga\` cookies via Consent Mode v2 while honoring the in-game **Anonymous Analytics** opt-out toggle, browser privacy signals, and custom environment overrides. *(Est. ~1h by hand / ~5m AI)*

## [1.54.0] - 2026-12-03 ([#55](https://github.com/shthed/capygame/pull/55))

- Added privacy-first, cookie-less gameplay and performance analytics powered by Cloudflare Workers Analytics Engine and optional cookieless Google Analytics 4 (Consent Mode v2), measuring mode popularity, Capytorio tutorial completion, batched building placement and demolition counts, menu and drawer navigation, frame-rate health, and startup errors without storing personal data or setting analytics cookies. *(Est. ~2d by hand / ~35m AI)*
- Added an **Anonymous Analytics** toggle under *Settings -> Saves & App* (visible in both Basic and Advanced modes) and updated the Privacy Policy so players can opt out of all gameplay analytics at any time, alongside automatic suppression when Do Not Track or Global Privacy Control is enabled. *(Est. ~4h by hand / ~10m AI)*

## [1.53.0] - 2026-12-03 ([#61](https://github.com/shthed/capygame/pull/61))

- Added a dedicated pull request preview entry inside Capypedia when playing a PR preview build, opening directly from the \`PR #N\` badge or top testing banner in About CapyGame. Testers can read the PR summary, follow a clickable \`GitHub PR #N\` link, jump to the full in-game Changelog, and check off Human Testing steps right inside the game with a Refresh button for live updates. *(Est. ~1d by hand / ~20m AI)*

## [1.52.0] - 2026-12-03 ([#62](https://github.com/shthed/capygame/pull/62))

- Chopped trees in Capytorio now stay in the world as physical rolling logs instead of vanishing on harvest. Felled trees topple away from you, bounce across the meadow, roll when nudged or carried by belts, and shake loose collectible Fresh oranges onto the grass as they tumble. *(Est. ~1.5d by hand / ~20m AI)*
- Added playful non-lethal Meadow Sausage Dogs and wild Kennels across Nauvis that are irresistibly attracted to fallen oranges and rolling orange-laden trees. Sausage Dogs sprint straight toward fallen oranges, carry each collected orange visibly along their elongating dachshund spine, and cleanly pop carried oranges back onto dry land when booped by the Capybara or shooed by Gun and Laser turrets (with a live Peaceful Sausage Dogs toggle in Settings). *(Est. ~2.5d by hand / ~25m AI)*

## [1.51.0] - 2026-12-03 ([#59](https://github.com/shthed/capygame/pull/59))

- Made the version badge (\`vX.Y.Z\`) and release-channel badge (\`PR #N\` / \`BETA\`) clickable across Capypedia and diagnostic recovery screens. Clicking the version badge jumps straight to the in-game Changelog, while clicking a PR or beta badge opens the matching pull request or branch on GitHub. *(Est. ~3h by hand / ~10m AI)*
- Added all public project documentation (\`README.md\`, \`CHANGELOG.md\`, \`GAME.md\`, \`CAPYTORIO.md\`, \`TESTING.md\`, contributing/support/security guides, and licenses) into Capypedia under a new **Docs** category with lazy on-demand loading, in-document filtering, section jump links, and clickable cross-document navigation. *(Est. ~1.5d by hand / ~20m AI)*

## [1.50.2] - 2026-12-03 ([#57](https://github.com/shthed/capygame/pull/57))

- Optimized search discovery and social sharing previews for \`capyboop.com\` by adding real \`robots.txt\` and \`sitemap.xml\` crawler files, plain-English page titles and descriptions, Open Graph and Twitter preview cards, structured \`schema.org\` game metadata, and canonical links on the home, Privacy Policy, and Terms of Service pages. *(Est. ~3h by hand / ~10m AI)*

## [1.50.1] - 2026-12-02 ([#56](https://github.com/shthed/capygame/pull/56))

- Moved the Capytorio tutorial autopilot window to a compact top-left dock on desktop screens and collapsed the playback speed buttons into a single speed dropdown so controls stay on one crisp row and leave the center viewport unobstructed while the tutorial builds. *(Est. ~3h by hand / ~10m AI)*

## [1.50.0] - 2026-12-02 ([#53](https://github.com/shthed/capygame/pull/53))

- Expanded Capytorio's WebAssembly map generator from Nauvis alone to all five Space Age planets: Nauvis, Vulcanus, Gleba, Fulgora, and Aquilo. Each world renders its authentic biomes, planetary liquids (water, volcanic lava, wetlands, heavy oil oceans, and ammoniacal seas), native resource patches, and a clear landing pad around spawn. *(Est. ~4d by hand / ~25m AI)*
- Added all five planets as live orbiting 3D worlds in the CapySol solar system with real WASM-generated surface globes, custom atmospheric lighting, cloud layers, and volcanic lava glow. *(Est. ~3d by hand / ~20m AI)*
- Enabled full interplanetary UFO flight, orbiting, and landing across every planet. Launch into orbit from the surface, pick any world from the orbital Planet Flight Bar, tap a planet in the 3D solar system, or preview and fly directly from the new Planets tab in the World Generator drawer. *(Est. ~3.5d by hand / ~25m AI)*

## [1.49.2] - 2026-12-02 ([#54](https://github.com/shthed/capygame/pull/54))

- Fixed a bug where Capytorio tutorial autopilot could get stuck walking in place on a moving transport belt while pausing to place nearby buildings or poles at 1x speed. Autopilot now ignores passive conveyor push until you pause or take over, and arrival aim pauses only trigger once per build site so tutorials complete smoothly across every speed and belt layout. *(Est. ~4h by hand / ~10m AI)*

## [1.49.1] - 2026-12-02 ([#52](https://github.com/shthed/capygame/pull/52))

- Preserved clickable commit links across \`CHANGELOG.md\` when publishing to \`capyboop/capygame\`, automatically remapping every merged pull request and historical commit link to its matching commit on the public repository so readers can browse changed files for every release directly.

## [1.49.0] - 2026-12-02 ([#49](https://github.com/shthed/capygame/pull/49))

- Redesigned Iron and Copper mining and smelting in the Smart Starter Factory tutorial into easily expandable, straight-line aligned counter-flow columns. Opposing on-patch drills feed a left-aligned off-patch Splitter and counter-flow center plate belt with an inline buffer chest and underground exit, keeping the far end completely open for adding more drills or furnaces and preventing raw-ore side-loading. *(Est. ~2.5d by hand / ~40m AI)*
- Upgraded Smart Starter Factory tutorial re-runs so existing Stone mining and Stone brick setups are always adopted and never recreated, and re-running on an existing factory expands existing Iron and Copper mining and smelting lines in place instead of duplicating Stone or the Starter Hub. *(Est. ~2.5d by hand / ~40m AI)*
- Sped up tutorial belt laying across both the Smart Starter Factory and Coal Power tutorials so the Capybara runs continuously along long straight belt lines without stop-and-aim pauses, placing straight belts as fast as you can run while keeping corners crisp and readable. *(Est. ~2d by hand / ~40m AI)*
- Hardened tutorial autopilot belt dragging and emergency pole wiring so autopilot corners never retroactively weave unplanned underground belts across unrelated nearby belts or drain starter underground belt stock, and borrowing an unpowered furnace never collides with planned tiles. *(Est. ~2.5d by hand / ~45m AI)*

## [1.48.2] - 2026-12-02 ([#48](https://github.com/shthed/capygame/pull/48))

- Added clickable links to all merged pull requests and historical commit hashes in \`CHANGELOG.md\`, making it easy to jump straight from any release note to its full PR or commit on GitHub. *(Est. ~2h by hand / ~5m AI)*
- Shortened changelog entries into concise 1--3 sentence plain-English summaries describing what changed and why it helps, leaving detailed implementation notes for pull request descriptions. *(Est. ~2h by hand / ~5m AI)*
- Updated clean-room mirror export tooling so private commit URLs strip cleanly alongside PR links without creating broken links on the public mirror. *(Est. ~2h by hand / ~5m AI)*

## [1.48.1] - 2026-12-02 ([#47](https://github.com/shthed/capygame/pull/47))

- Fixed Google Drive Sign-In hanging on retries after offline or flaky connections, and preloaded sign-in when opening Save & Cloud Sync so first-click sign-in works reliably on Safari and mobile browsers. *(Est. ~4h by hand / ~10m AI)*
- Hardened canvas pointer cancellation so interrupted drags and lost touch captures reset cleanly without triggering accidental builds, demolishes, inspections, or jumps. *(Est. ~6h by hand / ~10m AI)*
- Fixed the return links inside the in-game Privacy Policy and Terms of Service modals so they navigate cleanly instead of loading a nested copy of CapyGame inside the modal. *(Est. ~2h by hand / ~5m AI)*

## [1.48.0] - 2026-12-02 ([#46](https://github.com/shthed/capygame/pull/46))

- Updated the Burner mining drill with a dedicated 3D model and one-sided ore output matching Factorio 2.1, plus a new Flip action (\`[H]\` or HUD buttons) to switch between left and right output. This makes compact opposing drill layouts easy to build and preserves flipped designs across undo, copy/paste, saves, and blueprints. *(Est. ~1.5d by hand / ~25m AI)*
- Redesigned the Coal Power Plant autopilot tutorial to build a self-powering 6-drill coal mine and a midpoint power row sized for exact boiler fuel demand, with open room to scale toward a full 1:20:40 setup. Re-running the tutorial automatically doubles the existing plant and coal mine in place instead of running duplicate belts. *(Est. ~1w by hand / ~1.5h AI)*
- Streamlined tutorial travel into a shorter single circuit and added smooth zoom-out fast walking across long distances in both Capytorio tutorials. The camera zooms back in gently on arrival so every building placement stays calm and easy to follow. *(Est. ~4d by hand / ~1h AI)*

## [1.47.1] - 2026-12-02 ([#45](https://github.com/shthed/capygame/pull/45))

- Removed the heart button above the bottom-right zoom rail to keep camera zoom and flight controls uncluttered. *(Est. ~3h by hand / ~5m AI)*
- Automatically swapped the top-right tile inspector for a compact Organs dropdown whenever you zoom in to see transparent organs, letting you jump between body systems with a single tap or pin the list open to read descriptions. *(Est. ~1d by hand / ~20m AI)*
- Adjusted organ-selection camera framing so the entire transparent Capybara stays comfortably centered on both landscape screens and narrow portrait phones. *(Est. ~4h by hand / ~10m AI)*

## [1.47.0] - 2026-12-02 ([#44](https://github.com/shthed/capygame/pull/44))

- Added fluid-network and connected-partner highlighting when selecting, hovering, or placing an underground pipe, even with Alt-mode off. Animated tunnel dashes, a pulsing beacon on the linked exit, and partner coordinates in the inspector make long underground plumbing easy to trace at a glance. *(Est. ~2d by hand / ~25m AI)*
- Added smart underground pipe dragging that automatically places paired entry and exit pipes up to 10 tiles apart, rotates the exit to match your drag direction, and chains seamlessly over longer distances. Dragging clears straight-through regular pipes while preserving T-branches and restoring pulled-back pipes if you shorten or undo. *(Est. ~3d by hand / ~30m AI)*

## [1.46.1] - 2026-12-02 ([#40](https://github.com/shthed/capygame/pull/40))

- Started frozen-world Capybara anatomy exploration and the Organs menu earlier as you zoom in, so the full transparent body and all living internal organs are clearly visible even on portrait mobile screens. *(Est. ~1d by hand / ~20m AI)*
- Redesigned the Organs menu into a compact top-right dropdown with single-tap expand/collapse, scrollable access to all 11 body systems, and quick Orbit, Pan, Reset, and Exit controls that stay clear of mobile zoom buttons and bottom toolbars. *(Est. ~1d by hand / ~20m AI)*
- Paused outside-world timers, weather, water ripples, and gameplay shortcuts whenever Anatomy Explorer is active, so zooming in to inspect organs never triggers accidental movement, builds, or combo loss. *(Est. ~1d by hand / ~20m AI)*

## [1.46.0] - 2026-12-02 ([#41](https://github.com/shthed/capygame/pull/41))

- Redesigned Iron mining and smelting in the Smart Starter-Factory tutorial to keep the ore patch clear of furnaces and smelt raw ore in a clean off-patch array. This makes it much easier for players to expand drills and furnaces later without tearing down starter layouts. *(Est. ~2.5d by hand / ~45m AI)*
- Matched tutorial autopilot walking speed to normal on-foot speed while slowing building placement to a calm, easy-to-follow pace at \`1x\`. Players can study each placement step comfortably without waiting through sluggish walks, while \`4x\` remains available for quick runs. *(Est. ~2.5d by hand / ~45m AI)*
- Added phase goals and collapsible "Why" engineering notes in the tutorial bar explaining the factory design choices behind each step across both tutorials. *(Est. ~1.5d by hand / ~30m AI)*

## [1.45.1] - 2026-12-02 ([#43](https://github.com/shthed/capygame/pull/43))

- Aligned Boiler and Heat Exchanger water consumption to Factorio's 1:10 water-to-steam ratio, so a single Offshore pump now supports up to 200 Boilers or 116 Heat Exchangers. *(Est. ~2d by hand / ~30m AI)*
- Enforced authentic fuel-slot limits, stack-based machine input/output buffers, 9x9 square Beacon coverage, and Space Age rocket-capacity signals so high-ingredient recipes and multi-fuel burners behave accurately without artificial stalls or overflows. *(Est. ~2.5d by hand / ~45m AI)*
- Fixed a rare Starter Tutorial routing bug where an underground belt exit could loop back onto itself, making automated tutorial runs more reliable across seeds. *(Est. ~1d by hand / ~20m AI)*

## [1.45.0] - 2026-12-02 ([#42](https://github.com/shthed/capygame/pull/42))

- Started fading in the Capybara's living internal organs as soon as you begin zooming in, while the entire Capybara still fits comfortably on screen. Early preloading keeps the cutaway smooth with zero pop-in. *(Est. ~1d by hand / ~15m AI)*
- Added zoom-adaptive shadows that tighten automatically as you zoom closer to your Capybara, producing crisp close-up shadows in both live gameplay and Anatomy Explorer. *(Est. ~1d by hand / ~20m AI)*
- Added visible bolted pipe couplings with live fluid sight-glasses between touching fluid buildings, plus Factorio-style Alt-mode fluid icons along filled pipes so you can spot active and dry lines at a glance. *(Est. ~1d by hand / ~20m AI)*

## [1.44.0] - 2026-12-02 ([#36](https://github.com/shthed/capygame/pull/36))

- Upgraded both Capytorio autopilot tutorials with multi-tier power-pole routing and expanded starter poles, ensuring distant ore patches and shoreline power sites stay reliably powered on any map seed. *(Est. ~4d by hand / ~1h AI)*
- Accelerated tutorial planning and enabled full Free Build Mode support in both tutorials so players can run them cleanly even with zero starter items. *(Est. ~2d by hand / ~30m AI)*
- Added a **Move** button to the top-right tile info panel to pick up and reposition any building as a ghost while keeping its recipes, modules, and settings intact, and enlarged tiny panel buttons alongside new **UI Size** and **Text Size** sliders in Settings. *(Est. ~4d by hand / ~1h AI)*
- Fixed the backwards \`Pipe to ground\` 3D model so it connects flush with regular pipes, made Inventory, Crafting, and Capypedia searches match across all categories regardless of active filters, and improved Capypedia sorting so live items appear first in progression order. *(Est. ~2d by hand / ~30m AI)*

## [1.43.0] - 2026-12-02 ([#39](https://github.com/shthed/capygame/pull/39))

- Added 3D internal biology camera exploration with smooth fly-in, 360-degree orbit, full-body panning, and micro-zoom. Zooming close or selecting an organ pauses the outside world while keeping the Capybara's living heartbeat, breathing, blood flow, and nerve impulses animated. *(Est. ~1w by hand / ~45m AI)*
- Added the interactive **Organs & Biology** menu (accessible from the HUD, menus, or \`[O]\`) to spotlight any of 11 biological systems, switch between Orbit and Pan controls, and view live heart-rate telemetry. *(Est. ~2d by hand / ~40m AI)*
- Isolated mouse, keyboard, touch-pinch, Escape, and Android Back gestures inside Anatomy Explorer so orbiting and panning never clash with building tools or the touch joystick. *(Est. ~2d by hand / ~40m AI)*

## [1.42.0] - 2026-12-02 ([#37](https://github.com/shthed/capygame/pull/37))

- Added direct links throughout Capypedia to the Official Factorio Wiki, Factoriopedia Online, and Wube Software's \`factorio-data\` source repository. Players can jump straight from any of the 351 Factorio-backed entries to official reference pages while keeping Capytorio-original entries free of broken links. *(Est. ~1.5d by hand / ~20m AI)*

## [1.41.0] - 2026-12-02 ([#38](https://github.com/shthed/capygame/pull/38))

- Added biomechanical Capybara skeletal movement with realistic joint bending and world-locked footsteps that adapt to uneven terrain with zero foot-sliding. *(Est. ~1w by hand / ~45m AI)*
- Made ground-level heat pipes walkable with reactive hot-pipe foot avoidance: your Capybara strolls calmly across cold pipes, steps into cool pockets around hot pipes, and hops playfully with steam puffs and sizzle audio over scorching grids. *(Est. ~2.5d by hand / ~45m AI)*
- Added continuous micro-zoom into a living 3D internal Capybara anatomy rig revealing flexing muscles, moving bones, a beating heart, breathing lungs, digestive organs, flowing blood vessels, and firing nerves. *(Est. ~1.5w by hand / ~1h AI)*

## [1.40.1] - 2026-12-01 ([#35](https://github.com/shthed/capygame/pull/35))

- Audited and aligned all 10 Capytorio catalog packs and simulation rules with Factorio 2.1.26 data, fixing stack sizes, rocket weights, spoilage, fuel values, power draws, footprints, and per-machine module slot limits. *(Est. ~1d by hand / ~20m AI)*
- Added authentic fuel and spent-fuel slot capacities across Nuclear reactors and all burner machines so manual loading and inserter fueling match Factorio expectations. *(Est. ~1.5d by hand / ~25m AI)*

## [1.40.0] - 2026-12-01 ([#34](https://github.com/shthed/capygame/pull/34))

- Added the Thermal Heat Network and full Nuclear Power loop, including Nuclear reactors with neighbor bonuses, Heating towers, glowing floor-level Heat pipes, Heat exchangers, Steam turbines, and Uranium mining and enrichment. *(Est. ~2w by hand / ~1.5h AI)*
- Added 5-tier Quality, Speed/Efficiency/Productivity/Quality modules, Beacons, and the Recycler so players can upgrade item quality and scale late-game factory throughput. *(Est. ~1.5w by hand / ~1h AI)*
- Added the Circuit Network with Red and Green wires, wireless Radar signal buses, and Constant, Arithmetic, Decider, and Selector combinators for automated machine gating and RGB lamp control. *(Est. ~1.5w by hand / ~1h AI)*
- Added Roboports, flying Logistic and Construction bots, all 5 Logistic chests, Upgrade and Deconstruction Planners, and Armor equipment grids with Exoskeletons and Belt Immunity. *(Est. ~2w by hand / ~1.5h AI)*
- Added a **Free Build Mode** toggle in Capytorio Settings for sandbox testing, plus pinnable Quickbar item slots, two-way chest transfers, in-place chest upgrades, and cleaner blueprint toolbar ergonomics. *(Est. ~2.5d by hand / ~45m AI)*
- Fixed an orbital UFO landing physics bug that could make the Capybara sink underground when arriving at Capytorio from space. *(Est. ~1d by hand / ~20m AI)*

## [1.39.0] - 2026-12-01 ([#33](https://github.com/shthed/capygame/pull/33))

- Split Capytorio's gameplay controller into a lazy-loaded chunk and eliminated per-frame memory allocations, keeping cold startup lean and frame rates smooth. *(Est. ~3d by hand / ~45m AI)*
- Added multi-surface background simulation support, upgraded Boilers into a dedicated building type, and added automatic IndexedDB overflow storage so large factories exceeding 1.5 MB save and export reliably without hitting browser \`localStorage\` limits. *(Est. ~1w by hand / ~1.5h AI)*
- Shipped a Factorio 2.1.25 simulation fidelity update covering unified burner fuel rules, accurate Steam turbine thermal scaling, underground belt weaving, Pumpjack richness floors, authentic chest slot counts, and data-driven tech modifiers. *(Est. ~1w by hand / ~1.5h AI)*

## [1.38.0] - 2026-12-01 ([#32](https://github.com/shthed/capygame/pull/32))

- Split Capytorio's Factorio 2.1.25 catalog into 10 lazy-fetched Lua data packs cached offline, covering Base Game, Space Age, Quality, Elevated Rails, 22 fluids, 8 planets, and non-lethal Sausage Dog factions without bloating the initial app bundle. *(Est. ~1.5w by hand / ~1h AI)*
- Upgraded Capypedia to **Capypedia 2.0**, which now loads on demand from any game mode, adds Live vs. Upcoming filters and new categories, and displays solid, fluid, and probability recipes accurately. *(Est. ~1w by hand / ~45m AI)*

## [1.37.0] - 2026-12-01 ([#29](https://github.com/shthed/capygame/pull/29))

- Added automatic window-state persistence so reloading or returning from a background mobile tab restores your open Capypedia page, Settings tab, Capytorio drawer, or inspected tile right where you left off. *(Est. ~2d by hand / ~40m AI)*
- Made holding Zoom Out (\`-\`) climb seamlessly from any surface mode all the way to the Multiverse, and upgraded holding Zoom In (\`+\`) to dive smoothly back to your exact ground position in seconds. *(Est. ~2d by hand / ~30m AI)*
- Added \`0.1x\` and \`0.5x\` slow-motion tutorial speeds, calmer reading pauses, and full tutorial step Undo so players can study, rewind, and replay autopilot actions comfortably. *(Est. ~2.5d by hand / ~40m AI)*

## [1.36.0] - 2026-12-01 ([#30](https://github.com/shthed/capygame/pull/30))

- Moved far-field Nauvis macro terrain generation into a fast off-thread WebAssembly worker and expanded the planetary terrain rings, eliminating frame drops during high-altitude flight and zooming. *(Est. ~1w by hand / ~45m AI)*
- Seamless 1:1 land-to-orbit planet transitions now shrink your exact live continents smoothly onto the curved Nauvis globe all the way into interstellar space. *(Est. ~1w by hand / ~45m AI)*
- Added realistic gravity-turn orbital launch, peaceful inertial orbital piloting, and supersonic atmospheric re-entry complete with glowing plasma bow-shock visuals, aerobraking drag, wind audio, and an inline speed indicator. *(Est. ~1w by hand / ~45m AI)*

## [1.35.1] - 2026-12-01 ([#31](https://github.com/shthed/capygame/pull/31))

- Unified the top menu bar across all three game modes into one consistent dark-glass pill cluster with a compact dropdown menu. This removes jumping header bars and duplicate buttons, keeping Undo and tile inspector panels rock-steady. *(Est. ~2.5d by hand / ~45m AI)*

## [1.35.0] - 2026-11-30 ([#28](https://github.com/shthed/capygame/pull/28))

- Added the interactive **Coal Power Plant (Autopilot)** tutorial in Capypedia, guiding players through building a self-starting coal power station and smartly adopting or repairing existing water and power setups. *(Est. ~1.5w by hand / ~1h AI)*
- Tied the UFO Landing Pad's 40 MW reactor power to the docked UFO so taking off drops pad power while keeping its Substation relay active for your coal or solar grid. *(Est. ~3d by hand / ~1h AI)*
- Polished Capybara traversal and charm: power poles are now walkable, pipes trigger vaulting hops, underground belts carry you beneath the surface, idle inserters playfully relocate you, and water triggers diving, swimming, and wet-fur shakes on shore. *(Est. ~1w by hand / ~1.5h AI)*
- Improved smart-dragging for belts, pipes, underground belts, and poles, upgraded storage chests to Factorio stack sizes with an optional auto-collect toggle, split Capypedia Tutorials into Capytorio and CapyGame guides, and added automatic stale-preview redirects and reload recovery for Beta and PR preview links. *(Est. ~3d by hand / ~1h AI)*

## [1.34.0] - 2026-11-30 ([#27](https://github.com/shthed/capygame/pull/27))

- Added Factorio-style segment-based fluid mechanics with 8 base fluids, Offshore pumps, Pumps, Storage tanks, Boilers, Steam engines, Steam turbines, Pumpjacks, Oil refineries, Chemical plants, and one-click fluid flushing. *(Est. ~2w by hand / ~1.5h AI)*
- Expanded the recipe and technology catalog with authentic oil processing, cracking, lubricant, sulfuric acid, and fluid-requiring advanced items, backed by auto-connecting 3D pipes, fluid sight-glasses, and live fluid gauges. *(Est. ~3d by hand / ~45m AI)*
- Added unified smart dragging for pipes and belts that automatically jumps obstacles with underground pairs, trots your Capybara alongside the line, and pocket-crafts replacement belts, pipes, or poles on the fly. *(Est. ~4d by hand / ~1h AI)*

## [1.33.0] - 2026-11-30 ([#26](https://github.com/shthed/capygame/pull/26))

- Added connected electrical power networks with Small, Medium, and Big electric poles, Substations, sagging 3D copper wires, blue coverage previews, and No-Power lightning alerts above unpowered buildings. *(Est. ~1.5w by hand / ~1h AI)*
- Turned the UFO Landing Pad into a built-in 40 MW Substation hub, added smart pole-drag spacing, and implemented Solar panels and Accumulators synced to Nauvis's day/night cycle with authentic power priorities. *(Est. ~3d by hand / ~1h AI)*
- Updated the Smart Starter-Factory tutorial to automatically wire electric poles across every starter mining outpost and hub. *(Est. ~1.5d by hand / ~30m AI)*

## [1.32.0] - 2026-11-30 ([#25](https://github.com/shthed/capygame/pull/25))

- Aligned Capytorio's recipes, technologies, and naming to Factorio 2.1.25, upgraded Electric furnaces to 3x3 with starter stock on the Landing Pad, and added harvestable Wood from trees. *(Est. ~4d by hand / ~1h AI)*
- Merged duplicate building and item tabs into one unified pocket inventory, polished single-tap pinning vs. full modal inspection, and cleaned up chest and Capypedia screens. *(Est. ~3d by hand / ~45m AI)*
- Made belt splitters alternate your riding Capybara across output lanes like an item, matched the day/night cycle to Factorio's 7-minute Nauvis cycle, and made the on-foot Home button walk back to wherever your UFO is parked. *(Est. ~4d by hand / ~1h AI)*

## [1.31.7] - 2026-11-30 ([#24](https://github.com/shthed/capygame/pull/24))

- Made tapping the parked UFO or Launch Pad consistently open the Landing Pad inspector instead of accidentally boarding, reserving boarding strictly for the explicit **Board UFO** button. *(Est. ~1.5d by hand / ~20m AI)*
- Allowed walking freely through belt splitters without getting stuck while keeping passive conveyor riding intact, and boosted the Landing Pad starter power core to 40 MW with a more generous starter kit. *(Est. ~1.5d by hand / ~25m AI)*
- Upgraded Starter Tutorial hero pathfinding to smooth 8-directional obstacle-avoiding movement, added streaming belt placement while crafting, and simplified the tutorial into 7 cleaner phases with safer startup handling. *(Est. ~2.5d by hand / ~40m AI)*

## [1.31.6] - 2026-11-30 ([#23](https://github.com/shthed/capygame/pull/23))

- Fixed machines overfilling their output buffers past capacity on multi-item recipes or productivity bonuses. *(Est. ~2h by hand / ~5m AI)*
- Added live input buffer capacity counts alongside output counts in the machine inspector so you can see buffer fullness at a glance. *(Est. ~6h by hand / ~15m AI)*

## [1.31.5] - 2026-11-30 ([#22](https://github.com/shthed/capygame/pull/22))

- Guaranteed that live factory progress, machine buffers, belt items, and crafting queues save synchronously before page reloads or tab switches, preventing lost progress while keeping multi-tab save conflict protection intact. *(Est. ~1d by hand / ~20m AI)*

## [1.31.4] - 2026-11-30 ([#21](https://github.com/shthed/capygame/pull/21))

- Added modular test scripts and a smart changed-file test runner so local development verifies changes much faster while CI continues running the full test suite. *(Est. ~1d by hand / ~20m AI)*
- Updated Starter Tutorial unit tests to run a fresh random map seed per run (with optional multi-seed soak runs on demand) to catch edge cases faster. *(Est. ~1d by hand / ~15m AI)*

## [1.31.3] - 2026-11-30 ([#20](https://github.com/shthed/capygame/pull/20))

- Fixed machines appearing to keep running when their output buffer is full on a backed-up belt: animations, gears, and progress now pause cleanly until space opens up, and standing nearby no longer silently drains assembler or furnace outputs. *(Est. ~1.5d by hand / ~25m AI)*
- Collapsed empty Module Sockets by default and locked Input/Output buffer heights in the machine info panel so buttons never jump around while items move. *(Est. ~6h by hand / ~15m AI)*

## [1.31.2] - 2026-11-30 ([#19](https://github.com/shthed/capygame/pull/19))

- Added internal development roadmap documentation and excluded internal planning files from public mirror exports. *(Est. ~3h by hand / ~5m AI)*

## [1.31.1] - 2026-11-30 ([#18](https://github.com/shthed/capygame/pull/18))

- Added a dedicated [\`CAPYTORIO.md\`](./CAPYTORIO.md) guide covering Capytorio's architecture, gameplay systems, controls, and save format. *(Est. ~3h by hand / ~5m AI)*
- Audited and synchronized project guides, contributor docs, and Privacy Policy storage disclosures so documentation matches live behavior. *(Est. ~2h by hand / ~5m AI)*

## [1.31.0] - 2026-11-30 ([#17](https://github.com/shthed/capygame/pull/17))

- Combined **About CapyGame** and **Interactive Tutorials** directly into **Capypedia** under a new Guide category, accessible from all three game modes with Back/Forward navigation. *(Est. ~1d by hand / ~20m AI)*
- Split Capypedia data and icons into lightweight lazy chunks so pressing **Help** from Infinite Zoom or Forest Games opens instantly without downloading heavy 3D factory bundles. *(Est. ~3d by hand / ~45m AI)*

## [1.30.3] - 2026-11-29 ([#16](https://github.com/shthed/capygame/pull/16))

- Added CI job timeouts and automatic cancellation for superseded builds on GitHub Pages and Cloudflare workflows so newer commits deploy faster without getting stuck behind stale runs. *(Est. ~6h by hand / ~10m AI)*

## [1.30.2] - 2026-11-29 ([#15](https://github.com/shthed/capygame/pull/15))

- Switched CapyGame's source code to the **PolyForm Noncommercial License 1.0.0** and original creative assets to **CC BY-NC-SA 4.0**, keeping the game free to play, study, and mod noncommercially while preventing commercial repackaging. *(Est. ~1.5d by hand / ~20m AI)*
- Updated repository licenses, contributor docs, and Terms of Service (including explicit permission for gameplay recording and streaming) to match. *(Est. ~6h by hand / ~15m AI)*

## [1.30.1] - 2026-11-29 ([\`0b42282\`](https://github.com/shthed/capygame/commit/0b42282))

- Moved the About CapyGame action buttons inside the scrollable modal body so they no longer take up permanent vertical space on mobile screens. *(Est. ~3h by hand / ~10m AI)*

## [1.30.0] - 2026-11-29 ([\`0b42282\`](https://github.com/shthed/capygame/commit/0b42282))

- Made pressing **Help** while inspecting a building open its matching Capypedia entry directly with live context. *(Est. ~4h by hand / ~10m AI)*
- Added **Place More** and **Craft +1** buttons to the building inspector so you can equip or craft additional copies of an inspected building in one tap. *(Est. ~1d by hand / ~15m AI)*

## [1.29.0] - 2026-11-29 ([\`0b42282\`](https://github.com/shthed/capygame/commit/0b42282))

- Added mobile long-press support (450 ms hold with a visual progress bar and haptic feedback) across inventory, crafting, quickbar, and recipe slots to open Capypedia entries without needing a keyboard Alt key. *(Est. ~1.5d by hand / ~25m AI)*
- Made the Capytorio **Help** button automatically open the Capypedia entry for whichever inventory item or crafting recipe is currently selected. *(Est. ~6h by hand / ~15m AI)*

## [1.28.0] - 2026-11-29 ([\`2a91f4b\`](https://github.com/shthed/capygame/commit/2a91f4b))

- Added multi-tab save conflict protection so stale browser tabs never silently overwrite newer progress or resurrect deleted saves. When two open tabs diverge, an in-app banner lets you load the latest save or explicitly keep playing in the current tab. *(Est. ~1.5d by hand / ~25m AI)*
- Unified Capytorio's Character Inventory into one deduplicated grid with Owned/All and Craftable filters, and made tapping a craft tile select it first before crafting. *(Est. ~6h by hand / ~15m AI)*

## [1.27.0] - 2026-11-29 ([\`4e03983\`](https://github.com/shthed/capygame/commit/4e03983))

- Upgraded the Smart Starter-Factory tutorial to salvage UFO supplies first, build scalable direct-insertion smelting and gear lines, rotate or split the starter hub to fit tight terrain, and route belts around obstacles with underground tunnels. *(Est. ~1.5d by hand / ~30m AI)*
- Added automatic stall recovery, upstream self-repair, walk-while-crafting, dynamic re-routing around player-built obstacles, and reuse of existing player power or smelting builds. *(Est. ~1d by hand / ~20m AI)*

## [1.26.2] - 2026-11-29 ([\`3308926\`](https://github.com/shthed/capygame/commit/3308926))

- Renamed the Settings reset button to **Delete all save data** and added an in-app confirmation dialog so players cannot accidentally wipe progress in one click. *(Est. ~2h by hand / ~5m AI)*

## [1.26.1] - 2026-11-29 ([\`92b171f\`](https://github.com/shthed/capygame/commit/92b171f))

- Improved the Starter Factory tutorial's smelting layout, batched Supply Chest trips, and redesigned the tutorial director bar for cleaner mobile readability with a single speed-cycle button. *(Est. ~1d by hand / ~25m AI)*

## [1.26.0] - 2026-11-29 ([\`92b171f\`](https://github.com/shthed/capygame/commit/92b171f))

- Allowed placing any Belt Splitter directly on top of existing belts without demolishing them first, refunding replaced belts and carried items with full Undo/Redo support. *(Est. ~1d by hand / ~15m AI)*
- Made splitters passable so riding a belt into a splitter carries your Capybara smoothly through its output lanes like an item. *(Est. ~6h by hand / ~15m AI)*

## [1.25.3] - 2026-11-29 ([#14](https://github.com/shthed/capygame/pull/14))

- Hardened the post-deploy Cloudflare smoke test to fall back cleanly to API deployment checks when Cloudflare Bot Fight Mode challenges CI probes, preventing false deployment failures while keeping bot protection active. *(Est. ~1d by hand / ~15m AI)*

## [1.25.2] - 2026-11-29 ([\`cc58456\`](https://github.com/shthed/capygame/commit/cc58456))

- Fixed Starter Tutorial layout, smelting, and belt-starvation bugs on tight Nauvis seeds so all four starter outputs produce reliably across map presets. *(Est. ~4h by hand / ~10m AI)*
- Added obstacle-avoiding hero pathfinding, automatic pause when you take manual control, and clearer mobile recovery buttons (\`Retry\` and \`World Gen\`) if a build tile is blocked. *(Est. ~1.5d by hand / ~25m AI)*

## [1.25.1] - 2026-11-29 ([\`3695e99\`](https://github.com/shthed/capygame/commit/3695e99))

- Fixed a startup shader-warmup crash when a renderer is disposed or loses WebGL context by switching to cancellable, one-material-per-frame shader compilation. *(Est. ~6h by hand / ~10m AI)*
- Renamed user-facing "Capytoriopedia" labels to **Capypedia** and removed the redundant bottom footer for a cleaner encyclopedia layout. *(Est. ~2h by hand / ~5m AI)*

## [1.25.0] - 2026-11-29 ([\`3695e99\`](https://github.com/shthed/capygame/commit/3695e99))

- Added the interactive **Smart Starter-Factory (Autopilot)** tutorial for Capytorio, which scans your live map seed and walks your Capybara step-by-step through mining, smelting, crafting, power, and automated starter production. *(Est. ~2w by hand / ~1.5h AI)*
- Included live captions, Pause/Resume, speed controls (\`1x\`/\`2x\`/\`4x\`), a 3D ground beacon, and seamless Take Over so you can keep playing with the live factory at any moment. *(Est. ~6h by hand / ~15m AI)*

## [1.24.1] - 2026-11-29 ([\`9f82491\`](https://github.com/shthed/capygame/commit/9f82491))

- Smoothed Capytorio building collisions with rounded corners and a slimmer squeeze radius so your Capybara can slip comfortably between adjacent buildings and diagonal corners without clipping inside walls. *(Est. ~1d by hand / ~20m AI)*

## [1.24.0] - 2026-11-29 ([\`d2067ee\`](https://github.com/shthed/capygame/commit/d2067ee))

- Upgraded smart belt dragging on desktop and mobile to lay gap-free straight runs and 90-degree corners in one undoable stroke, and added in-place belt-line reversal that preserves carried items at zero extra cost. *(Est. ~1.5d by hand / ~25m AI)*
- Hid the Capytorio Redo button until an action has been undone to keep the HUD uncluttered. *(Est. ~2h by hand / ~5m AI)*

## [1.23.4] - 2026-11-29 ([#13](https://github.com/shthed/capygame/pull/13))

- Enabled dedicated \`/beta/\` and per-PR \`/pull/<number>/\` GitHub Pages preview deployments with automatic preview links posted on open pull requests, making it easy to test changes live before merging. *(Est. ~1.5d by hand / ~20m AI)*
- Added automatic cleanup of closed-PR preview folders while keeping the main site and \`/beta/\` preview protected. *(Est. ~1d by hand / ~15m AI)*

## [1.23.3] - 2026-11-29 ([#12](https://github.com/shthed/capygame/pull/12))

- Fixed the Capytorio World Generator drawer resetting unsaved edits on refresh ticks, added smooth live slider previews on fresh worlds, and cached terrain kernels so switching world settings feels snappy. *(Est. ~2.5d by hand / ~40m AI)*
- Sped up GitHub Actions CI by running type-checking and unit tests concurrently before production builds. *(Est. ~2d by hand / ~30m AI)*

## [1.23.2] - 2026-11-29 ([#11](https://github.com/shthed/capygame/pull/11))

- Added dedicated third-party license attribution crediting Frank Hamand's [\`frankh/factorio-mapgen\`](https://github.com/frankh/factorio-mapgen) WASM Nauvis terrain generator (\`MIT\`) and Wube Software game-data notices across About CapyGame and repository docs. *(Est. ~3d by hand / ~45m AI)*
- Refreshed \`README.md\` into a concise indie-game overview, cleaned up unused debug screenshots, and transitioned the repository to a standard dual FOSS license structure (later updated to PolyForm Noncommercial in \`1.30.2\`). *(Est. ~1.5d by hand / ~25m AI)*

## [1.23.1] - 2026-11-29 ([#10](https://github.com/shthed/capygame/pull/10))

- Updated repository CI maintenance tooling and contributor pull request workflow guidelines so automated pull requests are cleanly structured and easy to review. *(Est. ~2.5d by hand / ~45m AI)*

## [1.23.0] - 2026-11-29 ([#8](https://github.com/shthed/capygame/pull/8))

- Added an anonymous in-game **Send Feedback** modal in About and Settings backed by a rate-limited Cloudflare Worker relay, allowing players to report bugs or suggest features without needing a GitHub account. *(Est. ~3d by hand / ~30m AI)*

## [1.22.0] - 2026-11-29 ([#9](https://github.com/shthed/capygame/pull/9))

- Added a **Capytorio Inspiration & Attribution** card in About CapyGame and Capypedia thanking Wube Software for Factorio, clarifying non-affiliation, and linking to \`wube/factorio-data\`. *(Est. ~1d by hand / ~15m AI)*
- Added direct **Report a Bug** buttons in About and Settings alongside updated Privacy Policy and Terms of Service support links. *(Est. ~4h by hand / ~10m AI)*

## [1.21.0] - 2026-11-28 ([\`effdac8\`](https://github.com/shthed/capygame/commit/effdac8))

- Completely separated Forest World from Capytorio's surface map and physics so Forest terrain and obstacles never bleed into your factory. *(Est. ~1d by hand / ~15m AI)*
- Placed Forest World on the opposite hemisphere of Capy-Earth with dual orbital beacons and a new **Other Side** orbital maneuver, letting you fly your UFO freely between both worlds from orbit. *(Est. ~1.5d by hand / ~25m AI)*

## [1.20.0] - 2026-11-28 ([\`eae27b2\`](https://github.com/shthed/capygame/commit/eae27b2))

- Fixed UFO flight orientation so the craft faces forward with natural pitch and banking, improved high-altitude framing, raised cloud decks clear of factory views, and expanded sun/moon shadow draw distance. *(Est. ~4h by hand / ~10m AI)*
- Added automatic Landing Pad touchdown when zooming down over the pad, defaulted Capytorio to the Inspect tool, scaled walking speed with camera height, and enabled the on-foot Home button to sprint back to base. *(Est. ~1d by hand / ~25m AI)*

## [1.19.1] - 2026-11-28 ([\`4ce3d5a\`](https://github.com/shthed/capygame/commit/4ce3d5a))

- Fixed the flying UFO turning transparent or disappearing at high altitudes and replaced the abrupt orbit-to-ground jump with a smooth, reversible atmospheric entry transition. *(Est. ~4h by hand / ~10m AI)*

## [1.19.0] - 2026-11-28 ([\`a2b4c46\`](https://github.com/shthed/capygame/commit/a2b4c46))

- Added automatic browser-storage location persistence so reloading CapyGame returns you to your exact last game mode, factory tile, Forest spot, or Infinite Zoom scale—even inside embedded preview frames—while still letting explicit \`#hash\` links take priority. *(Est. ~2d by hand / ~40m AI)*

## [1.18.0] - 2026-11-28 ([\`9d0d6f3\`](https://github.com/shthed/capygame/commit/9d0d6f3))

- Added shareable deep-link URL hashes (\`#factory,x,z\`, \`#zoom,level\`, and \`#forest\`) that boot straight into the requested mode and location and stay synced as you explore. *(Est. ~1d by hand / ~20m AI)*

## [1.17.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Unified the surface and space zoom controls into one pixel-locked bottom-right rail so you can hold \`-\` smoothly from ground level all the way to the Multiverse without buttons shifting underneath your thumb. *(Est. ~1d by hand / ~20m AI)*

## [1.16.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Moved the flying altitude readout into the top-right info card, moved **Home** and **Enter Orbit** onto the bottom-right icon rail, and compacted the Capytorio quickbar into a single clean row with a combined Character button for Inventory and Crafting. *(Est. ~6h by hand / ~15m AI)*

## [1.15.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Added a live flying altitude readout and locked the UFO camera smoothly to the craft across all altitudes, eliminating high-altitude sky clipping and ensuring seamless jumps from air flight into planetary orbit. *(Est. ~1d by hand / ~25m AI)*

## [1.14.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Centered UFO landings directly onto the Home Landing Pad with an animated pad deployment and Capybara disembark hop, and made launching Capytorio from space smoothly zoom through every cosmic scale down to the surface. *(Est. ~1d by hand / ~20m AI)*

## [1.13.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Improved high-altitude UFO camera framing and boosted upper-atmosphere flight speeds so exploring distant continents feels fast and readable. *(Est. ~6h by hand / ~15m AI)*
- Replaced the Surveyor Beacon with an interactive **Landing Pad** at \`(0, 0)\` that stores starter supplies and supplies 12 MW of continuous base power right from the start. *(Est. ~6h by hand / ~15m AI)*

## [1.12.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Made **Land UFO** appear only when hovering low over clear dry land, added an **Enter Orbit** button at high altitude, synced the tile inspector underneath your flying UFO, and added an in-flight **Home** autopilot button. *(Est. ~2d by hand / ~30m AI)*

## [1.11.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Simplified the Capytorio top HUD into one uncluttered line, tucked World Generator and Alt-Mode into the Menu strip, and added a dedicated **Capytorio** tab inside Settings. *(Est. ~1d by hand / ~20m AI)*

## [1.10.0] - 2026-11-28 ([\`374071b\`](https://github.com/shthed/capygame/commit/374071b))

- Reorganized Settings into five accessible tabs (\`Gameplay\`, \`Graphics\`, \`World\`, \`Audio\`, and \`Saves & App\`) with keyboard navigation and a pinned Basic/Advanced toggle for quicker discovery. *(Est. ~1d by hand / ~20m AI)*

## [1.9.1] - 2026-11-28 ([\`5152f36\`](https://github.com/shthed/capygame/commit/5152f36))

- Fixed dry land turning light blue at mid-altitude zoom, smoothed UFO climbing during local air flight, and reset Capytorio zoom cleanly to ground level when returning from orbit. *(Est. ~4h by hand / ~10m AI)*

## [1.9.0] - 2026-11-28 ([\`adc5e70\`](https://github.com/shthed/capygame/commit/adc5e70))

- Removed the stuck static boot overlay so CapyGame loads directly into the live 3D viewport, and added solid building and UFO collisions while keeping flat belts walkable. *(Est. ~4h by hand / ~10m AI)*
- Added local-air UFO fast-travel flight with a live dry-land landing reticle so you can take off, cruise over your factory, and land anywhere on dry ground. *(Est. ~1d by hand / ~15m AI)*

## [1.8.0] - 2026-11-27 ([\`02347b7\`](https://github.com/shthed/capygame/commit/02347b7))

- Added a 5-ring planetary terrain clipmap with live factory footprints, procedural drifting cloud layers, and atmospheric haze so Nauvis coastlines, forests, and factories remain crisp all the way from ground level into high orbit. *(Est. ~1.5w by hand / ~1h AI)*

## [1.7.0] - 2026-11-27 ([\`02347b7\`](https://github.com/shthed/capygame/commit/02347b7))

- Integrated the genuine \`frankh/factorio-mapgen\` WebAssembly Nauvis terrain generator for authentic biomes, all 6 resources, and 18 tree species, while expanding 3D view distance and adding automatic FPS-adaptive detail scaling. *(Est. ~2w by hand / ~1.5h AI)*

## [1.6.1] - 2026-11-27 ([\`02347b7\`](https://github.com/shthed/capygame/commit/02347b7))

- Fixed overlapping mixed-resource ore blobs and ore bleeding into water, giving each resource clean separation, dry shoreline buffers, crisper coastlines, and proper pumpjack spacing. *(Est. ~4h by hand / ~10m AI)*

## [1.6.0] - 2026-11-27 ([\`02347b7\`](https://github.com/shthed/capygame/commit/02347b7))

- Added a live seeded Factorio-style World Generator drawer with 5 biomes, 5 world presets, and Factorio map exchange string import/export so players can customize and preview new worlds instantly. *(Est. ~1w by hand / ~45m AI)*
- Added all 6 Nauvis resources including Crude Oil and Uranium Ore along with Pumpjacks, Centrifuges, Solid Fuel, and Nuclear Fuel Cells. *(Est. ~1d by hand / ~20m AI)*

## [1.5.2] - 2026-11-27 ([\`a8efd1e\`](https://github.com/shthed/capygame/commit/a8efd1e))

- Updated the app title to **CapyBoop Game** and fixed mobile Capytorio HUD spacing so quickbar buttons, zoom controls, and the top-right tile info panel reflow cleanly without clipping or overlapping. *(Est. ~4h by hand / ~10m AI)*

## [1.5.1] - 2026-11-27 ([\`43238cc\`](https://github.com/shthed/capygame/commit/43238cc))

- Added a concise Terms of Service page and embedded in-game viewer alongside Privacy Policy in About and Settings, clarifying free client-side play and player save ownership. *(Est. ~4h by hand / ~10m AI)*

## [1.5.0] - 2026-11-27 ([\`601caca\`](https://github.com/shthed/capygame/commit/601caca))

- Overhauled Web Audio into a warm 3-bus studio mixer with mode-specific ambient soundscapes, subtle wooden UI clicks, and independent Master, SFX, Music, and UI Click controls in Settings. *(Est. ~1w by hand / ~45m AI)*
- Split Capytorio into smaller on-demand chunks for faster startup and added a graceful recovery overlay if the browser temporarily loses WebGL graphics context. *(Est. ~1.5d by hand / ~25m AI)*

## [1.4.2] - 2026-11-27 ([\`1ff5c7a\`](https://github.com/shthed/capygame/commit/1ff5c7a))

- Adjusted cross-origin headers so Google Sign-In popups and profile avatars work cleanly, and fixed embedded preview iframe focus traps and first-click freezes so clicking in and out of the game feels seamless. *(Est. ~6h by hand / ~15m AI)*

## [1.4.1] - 2026-11-27 ([\`49cb238\`](https://github.com/shthed/capygame/commit/49cb238))

- Replaced the Firebase SDK with direct, lazy-loaded Google Identity Services OAuth for Google Drive cloud saves, cutting bundle weight while keeping tokens strictly in memory. *(Est. ~1d by hand / ~20m AI)*

## [1.4.0] - 2026-11-26 ([\`e73ada7\`](https://github.com/shthed/capygame/commit/e73ada7))

- Upgraded save portability with full-profile JSON backup/restore and optional Google Drive cloud sync featuring side-by-side overwrite/restore confirmations, plus Android Play Games detection. *(Est. ~1d by hand / ~25m AI)*
- Restored fast lazy cold-boot loading of 3D bundles, fixed Forest Micro-Glade fade transitions, and added Play Store preflight readiness checks. *(Est. ~3h by hand / ~10m AI)*

## [1.3.0] - 2026-11-26 ([\`af5a859\`](https://github.com/shthed/capygame/commit/af5a859))

- Lazy-loaded Forest districts, micro-dioramas, and universe shaders on demand to keep initial loads fast, added Android hardware Back button dismissal for modals, and applied notch and gesture-bar safe-area insets across the HUD. *(Est. ~2d by hand / ~30m AI)*
- Added Google Play TWA packaging scaffolding and refreshed store screenshots. *(Est. ~4h by hand / ~10m AI)*

## [1.2.10] - 2026-11-26 ([\`ee68d76\`](https://github.com/shthed/capygame/commit/ee68d76))

- Trimmed startup bundle and Service Worker precache weight by lazy-loading secondary modals, moving periodic factory autosaves off animation frames to eliminate hitches, and replacing a stale Forest bounty with **Orchard Shake**. *(Est. ~1d by hand / ~20m AI)*

## [1.2.9] - 2026-11-26 ([\`c6f8f8f\`](https://github.com/shthed/capygame/commit/c6f8f8f))

- Switched to mode-scoped lazy world building and leaner NPC crowd detail so entering Capytorio skips downloading Forest physics and switching modes no longer causes brief freezes. *(Est. ~1d by hand / ~20m AI)*

## [1.2.8] - 2026-11-26 ([\`1827c35\`](https://github.com/shthed/capygame/commit/1827c35))

- Restored lazy loading of 3D bundles, replaced the oversized favicon with a lightweight SVG, and cleaned up mobile top-bar crowding across all three modes. *(Est. ~3h by hand / ~5m AI)*

## [1.2.7] - 2026-11-26 ([\`ce8914b\`](https://github.com/shthed/capygame/commit/ce8914b))

- Toned down harsh bloom halos on shiny glass, metal, and water surfaces so reflections look natural and comfortable on the eyes. *(Est. ~6h by hand / ~10m AI)*

## [1.2.6] - 2026-11-26 ([\`ce8914b\`](https://github.com/shthed/capygame/commit/ce8914b))

- Restored one-tap Forest and Capytorio quick-skip buttons in the Infinite Zoom bottom bar and displayed the active zoom scale cleanly in both Basic and Advanced modes. *(Est. ~1d by hand / ~20m AI)*

## [1.2.5] - 2026-11-26 ([\`ce8914b\`](https://github.com/shthed/capygame/commit/ce8914b))

- Fixed a startup crash when toggling flight trajectory during Infinite Zoom, added selectable error text with one-tap Copy Error buttons, and stopped CapyGame from stealing keyboard focus when running in an unfocused embedded window. *(Est. ~3h by hand / ~10m AI)*

## [1.2.4] - 2026-11-26 ([\`7de1d4e\`](https://github.com/shthed/capygame/commit/7de1d4e))

- Renamed "CapyGame 3D" to **CapyGame** across titles, manifests, and documentation. *(Est. ~2h by hand / ~10m AI)*

## [1.2.3] - 2026-11-26 ([\`0e74465\`](https://github.com/shthed/capygame/commit/0e74465))

- Standardized 3D rendering on WebGL2 across desktop and mobile for consistent cosmic visuals without experimental backend glitches, and fixed medium-width Infinite Zoom HUD overlap. *(Est. ~6h by hand / ~15m AI)*

## [1.2.2] - 2026-11-26 ([\`0e74465\`](https://github.com/shthed/capygame/commit/0e74465))

- Softened harsh metallic glare across Capytorio machines and terrain with richer satin finishes, replaced Alt-Mode text labels with crisp item icons, and switched Undo/Redo to compact icon buttons for mobile screens. *(Est. ~1d by hand / ~20m AI)*

## [1.2.1] - 2026-11-26 ([\`1215ee0\`](https://github.com/shthed/capygame/commit/1215ee0))

- Smoothed Infinite Zoom transitions from Planet down to DNA by removing visual gaps, adding a Chromatin Fiber bridge into the DNA helix, and smoothing sky crossfades and camera pitch. *(Est. ~1d by hand / ~20m AI)*

## [1.2.0] - 2026-11-26 ([\`1215ee0\`](https://github.com/shthed/capygame/commit/1215ee0))

- Separated CapyGame into three focused standalone modes (**Infinite Zoom**, **Forest Games**, and **Capytorio**) with a top-bar switcher so each mode has a clean world, lighting, and HUD. *(Est. ~1.5w by hand / ~1h AI)*
- Made Infinite Zoom a pure continuous zoom from Multiverse to Planck scale and unified all four Forest mini-games onto one bridge-free island connected by meadow footpaths. *(Est. ~1d by hand / ~20m AI)*

## [1.1.2] - 2026-11-25 ([\`c42f727\`](https://github.com/shthed/capygame/commit/c42f727))

- Enabled moving freely around your Capytorio factory while Copy, Cut, or Paste blueprint mode is active, with the blueprint ghost tracking smoothly alongside your cursor or Capybara. *(Est. ~3h by hand / ~10m AI)*

## [1.1.1] - 2026-11-25 ([\`c42f727\`](https://github.com/shthed/capygame/commit/c42f727))

- Improved cold-boot speed by splitting Three.js out of the initial entry bundle, lazily building Alpine mountain meshes, compiling shaders asynchronously, and enabling Service Worker navigation preload. *(Est. ~1.5d by hand / ~25m AI)*

## [1.1.0] - 2026-11-25 ([\`4536578\`](https://github.com/shthed/capygame/commit/4536578))

- Renamed the overview modal to **About CapyGame** with live version display, added interactive tutorial launchers with a non-blocking step banner, and made the Help button easy to reach across all modes. *(Est. ~2h by hand / ~5m AI)*
- Adopted SemVer versioning and synchronized \`CHANGELOG.md\` workflow rules. *(Est. ~2h by hand / ~5m AI)*

## [1.0.0] - 2026-11-25

Initial \`1.0.0\` development history spanning \`2026-11-10\` through \`2026-11-25\` prior to adopting incremental SemVer releases.

### 2026-11-25

- Restored clean \`npm ci\` lockfile sync, simplified unit test execution, fixed the Capytorio integrity percentage readout and repair tooltip, disposed \`InstancedMesh\` GPU buffers, and tightened Service Worker and error boundary origin isolation ([\`4fff42d\`](https://github.com/shthed/capygame/commit/4fff42d)). *(Est. ~6h by hand / ~15m AI)*
- Added deployment safeguards, security headers, and engine/physics/UI hardening across the codebase ([\`433059c\`](https://github.com/shthed/capygame/commit/433059c)). *(Est. ~1.5d by hand / ~25m AI)*
- Fixed 1-frame UFO touchdown camera/hero pops, aligned Capytorio orbital fade curves, optimized camera handling and audio state transitions, and removed oversized debug media ([\`122f2de\`](https://github.com/shthed/capygame/commit/122f2de)). *(Est. ~1d by hand / ~15m AI)*
- Optimized scene rendering and culling specifically for Capytorio factory mode ([\`cac52dd\`](https://github.com/shthed/capygame/commit/cac52dd)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-24

- Added the UFO boarding and orbital flight launch/landing sequence between surface worlds and space ([\`624f890\`](https://github.com/shthed/capygame/commit/624f890)). *(Est. ~1.5w by hand / ~1h AI)*
- Implemented the crisp Alt-Mode overlay layer displaying recipes and machine icons in Capytorio ([\`f3f0a70\`](https://github.com/shthed/capygame/commit/f3f0a70)). *(Est. ~1d by hand / ~15m AI)*
- Normalized triangle winding for curved transport belts so belt geometry renders right-side-out ([\`ac7514b\`](https://github.com/shthed/capygame/commit/ac7514b)). *(Est. ~6h by hand / ~15m AI)*
- Optimized development server configuration ([\`f587f0b\`](https://github.com/shthed/capygame/commit/f587f0b)). *(Est. ~1h by hand / ~5m AI)*
- Added the steam turbine machine and expanded entity icon variants ([\`7fa5e6c\`](https://github.com/shthed/capygame/commit/7fa5e6c)). *(Est. ~6h by hand / ~15m AI)*
- Optimized Service Worker caching and lazy-loaded heavy UI panels ([\`0b01a6f\`](https://github.com/shthed/capygame/commit/0b01a6f)). *(Est. ~6h by hand / ~15m AI)*
- Optimized terrain rendering performance and HUD telemetry updates ([\`b26f3ad\`](https://github.com/shthed/capygame/commit/b26f3ad)). *(Est. ~6h by hand / ~10m AI)*
- Ignored the \`.aistudio\` directory in git ([\`ea2ebff\`](https://github.com/shthed/capygame/commit/ea2ebff)). *(Est. ~0.5h by hand / ~2m AI)*
- Cleaned up Capytorio engine internals and UI assets ([\`cb4fd7a\`](https://github.com/shthed/capygame/commit/cb4fd7a)). *(Est. ~4h by hand / ~10m AI)*
- Cleaned up shader warmup state and optimized dependencies ([\`32ed210\`](https://github.com/shthed/capygame/commit/32ed210)). *(Est. ~3h by hand / ~5m AI)*
- Added Factorio blueprint string import and export support to Capytorio ([\`c69ef3f\`](https://github.com/shthed/capygame/commit/c69ef3f)). *(Est. ~4d by hand / ~40m AI)*

### 2026-11-23

- Enabled GitHub Pages auto-deploy on \`capyboop/capygame\` and guarded build artifact propagation ([#7](https://github.com/shthed/capygame/pull/7)) ([\`086df33\`](https://github.com/shthed/capygame/commit/086df33)). *(Est. ~1h by hand / ~5m AI)*
- Added offshore pump support for Capytorio and refined dev server config ([\`666d48b\`](https://github.com/shthed/capygame/commit/666d48b)). *(Est. ~6h by hand / ~15m AI)*
- Updated 3rd-person sightline occlusion to smooth \`4x4\` screen-space Bayer dither transparency ([\`0f4a0d7\`](https://github.com/shthed/capygame/commit/0f4a0d7)). *(Est. ~6h by hand / ~15m AI)*
- Switched sightline occlusion to a focused play-area cutout corridor ([\`d07b164\`](https://github.com/shthed/capygame/commit/d07b164)). *(Est. ~6h by hand / ~10m AI)*
- Added public community docs, issue/PR templates, and clean-room replay workflow for \`capyboop/capygame\` ([#6](https://github.com/shthed/capygame/pull/6)) ([\`d9afb09\`](https://github.com/shthed/capygame/commit/d9afb09)). *(Est. ~6h by hand / ~15m AI)*
- Implemented custom Capytorio hover tooltips and optimized cosmic initialization ([\`69d5464\`](https://github.com/shthed/capygame/commit/69d5464)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-22

- Implemented entity settings copy and paste across Capytorio factory machines ([\`4c9b7d6\`](https://github.com/shthed/capygame/commit/4c9b7d6)). *(Est. ~3h by hand / ~5m AI)*
- Added the built-in Capytoriopedia (\`Pedia\`) reference system ([\`e52b08e\`](https://github.com/shthed/capygame/commit/e52b08e)). *(Est. ~6h by hand / ~15m AI)*
- Added support for partial blueprint pasting when some tiles are obstructed ([\`e9e93e2\`](https://github.com/shthed/capygame/commit/e9e93e2)). *(Est. ~1d by hand / ~15m AI)*
- Added clipboard copy and cut selection tools for factory layouts ([\`42eb77b\`](https://github.com/shthed/capygame/commit/42eb77b)). *(Est. ~3h by hand / ~5m AI)*
- Implemented interactive box and lasso clipboard selection controls ([\`72b4742\`](https://github.com/shthed/capygame/commit/72b4742)). *(Est. ~6h by hand / ~15m AI)*
- Added tile hover previews and machine inspection state in Capytorio ([\`c990705\`](https://github.com/shthed/capygame/commit/c990705)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-21

- Extracted the Capytorio interface into a dedicated \`CapytorioHud\` component ([\`04bf89a\`](https://github.com/shthed/capygame/commit/04bf89a)). *(Est. ~6h by hand / ~15m AI)*
- Updated Cloudflare Worker routing to redirect \`capyboop.com/paint\` and \`paint.capyboop.com\` straight to \`capypaint.com\` ([#5](https://github.com/shthed/capygame/pull/5)) ([\`27478a0\`](https://github.com/shthed/capygame/commit/27478a0)). *(Est. ~1h by hand / ~5m AI)*

### 2026-11-19

- Added Cloudflare Worker redirect from \`capyboop.com/paint\` to \`paint.capyboop.com\` ([#4](https://github.com/shthed/capygame/pull/4)) ([\`75c1a7d\`](https://github.com/shthed/capygame/commit/75c1a7d)). *(Est. ~1h by hand / ~5m AI)*
- Implemented the dual-lane transport belt simulation and distinct 3D item shapes ([\`8185fc9\`](https://github.com/shthed/capygame/commit/8185fc9)). *(Est. ~1.5w by hand / ~1h AI)*
- Configured Cloudflare Worker deployment for \`capyboop.com\` ([#3](https://github.com/shthed/capygame/pull/3)) ([\`5114f04\`](https://github.com/shthed/capygame/commit/5114f04)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-18

- Implemented mobile zoom controls and smooth orbit-to-surface transitions ([\`fa2e6ca\`](https://github.com/shthed/capygame/commit/fa2e6ca)). *(Est. ~6h by hand / ~15m AI)*
- Refined the Capytorio UI, pocket crafting workflow, and HUD responsiveness ([\`68ebd75\`](https://github.com/shthed/capygame/commit/68ebd75)). *(Est. ~6h by hand / ~15m AI)*
- Updated cosmic Playwright tests to use reliable click interactions ([\`73f8318\`](https://github.com/shthed/capygame/commit/73f8318)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-17

- Added the Capytorio Lua data integration layer for Factorio-compatible recipes and technologies ([\`41f78bb\`](https://github.com/shthed/capygame/commit/41f78bb)). *(Est. ~1w by hand / ~45m AI)*
- Added orbital/surface gameplay math helpers and updated store metadata ([\`1a9574c\`](https://github.com/shthed/capygame/commit/1a9574c)). *(Est. ~1d by hand / ~20m AI)*

### 2026-11-16

- Persisted the player's Straight vs. Spiral flight trajectory preference in settings ([\`575b7c2\`](https://github.com/shthed/capygame/commit/575b7c2)). *(Est. ~6h by hand / ~15m AI)*
- Set curved 360-degree Spiral flight as the default space trajectory ([\`207a875\`](https://github.com/shthed/capygame/commit/207a875)). *(Est. ~6h by hand / ~10m AI)*
- Refactored spaceship cruise control physics for smooth momentum-damped flight ([\`b80afaa\`](https://github.com/shthed/capygame/commit/b80afaa)). *(Est. ~1d by hand / ~15m AI)*
- Replaced the space speed slider with compact 3-button media transport controls (\`Rewind\`, \`Play/Pause\`, \`Fast Forward\`) ([\`9b4968d\`](https://github.com/shthed/capygame/commit/9b4968d)). *(Est. ~1d by hand / ~15m AI)*
- Updated hero starting positions and tuned jump physics in tests ([\`43bd6a9\`](https://github.com/shthed/capygame/commit/43bd6a9)). *(Est. ~2h by hand / ~10m AI)*

### 2026-11-15

- Added fullscreen toggle support and vertical spine physics coupling ([\`49ea9b4\`](https://github.com/shthed/capygame/commit/49ea9b4)). *(Est. ~1d by hand / ~20m AI)*
- Implemented Dachshund Capy-Snake hybrid body mechanics and orange trail growth ([\`7e13347\`](https://github.com/shthed/capygame/commit/7e13347)). *(Est. ~6h by hand / ~15m AI)*
- Updated world scale parameters and Play Store roadmap documentation ([\`140a5cd\`](https://github.com/shthed/capygame/commit/140a5cd)). *(Est. ~3h by hand / ~10m AI)*
- Added \`UniverseScaleMath\` utilities and expanded the unit test suite ([\`9c8f0a9\`](https://github.com/shthed/capygame/commit/9c8f0a9)). *(Est. ~6h by hand / ~15m AI)*
- Updated E2E test coverage and improved PWA offline cache resilience ([\`1229827\`](https://github.com/shthed/capygame/commit/1229827)). *(Est. ~6h by hand / ~15m AI)*
- Merged pull request [#2](https://github.com/shthed/capygame/pull/2) (\`shthed/docs/drop-3d-branding\`) dropping the \`3D\` suffix across docs ([\`2b2f08b\`](https://github.com/shthed/capygame/commit/2b2f08b)). *(Est. ~1h by hand / ~5m AI)*
- Merged pull request [#1](https://github.com/shthed/capygame/pull/1) (\`shthed/antigravity/capyboop-mirror-and-ci\`) setting up the public mirror and CI ([\`683ab10\`](https://github.com/shthed/capygame/commit/683ab10)). *(Est. ~3d by hand / ~1h AI)*
- Dropped the \`3D\` suffix from CapyGame repository documentation ([\`ad2f23c\`](https://github.com/shthed/capygame/commit/ad2f23c)). *(Est. ~1h by hand / ~5m AI)*
- Added the Forest Micro-Diorama glade system (\`10^-2 m\`) with 11 randomized specimens ([\`9218c9f\`](https://github.com/shthed/capygame/commit/9218c9f)). *(Est. ~1w by hand / ~45m AI)*

### 2026-11-14

- Configured the clean-room \`capyboop\` mirror and hardened CI workflows ([\`6bb73cc\`](https://github.com/shthed/capygame/commit/6bb73cc)). *(Est. ~6h by hand / ~10m AI)*
- Added kid-friendly Basic Mode and automated scale-band thumbnail captures ([\`e36edf9\`](https://github.com/shthed/capygame/commit/e36edf9)). *(Est. ~6h by hand / ~15m AI)*
- Implemented the Yuzu Mountain ghost recording and playback system ([\`4a36345\`](https://github.com/shthed/capygame/commit/4a36345)). *(Est. ~6h by hand / ~15m AI)*
- Configured Cloudflare Pages deployment pipeline ([\`e87b664\`](https://github.com/shthed/capygame/commit/e87b664)). *(Est. ~4h by hand / ~10m AI)*
- Implemented low-memory mode to bound GPU texture and buffer footprint ([\`d7c1925\`](https://github.com/shthed/capygame/commit/d7c1925)). *(Est. ~6h by hand / ~15m AI)*
- Implemented \`O(1)\` hidden-subtree scene matrix culling and WebGPU optimizations ([\`1404b95\`](https://github.com/shthed/capygame/commit/1404b95)). *(Est. ~1d by hand / ~20m AI)*
- Updated the application favicon ([\`3b1188b\`](https://github.com/shthed/capygame/commit/3b1188b)). *(Est. ~1h by hand / ~5m AI)*
- Added desktop/iframe mouselook camera controls and configurable sensitivity/inversion settings ([\`6aaa597\`](https://github.com/shthed/capygame/commit/6aaa597)). *(Est. ~1d by hand / ~15m AI)*

### 2026-11-13

- Expanded universe zoom scale documentation and updated the project roadmap ([\`0406b46\`](https://github.com/shthed/capygame/commit/0406b46)). *(Est. ~3h by hand / ~10m AI)*
- Integrated native WebGPU initialization and Three.js Shading Language (TSL) pipelines ([\`97b4710\`](https://github.com/shthed/capygame/commit/97b4710)). *(Est. ~1.5w by hand / ~1h AI)*
- Added the Chrono-Vessel spacecraft rig and Chrono-Genesis pilot/universe setup configurator ([\`bdd094c\`](https://github.com/shthed/capygame/commit/bdd094c)). *(Est. ~1w by hand / ~45m AI)*

### 2026-11-12

- Implemented whole-screen sightline clearing for unobstructed 3rd-person visibility ([\`74c0a5b\`](https://github.com/shthed/capygame/commit/74c0a5b)). *(Est. ~6h by hand / ~15m AI)*
- Implemented localized sightline occlusion fading ([\`8d3cda4\`](https://github.com/shthed/capygame/commit/8d3cda4)). *(Est. ~6h by hand / ~15m AI)*
- Added automated unit testing, updated helper scripts, and synced docs ([\`0083a36\`](https://github.com/shthed/capygame/commit/0083a36)). *(Est. ~6h by hand / ~15m AI)*
- Implemented the unified stellar system architecture for continuous cosmic zooming ([\`1892f0b\`](https://github.com/shthed/capygame/commit/1892f0b)). *(Est. ~1.5w by hand / ~1h AI)*
- Flattened the repository directory structure to the project root ([\`cefcc16\`](https://github.com/shthed/capygame/commit/cefcc16)). *(Est. ~6h by hand / ~10m AI)*

### 2026-11-10

- Removed Android APK build steps from the web deployment workflow ([\`228c96a\`](https://github.com/shthed/capygame/commit/228c96a)). *(Est. ~3h by hand / ~10m AI)*
- Improved robustness of the Android build pipeline step ([\`b19e0f6\`](https://github.com/shthed/capygame/commit/b19e0f6)). *(Est. ~6h by hand / ~10m AI)*
- Updated application configuration and build pipeline scripts ([\`e68e13e\`](https://github.com/shthed/capygame/commit/e68e13e)). *(Est. ~4h by hand / ~10m AI)*
- Expanded CapyGame with DNA evolution traits and Sanctuary building placement ([\`3323d36\`](https://github.com/shthed/capygame/commit/3323d36)). *(Est. ~6h by hand / ~15m AI)*
- Added GitHub Actions automation for cleaning up stale branches and PR previews ([\`50ab5a9\`](https://github.com/shthed/capygame/commit/50ab5a9)). *(Est. ~6h by hand / ~15m AI)*
- Initial commit establishing the CapyGame 3D universe simulator and archipelago ([\`af29e1e\`](https://github.com/shthed/capygame/commit/af29e1e)). *(Est. ~4w by hand / ~3h AI)*
`;export{e as default};