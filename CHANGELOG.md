# Changelog

All notable changes to CapyGame are documented in this file using Semantic Versioning.

## [1.45.1] - 2026-12-02

- Fixed Boiler and Heat Exchanger water consumption to use Factorio 2.0/2.1's authentic 1:10 water-to-steam ratio (`6/s` Water -> `60/s` `165 C` Steam for Boilers; `10.3/s` Water -> `103/s` `500 C` Steam for Heat Exchangers), so a single `1,200/s` Offshore pump now supports up to `200` Boilers or `116` Heat Exchangers, and synchronized Coal Power tutorial telemetry, planner capacity, and building hover tooltips.
- Enforced shared `fuel_inventory_size` slot accounting across manual fuel loading, inserter delivery/pre-checks, and burner inserter self-fueling so mixed fuels can no longer overflow single-slot burners, fixed Heat Exchangers so they never accept or burn chemical fuel, aligned Heating Tower manual ignition with its `250%` (`2.5x`) thermal efficiency, and updated Inspector HUD capacity bars to display real fuel and spent-cell capacities instead of `/16`.
- Updated Selector Combinator `rocket_capacity` mode to compute authentic Factorio Space Age payload capacities (`floor(1,000 kg / weightGrams)`) with zero-allocation signal evaluation while preserving quality tags and omitting non-launchable fluids and virtual signals.
- Replaced flat `16`/`20` machine input and output buffer caps with authentic Factorio stack-based rules: manual loading up to a full stack (or recipe requirement when larger), inserter/belt auto-insertion capped to `2x` recipe ingredients (or `1s` craft buffer scaling with speed/beacons), and full-stack output stalling for furnaces, recyclers, and single/multi-output assemblers (unblocking `processing_unit`, `kovarex_enrichment_process`, and `fission_reactor_equipment`), plus unified `wouldMachineAccept` parity on recyclers and recipe quality.
- Replaced Beacon circular `6`-tile range checks with Factorio's `9x9` square supply area (`supply_area_distance = 3` outward from its `3x3` footprint) using zero-allocation integer footprint AABB overlap, and updated Inspector subtitles, Capypedia descriptions, and `entities.lua`.
- Fixed a deterministic Starter Tutorial belt-routing bug (reproduced on Seed `135095573`) where `routeBeltWithTunnels` could U-turn 180 degrees immediately after an underground belt exit onto the exit tile itself, hardened `routePipeWithUndergrounds` against 180-degree reversals, upgraded the Starter Tutorial post-completion soak check to a dynamic `10s..45s` early-exit window, and added deterministic regression tests.
- Completed DRY cleanup and Factorio 2.1.26 alignment: added shared `getCapytorioBurntInventoryMaxCount` helpers replacing hardcoded `50` spent-cell caps, retired legacy `CAPYTORIO_FUEL_BURN_SECONDS` in favor of `CAPYTORIO_FUEL_ENERGY_MJ` and real Boiler/Reactor burn durations in Capypedia, and updated remaining `2.1.25` catalog/doc comments to `2.1.26`.

## [1.45.0] - 2026-12-02

- Started revealing the Capybara's living internal organs as soon as you begin zooming in (`< 7.5 m`, while the entire Capybara still fits comfortably on screen) (`CapySkeletalLocomotionSolver.ts`, `CapyAnatomyRig.ts`, `PlayStyleManager.ts`): coat X-ray translucency and internal organs (heart, lungs, diaphragm, liver, stomach, cecum, kidneys, skeleton, and vascular system) fade in smoothly without waiting for ultra-close zoom, outer coat `depthWrite` disables during cutaway so semi-transparent fur never occludes internal organs, and the anatomy rig preloads early (`< 9.5 m`) with zero pop-in.
- Upgraded default shadow quality dynamically as you zoom in (`FramePerformanceGovernor.ts`, `HardwareGpuEngine.ts`, `PlayStyleManager.ts`): replaced the fixed `88 m` minimum shadow frustum floor with `computeZoomAdaptiveShadowHalfExtent` / `quantizeShadowFrustumHalfExtent` tightening smoothly down to `6 m` at close Capybara zoom (delivering sub-centimeter shadow texels with adaptive `normalBias`, `bias`, `radius`, and tightened depth range in both live gameplay and the frozen 3D Anatomy Explorer), and fixed the `balanced` preset shadow map size to default to crisp `2048px` (keeping `1024px` for `performance` and `4096px` for `ultra`).
- Added automatic physical fluid pipe couplings across adjacent buildings with fluid inputs and pass-throughs (`CapytorioFluidNetwork.ts`, `CapytorioFluidPipeRenderer.ts`, `CapytorioFactoryEngine.ts`, `CapytorioEntityInfoPanel.tsx`): touching buildings such as `Steam turbine`s, `Steam engine`s, `Boiler`s, `Heat exchanger`s, `Storage tank`s, `Pump`s, `Offshore pump`s, `Chemical plant`s, `Oil refinery`s, `Electric mining drill`s, and `Pipe` / `Pipe to ground` connections now visibly bolt together with flanged iron pipe arms and central live fluid-tinted sight-glass couplers, suppress redundant colliding port arrows on already-connected seams, and display accurate `No Steam` status on steam-connected turbines/engines instead of `No Fuel`.
- Added Factorio-style Alt-mode fluid content indicators across fluid pipe networks (`CapytorioFluidNetwork.ts`, `CapytorioMeshBuilder.ts`, `CapytorioAltIconRenderer.ts`): filled `Pipe` networks now display crisp, well-spaced (`>= 4` tile Manhattan spacing, prioritizing junctions and guaranteeing at least one icon per segment) fluid droplets, rising steam clouds, and gas clouds colored by the active fluid, alongside live fluid Alt-mode badges on `Pipe to ground`, `Storage tank`, `Pump`, and `Steam engine` / `Steam turbine` (plus a dedicated `warn_steam` icon when connected turbines are dry), while leaving empty pipes cleanly unmarked so dry lines stand out at a glance.

## [1.44.0] - 2026-12-02

- Upgraded both Capytorio Autopilot tutorials (Starter Factory and Coal Power Plant) to route multi-tier electric power poles (`Small`, `Medium`, `Big` `2x2`, and `Substation` `2x2`) via a new lazy-isolated A* router (`CapytorioTutorialPowerRouter.ts`, `CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`, `CapytorioCoalPowerTutorialPlanner.ts`, `CapytorioCoalPowerTutorialRunner.ts`, `CapytorioData.ts`): adds `8 Medium electric pole`s, `8 Big electric pole`s, and `4 Substation`s to the UFO Landing Pad starter kit so distant ore patches and shoreline water gaps always receive unbroken power (fixing Seed `1593868273`), and resolves rare-seed belt tunnel 180-degree self-looping (Seeds `184`, `185`, `368`) and mixed-ore center-tile drill jams (Seeds `840`, `841`).
- Accelerated Capytorio tutorial planning and added a scalable parallel tutorial soak suite (`CapytorioTerrainGen.ts`, `CapytorioStarterTutorialPlanner.ts`, `CapytorioCoalPowerTutorialPlanner.ts`, `scripts/soak-capytorio-tutorials.mjs`): adds numeric packed chunk keys with lazy LRU refresh, flat typed-array binary-heap A* for belt and pipe underground routing, cached coal-tile scanning, fast dry-rectangle pre-rejection, and exact admissible branch-and-bound lower-bound pruning (nearly halving Coal Power planning time), paired with fast statistically-useful `node:worker_threads` soak presets reporting one-sided 95% confidence bounds (`test:unit:tutorial:soak:fast` `100` seeds / `95% CI >= 97.0%`, `test:unit:tutorial:soak300` `300` seeds / `95% CI >= 99.0%`, and optional `test:unit:tutorial:soak1000` verified `1,000/1,000` Starter Factory and `1,000/1,000` Coal Power seeds / `95% CI >= 99.7%`) while keeping normal CI (`npm run test:unit`) fast.
- Enabled full **Free Build Mode** support across both Capytorio Autopilot tutorials (`CapytorioFactoryEngine.ts`, `CapytorioStarterTutorialRunner.ts`, `CapytorioCoalPowerTutorialRunner.ts`): when Free Build Mode is enabled, tutorials bypass UFO salvage, hand-mining, recursive crafting, belt streaming-craft, and pocket-coal gates (with automatic chemical coal fallback when fueling generators) so both tutorials complete cleanly even with `0` UFO items and `0` pocket items.
- Added a **Move** button to the top-right Selected Tile Info panel (`CapytorioFactoryEngine.ts`, `CapytorioBlueprintService.ts`, `CapytorioPlayController.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`, `CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`): converts any movable building into an in-place translucent ghost via Cut/Paste mode (`moveMachineAt`) so you can reposition and rotate it while refunding stored contents safely to pocket (restored on `Undo` / Restore) and preserving recipes, recipe quality, socketed modules, chest/splitter/inserter/circuit/combinator/logistic settings, and full `Undo` / Restore support.
- Resized all tiny `16px`--`20px` icon buttons in the top-right entity info panel to standard tactile `28px` (`w-7 h-7`) HUD buttons within a `390px` mobile-safe scrollable layout, and added **UI Size** (`75%`--`135%`, `uiScale`) and **Text Size** (`80%`--`140%`, `textScale`) sliders plus a one-click `Reset 100%` button in both Basic and Advanced Settings (`types.ts`, `ProgressionService.ts`, `CapySettingsModal.tsx`, `CapyGameView.tsx`, `src/index.css`, `public/privacy.html`), persisted inside `capy_game_settings_v1` and scaling HUD panels and labels smoothly via CSS variables without distorting the WebGL canvas or pointer raycasts.
- Fixed the 180-degree inverted `Pipe to ground` 3D model and aligned seamless regular-pipe attachment (`CapytorioVariantModels.ts`, `CapytorioFluidNetwork.ts`, `CapytorioMeshBuilder.ts`, `CapytorioFluidNetwork.test.ts`): flipped the surface pipe elbow onto local `+Z` (`surfaceDir = oppositeFluidDir(dir)`) across all 4 cardinal directions, extended the level tube (`y = 0.54 m`, `r = 0.32 m`) to `1.27 m` with a flush `1.25 m` end flange meeting adjacent regular pipe arms with zero visual gap, and added `computePipePreviewNeighborMask` with a dynamic 4-arm ghost `pipe` preview in blueprint/paste/move mode matching placed surface-port connections.
- Updated Inventory, Crafting, and Capypedia search bars (`CapytorioInventoryLogic.ts`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioPedia.ts`, `CapytorioPediaView.tsx`) so non-empty search queries always search and return all matching items, recipes, and entries across every category, owned/unowned state, craftable filter, and status tab (while empty search queries continue to honor active filters), and added intelligent Capypedia entry sorting (Live before Upcoming, Guide -> Buildings -> Logistics -> Ores -> Fluids -> Parts -> Science -> Tech -> Planets -> Quality -> Sausage Dogs -> World, progression/family tier order, plus search relevance ranking).

## [1.43.0] - 2026-12-02

- Added intelligent 3D internal biology camera exploration with smooth fly-in, 360-degree spherical orbit, full-extent camera-plane 3D pan (`X in [-0.85, 0.85]`, `Y in [0.0, 1.65]`, `Z in [-1.1, 1.6]` from paws to snout/head-orange and tail), WASD/Arrow camera panning, and exponential micro-zoom (`0.18 m` to `2.75 m`) (`CapyAnatomyExplorerMath.ts` in `capy-shared-core`, `PlayStyleManager.ts`, `CapyAnatomyRig.ts`): zooming in below `2.75 m` during surface gameplay or selecting any biological subsystem seeds seamlessly from the live gameplay camera (up to `120 m`) with zero jump cuts, **pauses the outside world and freezes player locomotion** (zero walking, belt push, hot-pipe nudge, or Capytorio tile clicks/inspects/mines/builds) while keeping internal living physiology (heart lub-dub, lungs/diaphragm breathing, blood flow, peristalsis, nerve impulses) animated, disables high-altitude Capytorio oblique `camera.near`/planet-fade clipping, suppresses trauma shake and dynamic FOV kicks, spotlights the chosen organ with pulsing emissive highlights and dynamic translucent `depthWrite` sorting, and hands back smoothly above `2.75 m` to unpaused gameplay without clobbering pre-explorer zoom.
- Added the lazy-loaded interactive **Organs & Biology** explorer menu (`CapyOrgansMenu.tsx`, `TelemetryReadout.tsx`, `CapytorioHud.tsx`, `CapyGameView.tsx`, `types.ts`): lets players jump straight to any of 11 selectable subsystems (`Full Body Cutaway`, `Brain`, `Nervous System`, `Beating Heart`, `Lungs & Diaphragm`, `Blood Vessels`, `Digestive & Kidneys`, `Skeleton`, `Muscles`, `Tendons`, `Skin & Fur`), toggle `Orbit` / `Pan` drag tools, view live heart BPM and hot-paw telemetry, suppress `CapytorioEntityInfoPanel` overlap on mobile portrait viewports while zoomed into anatomy, and open the explorer from the bottom-right zoom rail, Forest Games top-left bar, top-right Menu dropdown, interactive anatomy HUD pill, or `[O]` hotkey.
- Isolated desktop and mobile 3D biology gestures cleanly ahead of Capytorio build/demolish tools and the virtual touch joystick: left-drag orbits, right-drag / middle-drag / `Shift+drag` (with `Shift` dash and `Space` jump safely suppressed) and WASD/Arrow keys pan the 3D camera, wheel and pinch zoom continuously, 2-finger midpoint dragging pans on touchscreens (with `touchcancel` and mid-drag exit pointer cleanup), foreground modals dismiss first on `Escape`, and 2-step `Escape` plus 2-step Android hardware Back cleanly dismiss the Organs menu and exit explorer mode.
- Added `src/capygame/engine/physics/CapyAnatomyExplorerMath.test.ts` (bringing the full deterministic unit suite to `25` suites) covering all 11 subsystem presets, live `dt = 0` camera seeding (including `26 m` / `52 m` Capytorio oblique views), full-extent pan/zoom bounds, WASD camera panning, non-finite parameter hardening, world-space projection, selective highlight dimming, world-pause / player-freeze / auto-engage `< 2.75 m` / `CapytorioEntityInfoPanel` suppression contracts, and lazy-loading/accessibility invariants.

## [1.42.0] - 2026-12-02

- Added direct external reference links to the **Official Factorio Wiki** (`https://wiki.factorio.com/`), **Factoriopedia Online** (`https://factoriopedia.lukasbach.com/`), and **Wube Software's `wube/factorio-data` GitHub source** (`https://github.com/wube/factorio-data`, pinned to tag `2.1.26` with exact `#L<line>` prototype anchors) throughout **Capypedia** (`CapytorioPedia.ts`, `FactorioDataSourceIndex.ts`, `CapytorioPediaView.tsx`, `TutorialCatalog.ts`): surfaces quick top-level portal links in the Capypedia header, the **About CapyGame** attribution card, and the **Capytorio Tutorials** view, plus verified per-entry deep links (`resolveCapytorioExternalLinks()`) across all 351 Factorio-backed buildings, items, fluids, technologies, planets/space locations, and quality tiers using exact Wiki article titles, Factoriopedia Online hash routes (`/#/pedia/<type>/<slug>` and `/#/technology/<slug>`), and pinned `wube/factorio-data/blob/2.1.26/<file>.lua#L<line>` prototype lines, while keeping Capytorio-original entries free of broken or misleading Factorio links.
- Isolated `FactorioDataSourceIndex.ts` inside the lazy `feature-capytorio-pedia` chunk (`vite.config.ts`) and added deterministic unit tests in `CapytorioCatalogSchema.test.ts` and `TutorialCatalog.test.ts` validating external URL formatting, pinned `#L<line>` prototype links, Factoriopedia prototype type routing, Capytorio-original exclusions, and UI link wiring.

## [1.41.0] - 2026-12-02

- Added real biomechanical Capybara skeletal movement, analytical 2-bone limb IK, and world-locked foot placement (`CapySkeletalLocomotionSolver.ts`, `CapyModelGenerator.ts`, `PlayStyleManager.ts`, `CapytorioPlayController.ts`): forelimbs flex with anatomically authentic caudal elbows while hindlimbs flex with cranial stifles, planted paws lock cleanly to exact world coordinates with zero ice-skating and adapt to uneven terrain heights, and the articulated spine, pelvis, sliding scapulae, and stabilized head move dynamically with stride and terrain posture.
- Added Capytorio hot heat-pipe foot avoidance and reactive hopping (`HeatPipeFootAvoidance.ts`, `SurfaceCollisionMath.ts`, `CapytorioPlayController.ts`, `AudioService.ts`): made ground-level copper `heat_pipe` conduits walkable so the player Capybara walks calmly over cold pipes (`< 110 C`), actively steers its paws into cool floor pockets between glowing hot copper bars (`>= 110 C`), curls and lifts scorched paws with sizzling steam puffs, sparks, and synthesized sizzle audio (`AudioService.playHotPipeSizzle`), sidesteps toward nearby cool squares when idle, and springs into lively reactive hops across scorching heat-pipe grids.
- Added continuous micro-anatomy zoom and a lazy-loaded living 3D internal Capybara anatomy rig (`CapyAnatomyRig.ts` in dedicated `feature-capy-anatomy` chunk, `UniverseScaleMath.ts`, `PlayStyleManager.ts`, `TelemetryReadout.tsx`, `CapyGameView.tsx`): zooming in smoothly below `0.45` in both Capytorio and Forest Games tilts into an anatomical cross-section framing, adapts `camera.near` down to `0.012`, and progressively peels coat and translucent dermis away to reveal flexing skeletal muscles, tautening tendons, moving bone skeleton (skull, articulated vertebrae, breathing ribcage, scapulae, pelvis, and limb bones), beating 4-chambered heart (lub-dub systole/diastole synced to exertion and heat stress), inflating lungs and pumping diaphragm, digestive viscera (liver, stomach, capybara cecum, kidneys), arterial/venous vascular tree with flowing blood-cell pulses, and the living brain (cerebrum, cerebellum, olfactory bulbs) and spinal/peripheral nervous system with firing motor and afferent hot-paw pain impulses.
- Added `src/capygame/engine/physics/CapyBiomechanicsAndHeatAvoidance.test.ts` (bringing the full deterministic unit suite to `24` suites) verifying heat-pipe copper/pocket geometry, cool-pocket foot search, 2-bone forelimb/hindlimb IK precision, cold vs scorching heat-pipe hopping, cardiac pulses, and progressive anatomy zoom cutaway layers.

## [1.40.1] - 2026-12-01

- Audited and aligned all 10 Capytorio `.lua` catalog packs (`public/data/capytorio/*.lua`), runtime lookup tables (`CapytorioData.ts`), Lua parser (`CapytorioLuaParser.ts`), factory engine (`CapytorioFactoryEngine.ts`), 3D models (`CapytorioVariantModels.ts`), and Capypedia (`CapytorioPedia.ts`) against upstream `wube/factorio-data` v2.1.26 (Base + Space Age + Quality + Elevated Rails + Recycler): fixed every mismatched stack size (`rocket_fuel` `20`, `centrifuge` `10`, `beacon` `20`, `space_science_pack` `200`, `supercapacitor` `100`, `foundation` `50`, `fusion_reactor` `1`, `lightning_collector` `20`, `rocket_turret` `10`, `power_switch`/`programmable_speaker`/`display_panel` `10`, plus armor `light_armor`/`heavy_armor` `1` and weapons `rocket_launcher`/`teslagun` `5`), 11 item rocket weights, `raw_fish` Space Age spoilage (`453,000` ticks), `pentapod_egg` `5MJ` chemical fuel, `uranium_fuel_cell` burnt result (`depleted_uranium_fuel_cell`), `steam` `500 C` max temperature, thruster fluid `50kJ` fuel values, `normal` quality `next_probability = 1.0`, canonical `capture_robot_rocket` naming, and 15 upcoming Base/Space Age recipes.
- Added exact Factorio `fuel_inventory_size` and `burnt_inventory_size` fields (`nuclear_reactor` `1/1`, `heating_tower` `2/2`, `boiler`/`furnaces`/`burner_mining_drill`/`burner_inserter` `1`, `tank` `2`, `locomotive` `3`) and wired `CapytorioFactoryEngine.ts` to enforce authentic manual fuel stack caps (`fuel_inventory_size * stack_size`, e.g. `50` coal or uranium fuel cells, `1` nuclear fuel) alongside Factorio's `5`-item inserter auto-insert fuel cap (`min(5, fuel_inventory_size * stack_size)`) across Nuclear reactors and all burner machines.
- Aligned machine power draws, footprints, Aquilo `heating_energy`, and module slot caps with Factorio 2.1.26: updated Factorio 2.0/2.1 inserter power (`15.1 kW` / `21.4 kW` / `59.3 kW` / `169 kW` / `337 kW`, burner inserter `144 kW`), `roboport` idle draw (`50 kW`), and `selector_combinator` (`1 kW`, `1x2` footprint & 3D model), corrected entity footprints (`rail_support` `3x3`, `tesla_turret` `4x4`, `railgun_turret` `3x5`), fixed all 24 Aquilo `heating_energy` ratings, and wired `getMachineModuleSlotLimit()` to honor per-machine catalog module slots (`assembling_machine_1` `0`, `assembling_machine_2` `2`, `assembling_machine_3` `4`, `beacon` `2`, `recycler` `4`, `electric_mining_drill`/`oil_refinery`/`chemical_plant` `3`).
- Added comprehensive Factorio 2.1.26 parity unit tests in `CapytorioCatalogSchema.test.ts` and `CapytorioFactoryEngine.test.ts` pinning stack sizes, fuel buffer limits, module slot caps, fluid specs, quality progression, and Capypedia Fuel Slots display.

## [1.40.0] - 2026-12-01

- Added Capytorio's finite-difference Thermal Heat Network and full Nuclear Power loop (`CapytorioHeatNetwork.ts`, `CapytorioFluidNetwork.ts`, `CapytorioFluidPipeRenderer.ts`, `CapytorioFactoryEngine.ts`, `CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`, lazy chunk `feature-capytorio-thermal-quality`): `5x5` `Nuclear reactor` (`40 MW` + `+100%` orthogonal neighbor bonus, burning `uranium_fuel_cell` for `200 s` into `depleted_uranium_fuel_cell` with automatic inserter fuel loading & spent-fuel extraction, 50-cell **Fuel Input** and **Spent Fuel** buffer panels, 12 ground-level copper heat ports across all 4 corners and 4 mid-edges, and 3 glowing ground-level copper bridges linking adjacent aligned reactors), `3x3` `Heating tower` (`40 MW`, `250%` efficiency, 4 ground-level copper heat ports), `1x1` flat ground-level auto-connecting 4-way `Heat pipe` (`0.00`–`0.20 m` floor-hugging copper conduits, `15 C` to `1000 C` conduction, live per-instance thermal glow, and smart-drag line placement), `3x2` `Heat exchanger` (`10 MW` converting Water to `103/s` `500 C` Steam for `5.82 MW` `Steam turbine`s with a ground-level copper heat port), sulfuric-acid-piped Uranium mining drills, and authentic `0.7%` U-235 / `99.3%` U-238 `Uranium processing` and `Kovarex enrichment`.
- Added Factorio 2.0 5-tier Quality, all 12 T1–T3 Speed/Efficiency/Productivity/Quality modules, diminishing-return Beacons (`1.5 / sqrt(n)`), and the `2x4` `Recycler` (`CapytorioQualitySystem.ts`, `CapytorioSlotIcon.tsx`, `CapytorioHud.tsx`): separates `(item, quality)` stacks cleanly with bottom-left 1–5 dot Quality badges, adds a tech-gated Recipe Quality picker on Assemblers (defaulting cleanly to `Normal` until Quality is researched), scales machine speeds and drill resource drain by Quality tier, and supports `25%` Recycler salvage with Quality upgrade loops.
- Added the Circuit Network & all 4 Factorio 2.0/2.1 Combinators (`CapytorioCircuitNetwork.ts`, `CapytorioMeshBuilder.ts`, lazy chunk `feature-capytorio-circuits-bots`): free Red and Green circuit wires rendered with pooled 3D `LineSegments`, wireless `Radar` per-surface signal buses, 1-tick double-buffered 32-bit signed `Int32` `Constant`, `Arithmetic`, multi-condition `Decider`, and 7-mode `Selector` combinators, entity enable/disable circuit gating, and `Small lamp` dynamic RGB color control.
- Added the `4x4` `Roboport` Logistic & Construction Bot Network, Planners, and Personal Equipment Grid (`CapytorioBotNetwork.ts`, `CapytorioPlayController.ts`, `CapytorioVariantModels.ts`, `CapytorioSerializer.ts`): all 5 Logistic Chests (`Active provider > Storage > Buffer > Passive provider` -> `Requester > Buffer > Storage`), zero-allocation SoA flying bots (`<= 512` instanced 3D drones), Upgrade and Deconstruction Planners (including the Factorio 2.1.25 `depletedMinersOnly` filter), Modular/Power/Power MK2/Mech Armor equipment grids with live Exoskeleton walk speed and Belt Immunity effects, `12` new dedicated 3D building silhouettes (`43` total), full `v6` save persistence for wires/quality/heat/equipment, and two new unit test suites (`CapytorioHeatAndQuality.test.ts`, `CapytorioCircuitsAndBots.test.ts`, bringing the full suite to `23` suites).
- Added a **Free Build Mode** cheat toggle (`capytorioFreeBuildMode`, default `false`) in Capytorio Settings (`CapySettingsModal.tsx`, `CapytorioFactoryEngine.ts`, `CapytorioCraftingQueue.ts`, `CapytorioBlueprintService.ts`, `CapytorioHud.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioQuickbar.tsx`): when enabled for testing builds, unlocks all recipes and Legendary quality without researching tech, lets players place any building, paste blueprints, socket modules, equip armor/equipment, or tune machines with zero pocket stock, enables instant zero-ingredient crafting (`Free` / `x5` / `x50`) for every non-fluid recipe, and adds `+10 Free` / `+50 Free` item spawn buttons on the Inventory tab while restoring normal gameplay gates cleanly when turned off.
- Added **Quickbar Item Slots & Two-Way Chest Storage Transfers** (`CapytorioFactoryEngine.ts`, `CapytorioPlayController.ts`, `CapytorioQuickbar.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`, `CapytorioSerializer.ts`): any non-fluid pocket item (such as `Uranium fuel cell`, `Nuclear fuel`, `Coal`, or plates) can be pinned into Quickbar slots (persisted across reloads) and tapped directly onto chests or reactors to insert; Storage Chests support tapping stored slots to select items (with an inline **Take** / **Pin Quick Slot** / **Capypedia** action bar and double-tap take), an explicit **`× Limit Slots`** toggle mode before marking slots red (do not fill), a compact **Put Selected Quick Slot** button paired with `x1` / `x10` / `1 Stack` / `All` move amounts, an expandable square-tile **Pocket Inventory** grid, `manualDepositHold` and logistic-chest guards so walk-by auto-collect never vacuums manually stocked supply chests, direct `Nuclear reactor` `Feed Fuel Cells (+5)` loading, and an automated `THREE.Box3` 3D footprint guard across all `43` dedicated building models.
- Fixed an orbital UFO landing physics desync (`PlayStyleManager.ts`, `CapytorioPlayController.ts`, `UfoFlightSequence.test.ts`) where landing on Capytorio from Infinite Zoom or orbit left `PhysicsWorldBridge.activeDistrict` stuck on `'sanctuary'`, causing the Capybara to sink through Capytorio's Dry Dirt to the Forest open-ocean seabed (`-1.65 m`) with only its Head Orange peeking out above ground.
- Upgraded Capytorio building and HUD ergonomics (`CapytorioFactoryEngine.ts`, `CapytorioPlayController.ts`, `CapytorioBlueprintService.ts`, `CapytorioMeshBuilder.ts`, `CapytorioElectricNetwork.ts`, `CapytorioHud.tsx`, `CapytorioQuickbar.tsx`): enabled Factorio-style in-place chest replacement across all `8` `1x1` chest types (Wooden, Iron, Steel, and all `5` Logistic chests — preserving machine ID, circuit wires, stored contents with safe pocket overflow on downgrade, slot limits, and compatible logistic configs across clicks, drags, blueprints, and bots), replaced accidental tap-to-transfer in Chest Pocket Inventory & Storage Slots with tap-to-select plus explicit `×1` / `×10` / `1 Stack` / `All` transfer buttons, auto-compacted the Copy/Paste Blueprint Toolbar into icon-only mode whenever labeled buttons overflow the viewport width, and refined smart Substation dragging to tile cleanly at exact `18`-tile (`18x18`) grid intervals while honoring shorter anchor poles and uncovered generators.

## [1.39.0] - 2026-12-01

- Extracted Capytorio's interaction, smart-drag, blueprint, tutorial, and frame-tick controller out of `PlayStyleManager.ts` into a dedicated lazy-loaded `feature-capytorio-controller` chunk (`CapytorioPlayController.ts`), keeping the core engine bundle lean (`< 340 KB`) while eliminating per-frame allocations across `PlayStyleManager.ts`, `GameplayFunMath.ts`, `CapytorioFactoryEngine.ts`, `CapytorioMeshBuilder.ts`, `CapytorioLogisticsMath.ts`, and `CapytorioData.ts`.
- Added Capytorio's multi-surface simulation spine (`CapytorioSurfaceState.ts`, `CapytorioUniverseManager.ts`) stepping the active surface at 60 Hz and background planetary or orbital surfaces at a deterministic 5 Hz catch-up cadence, split `boiler` into a first-class machine archetype (`CapytorioData.ts`, `CapytorioFluidNetwork.ts`, `CapytorioMeshBuilder.ts`, `CapytorioSerializer.ts`), and bumped Capytorio factory saves to `version: 6` (cleanly resetting legacy `v5` factory blobs while keeping outer Forest/profile/settings saves intact).
- Added two-phase revision-keyed IndexedDB factory overflow (`FactoryIndexedDbStore.ts`, `capy_game_factory_idb_v1`, documented in `public/privacy.html`) inside `ProgressionService.ts`: factories exceeding `1.5 MB` stage to IndexedDB keyed by multi-tab revision before committing a compact pointer in `localStorage`, preserve the pointer cleanly across `pagehide` teardown, hydrate seamlessly on Capytorio load and compact async save export (`exportSaveBundleJsonAsync()`), and clear cleanly on reset.
- Shipped the Factorio 2.1.25 simulation fidelity pack: unified Burner Fuel Contract across all 5 burner machines (`boiler`, `burner_mining_drill`, `stone_furnace`, `steel_furnace`, `burner_inserter`) with active-only MJ/MW burning and `burner_inserter` cold-start self-fueling, `steam_turbine` `/485` thermal scaling (`1.80 MW` at `165 C`, `5.82 MW` at `500 C`), underground belt spans `5/7/9/11` with same-tier belt weaving, pumpjack oil richness scaling and `20%` depletion floor, authentic `16/32/48`-slot chest limits, per-machine crafting category validation (`canMachineCraftRecipe`), data-driven Lua technology modifier parsing (`CapytorioLuaParser.ts`, `technologies-base.lua`), and comprehensive Phase 0B unit tests (`CapytorioPhase0B.test.ts`, bringing the full suite to `21` suites).

## [1.38.0] - 2026-12-01

- Split Capytorio's Factorio 2.1.25 data definitions into 10 lazy-fetched `public/data/capytorio/*.lua` packs (`items.lua`, `fluids.lua`, `entities.lua`, `recipes-base.lua`, `recipes-space-age.lua`, `technologies-base.lua`, `technologies-space-age.lua`, `planets.lua`, `quality.lua`, `sausage-dogs.lua`) covering Base Game 2.1.25, Space Age, 5-tier Quality, Elevated Rails, all 22 fluids, 8 CapySol planets/locations, and non-lethal Sausage Dog factions, removed Vite `.lua` source inlining (`vite.config.ts`, removed `capytorioLuaDefaults.ts`), and bumped `public/sw.js` cache generation to `v3` precaching all 10 packs offline.
- Extended `CapytorioLuaParser.ts` and `CapytorioData.ts` with multi-pack parsing (pinned Factorio 2.1.25 footprints including `Landing pad unloading bay` `4x5` and `Rail support` `4x4`, item weights, spoilage timers, Aquilo heating kW, `scrap-recycling` 12-output `shared_probability` table, and `research_trigger` definitions), dynamic barrel (`fill_*-barrel` / `empty_*-barrel`) and recycler (`*_recycling`) recipe synthesis, full purge of legacy `rocket_control_unit`, and an async browser hydration gate (`ensureCapytorioCatalogLoaded()`) wired into `CapytorioModuleLoader.ts`.
- Upgraded Capypedia to **Capypedia 2.0** (`CapytorioPedia.ts`, `CapytorioPediaView.tsx`, `WindowUiState.ts`) inside its own lazy `feature-capytorio-pedia` chunk: self-bootstraps the 10 lazy `.lua` packs even when opened directly from Infinite Zoom or Forest Games, displays `Live` vs `Upcoming` badges and status filters, adds Fluids, Planets, Quality, and Sausage Dogs categories, fixes recipe cards to render solid + fluid ingredients, multi-fluid results, and probability outputs, and corrects stale entity footprint and MJ fuel prose.
- Added `src/capygame/engine/capytorio/CapytorioCatalogSchema.test.ts` (registered in `package.json` and `scripts/test-changed.mjs`, bringing the full deterministic suite to `20` suites) validating all 10 `.lua` packs, 22 fluids, dynamic barrel/recycler synthesis, pinned Factorio 2.1.25 prototypes, `sw.js` `v3` precaching, and Capypedia 2.0 integrity.

## [1.37.0] - 2026-12-01

- Added exact game window-state persistence across reloads and mobile background tab resumes (`WindowUiState.ts`, `CapyGameView.tsx`, `CapySettingsModal.tsx`, `CapytorioPediaView.tsx`, `ProgressionService.ts`, `public/privacy.html`): automatically saves and restores open menus, drawers, and overlays under `capy_game_window_state_v1` — including Capypedia (exact open page and category filter), Settings (exact active tab), Capytorio drawers (Inventory, Craft group & selected recipe, Tech, Blueprints, World Gen, and exact inspected tile coordinates), Forest Menu/Dock, Scale Atlas, Sticker Book, Cosmic Optics, active manual Tutorial step, and utility modals — with strict mutual-exclusion sanitization and automatic cleanup when deleting save data.
- Made the Zoom Out (`-`) button infinite all the way to the Multiverse (`10^+30 m`) from every mode (`UniverseScaleMath.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): holding or pressing `-` while walking in Capytorio, flying the UFO, or exploring Forest Games climbs seamlessly through regional, stratospheric, orbital, planetary, solar, and galactic scales all the way to the Multiverse without hitting an artificial ground ceiling, with pointer capture and a locked bottom-right rail anchor so continuous holds never drop across surface-to-space transitions.
- Upgraded holding Zoom In (`+`) to immediately zoom back to ground level as fast and smoothly as possible (`UniverseScaleMath.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): drives frame-synced 60 FPS exponential zoom across all 30 orders of magnitude from the Multiverse straight back to your exact Capybara or UFO position at ground level (~2.7 s full continuous dive showing every scale band smoothly, with zero forced takeoff/landing cutscene when returning from on-foot camera zoom).
- Slowed down Capytorio autopilot tutorials for easier reading & added full tutorial step Undo (`CapytorioStarterTutorialRunner.ts`, `CapytorioCoalPowerTutorialRunner.ts`, `CapytorioTutorialDirectorBar.tsx`, `CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): added `0.1x` and `0.5x` slow-motion speed controls alongside `1x`, `2x`, and `4x`, calibrated `1x` to a calm regular walking & building pace (~3.2x gentler action cadence with natural walking speed), added automatic reading pauses before every new phase and complex building/routing step so players have time to read captions and spot target beacons, batched multi-tile belt/pipe/pole drags for clean Undo, and wired both the HUD Undo button (`Ctrl+Z`) and tutorial bar Undo button to undo tutorial placements, rewind the tutorial step cursor, pause cleanly, and replay on Resume.

## [1.36.0] - 2026-12-01

- Added a fast 3-channel (`elevation`, `moisture`, `aux`) WebAssembly SIMD macro terrain kernel (`CapytorioMacroTerrainKernel.ts`) and dedicated off-thread Web Worker (`capytorioTerrain.worker.ts`, `CapytorioTerrainWorkerBridge.ts`) using zero-copy transferable `ArrayBuffer`s: evaluates far-field Nauvis terrain in O(1) time regardless of distance (`<= 2048`-sample SIMD-optimal batches) with zero main-thread frame drops.
- Extended Capytorio's nested planetary clipmap (`CapytorioOrbitalLodMath.ts`, `CapytorioPlanetarySurfaceLayer.ts`, `CapytorioTerrainGen.ts`) from `5` to `6` rings by adding Ring 5 (`scale = 512`, `327.68 km` span) and streaming all coarse rings (`scale >= 64`) off-thread while preserving live factory footprint stamping and UFO depth-sorting invariants.
- Upgraded the land-to-orbit transition to a true 1:1 shrinking 4-tier Nauvis orbital terrain pyramid (`CapytorioMacroTerrainKernel.ts`, `UniverseShaders.ts`, `SeamlessUniverseSimulator.ts`, `PlayStyleManager.ts`): locked the curved planet sphere to an exact right-handed orthonormal surface basis (`east -> +X`, `normal -> +Y`, `south -> +Z` with zero rotational twist), bound Live Ring 5 (`327.68 km`) -> Regional (`1,310.72 km`) -> Continental (`5,242.88 km`) -> `512x256` Equirectangular Nauvis globe at exact physical tiles-per-radian (`1,192,663.3 tiles/rad`), and dissolved the flat clipmap seamlessly onto the curved sphere between `46 km` and `138 km` so continents shrink smoothly all the way out until the planet fades into interstellar space (keeping Forest World untouched on the opposite hemisphere).
- Added natural gravity-turn orbital insertion, peaceful inertial LEO/HEO UFO piloting, and supersonic atmospheric re-entry heat resistance (`OrbitalFlightPhysics.ts`, `ChronoVesselRig.ts`, `AudioService.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`, `types.ts`): ascending from atmosphere smoothly arcs via gravity-turn pitchover into a serene Keplerian planetary orbit with critically-damped saucer banking and natural prograde orbital glide, while re-entering the atmosphere at orbital velocity triggers convective stagnation heating, aerobraking drag resistance that cushions rapid plunges and bleeds off orbital speed, an incandescent animated plasma bow-shock shield & ionized wake on the UFO, aerodynamic rush audio, and a compact inline Re-entry / Orbital Speed indicator in the bottom flight strip.
- Added comprehensive unit tests in `FactorioMapGen.test.ts` and `UfoFlightSequence.test.ts` verifying O(1) far-field macro sampling, 4-tier orbital pyramid binding, exact orthonormal planet frame alignment, gravity-turn pitchover, inertial Keplerian orbit navigation, and full supersonic atmospheric re-entry heating + aerobraking curves.

## [1.35.1] - 2026-12-01

- Rationalised the top menu bar across all 3 modes (`CapyGameView.tsx`, `ProgressionAndPhysics.test.ts`, `scripts/test-capygame.mjs`) into one consistent dark-glass floating pill cluster (`Tech`, `Help`, `Menu` in Capytorio; `Scale`/`Island`, `Help`, `Menu` in Infinite Zoom and Forest Games) paired with a compact right-aligned dropdown menu (`top-menu-dropdown`): eliminates the split collapsed-pills vs full-width solid header bar flip, removes the dangling second-row `World / Alt / Factory Settings` strip and duplicate Help/Settings controls (routing `Settings` directly to the Capytorio tab while in Capytorio), supports click-outside and hardware Back dismissal, and keeps the Undo button and entity inspector panels rock-steady with zero vertical jump.

## [1.35.0] - 2026-11-30

- Added the standalone interactive **Coal Power Plant (Autopilot)** tutorial in Capypedia (`CapytorioCoalPowerTutorialPlanner.ts`, `CapytorioCoalPowerTutorialRunner.ts`, `TutorialCatalog.ts`, `CapytorioTutorialDirectorBar.tsx`, `PlayStyleManager.ts`, `CapyGameView.tsx`): watches your Capybara survey shoreline Water and Coal, build a compact 4-orientation `1 Offshore pump -> 2 Boilers -> 4 Steam engines` (`3.6 MW`) self-starting plant with smart `Pipe` + `Pipe to ground` obstacle jumping, `2` blackout-proof `Burner mining drill`s, and `2` `Burner inserter`s, kick-start `165 C` Steam, and run a `Small electric pole` relay chain back to the main factory / UFO grid.
- Added smart adoption and repair to the Coal Power Tutorial: automatically detects an existing starter-lake water network (never building a duplicate `Offshore pump`), detects an existing Coal Power Station and adopts healthy plants without duplicating or reconnecting already-connected grids (repairing only missing water, steam, coal, or disconnected pole links in-place), and ends cleanly with a clear error message if a custom World Gen map lacks reachable Water or Coal.
- Gated UFO Landing Pad `40 MW` reactor power strictly on UFO docking (`CapytorioElectricNetwork.ts`, `CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`): taking off in the UFO or landing away from the Landing Pad drops pad reactor supply to `0 MW` (keeping the pad's Substation hub relay intact so connected Coal or Solar generators keep the base powered seamlessly).
- Upgraded Capytorio movement & traversal polish (`SurfaceCollisionMath.ts`, `CapytorioFactoryEngine.ts`, `CapytorioMeshBuilder.ts`, `PlayStyleManager.ts`): electric power poles are now walkable with a smooth lateral weaving & torso-lean animation (preventing hang-ups while smart-dragging poles), crossing pipelines triggers a parabolic pipe-vault jumping animation, riding a belt into a connected `Underground belt` smoothly plunges down inside the entrance hood ramp and carries the Capybara underground at the exact item belt speed (`1x / 2x / 3x` by belt tier) before popping out of the exit hood (with automatic safe surface-eject if the exit tunnel is deconstructed, rotated, or escaped with `[Space]`), and idling in front of an idle inserter for 5 seconds when empty space is nearby triggers the inserter to playfully lift and relocate the Capybara into the open tile (instantly releasing on move, jump, or demolish).
- Added full Capybara water swimming & subtle wet-dog fur shake animations across Capytorio and Forest Games (`SurfaceCollisionMath.ts`, `AudioService.ts`, `PlayStyleManager.ts`): stepping into water triggers a joyful dive-in leap with a synthesized bubble-plop splash (`AudioService.playWaterPlop`) and frothy droplet crown, swimming submerges the torso so only the Capybara's head, eyes, ears, and hat poke serenely above the shimmering water with trailing wake ripples, stepping onto dry land triggers a parabolic exit leap and splash, and landing on shore automatically performs a subtle spine-pivoted axial wet-dog fur roll flinging radial water droplets with rhythmic foley (`AudioService.playFurShake`).
- Updated smart electric pole dragging Undo behavior (`CapyGameView.tsx`): pressing Undo after dragging a long line of electric poles now removes only the last pole placed (while smart belt and pipe drags remain batched as a single Undo action).
- Upgraded smart-drag hero following for poles, pipes, and belts (`SurfaceCollisionMath.ts`, `PlayStyleManager.ts`): the Capybara now preserves its exact starting relative offset from the drag cursor (trotting strictly parallel alongside placed items without pulling closer), auto-paths smoothly around solid buildings and water obstacles, and keeps the oblique camera tracking smoothly along the unperturbed parallel corridor so dragging long straight lines stays effortless.
- Added intelligent `Underground belt` placement and smart-dragging over existing regular belts (`CapytorioFactoryEngine.ts`, `CapytorioMeshBuilder.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): clicking an `Underground belt` over a regular belt fast-replaces it (inheriting direction, refunding the belt, and clearing straight same-direction belts when completing an unpaired span while preserving perpendicular crossing belts), and smart-dragging an `Underground belt` smoothly replaces a straight section of regular belts with paired underground hoods (supporting backward flow-preserving drags, pull-back belt restoration, chaining past max span, and single-click batched Undo).
- Upgraded storage chests to authentic Factorio 2.1.25 per-item stack sizes (`CapytorioData.ts`, `CapytorioFactoryEngine.ts`, `CapytorioHud.tsx`) — including `100` for Iron/Copper/Steel plates, gears, belts, and pipes, `50` for ores, coal, stone, poles, inserters, and boilers, and `200` for circuits, copper cables, and science packs — while keeping player pocket inventory unlimited, and added a Capytorio Settings toggle (`Auto-Collect Nearby Chests`, on by default) so players can disable walk-by chest collection for classic Factorio manual chest removal (`CapySettingsModal.tsx`, `ProgressionService.ts`, `types.ts`).
- Improved the Character Inventory & Crafting drawer (`CapytorioInventoryCraftDrawer.tsx`): prominently displays the currently highlighted (hovered or selected) crafting recipe's full name, yield, craft time, footprint, and pocket stock on its own title line without needing a tooltip, and adds inline `Craft` / `x5` / `All` controls directly on the Inventory tab for the selected pocket-craftable item.
- Added dedicated Stage 3 unit, coexistence, repair, water-adoption, and 25-seed + 5-preset soak tests in `CapytorioCoalPowerTutorial.test.ts` (bringing the full deterministic suite to `19` suites across `package.json` and `scripts/test-changed.mjs`) and routed all Coal Power tutorial modules into the lazy `feature-capytorio-tutorial` chunk.
- Added Beta and PR preview branch detection & merged-PR redirect (`appVersion.ts`, `PwaService.ts`, `public/sw.js`, `public/404.html`, `AppErrorBoundary.tsx`, `main.tsx`, `CapytorioPediaView.tsx`, `CapyGameView.tsx`, `FeedbackService.ts`): detects `/beta/` and `/pull/<N>/` preview deployments, bypasses and purges scope-local Service Worker caches so rapid redeploys never pin stale hashed chunks, automatically self-heals on `vite:preloadError` or dynamic-import chunk 404s (with a `sessionStorage` reload loop guard documented in `public/privacy.html` and HTTP `max-age=600` cache busting), warns and automatically redirects merged/closed `/pull/<NNN>/` URLs back to the main release while preserving `#hash` routes (showing a friendly redirect toast on Main), and displays the active `BETA` / `PR #N` channel badge in Capypedia About, Error Recovery, and Feedback metadata.
- Split Capypedia Tutorials into two dedicated Guide pages (`TutorialCatalog.ts`, `CapytorioStateGuard.ts`, `CapytorioPedia.ts`, `CapytorioPediaView.tsx`, `CapyGameView.tsx`): **Capytorio Tutorials** (Smart Starter Factory Autopilot, Coal Power Plant Autopilot, and the refreshed **Capytorio Controls & Basics** manual guide) and **CapyGame Tutorials** (Infinite Zoom, Forest Games & Capy-Snake, and Pilot/Ship/Universe Setup) with cross-navigation buttons, mode-aware routing from the tutorial banner, and proper amber primary **Start Tutorial** buttons on each card.

## [1.34.0] - 2026-11-30

- Implemented Factorio 2.0/2.1 segment-based Fluid Mechanics in Capytorio (`CapytorioFluidNetwork.ts`, `CapytorioFactoryEngine.ts`, `CapytorioData.ts`): added all `8` base fluids (`Water`, `Steam`, `Crude oil`, `Heavy oil`, `Light oil`, `Petroleum gas`, `Lubricant`, `Sulfuric acid`), O(1) contiguous fluid segments with `320x320` max extent enforcement, fluid-mixing rejection, one-click `Flush Fluid`, directional `1x2` `Pump` (`1,200/s` when powered), `3x3` `Storage tank` (`25,000` capacity), shoreline-validated auto-orienting `Offshore pump` (`1,200/s` Water at `15 C`), thermal `3x2` `Boiler` (`60/s` `165 C` Steam), load-throttled `3x5` `Steam engine` (`900 kW`) & `Steam turbine` (`5.82 MW`) coupled directly into `CapytorioElectricNetwork`, fluid `Pumpjack` Crude oil extraction, `5x5` `Oil refinery` multi-fluid outputs, `3x3` `Chemical plant`, and `Assembling machine 2/3` fluid inputs.
- Expanded the canonical Factorio 2.1.25 Lua catalog (`public/data/capytorio/recipe.lua`, `public/data/capytorio/technology.lua`, `CapytorioLuaParser.ts`) to `114` recipes, `41` technologies, and `59` placeables: added `Storage tank`, `9` authentic oil/cracking/chemical recipes (`Basic oil processing`, `Advanced oil processing`, `Heavy oil cracking`, `Light oil cracking`, `Lubricant`, `Sulfuric acid`, and all `3` `Solid fuel` oil recipes), converted all `11` Stage 1 placeholder recipes (`Plastic bar`, `Sulfur`, `Battery`, `Explosives`, `Concrete`, `Processing unit`, `Electric engine unit`, `Rocket fuel`, and all `3` Express belts) to require real piped fluids, and added all `11` Factorio fluid technologies (`Fluid handling` through `Rocket fuel`).
- Added Unified Smart Dragging for both Pipelines and Belts (`CapytorioSmartDragPlanner.ts`, `CapytorioCraftingQueue.ts`, `CapytorioFactoryEngine.ts`, `SurfaceCollisionMath.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): dragging `Pipe` lays continuous orthogonal pipe runs and automatically jumps obstacles with `Pipe to ground` pairs (up to `10` tiles center-to-center), dragging `Transport belt` / `Fast` / `Express` belts automatically jumps obstacles with matching `Underground belt` pairs (`5 / 7 / 9` tiles), the hero Capybara automatically trots along (flanking beside solid pipelines, with smooth viewport-edge speed boost) to keep up, and running out of belts, pipes, underground variants, or poles mid-drag automatically crafts more from available pocket materials (recursively resolving intermediates while respecting recipe unlocks and fluid-only exclusions).
- Added 3D fluid visuals (`CapytorioFluidPipeRenderer.ts`, `CapytorioVariantModels.ts`, `CapytorioMeshBuilder.ts`): instanced 4-way auto-connecting pipes (`0..15` neighbor bitmask) with live fluid-tinted sight-glass windows, dashed underground `Pipe to ground` connector previews, color-coded fluid port arrow overlays in Alt-Mode and while placing fluid buildings, and dedicated authentic-footprint 3D models (`3x2` `Boiler`, `3x3` `Storage tank`, `1x2` `Pump`, `3x5` `Steam engine` / `Turbine`, `5x5` `Oil refinery`).
- Added Fluid System Gauge bars (fluid swatch, volume, temperature in C, segment total, `320x320` extent alert, and `Flush Fluid` button), machine-category recipe filtering for Oil refineries & Chemical plants, and fluid ingredient / multi-fluid output badges across the Entity Info Panel, Machine Inspector Modal, and Capypedia (`CapytorioEntityInfoPanel.tsx`, `CapytorioHud.tsx`, `CapytorioPedia.ts`).
- Bumped the Capytorio factory save schema cleanly from `version: 4` to `version: 5` (`CapytorioSerializer.ts`, `CapytorioStateGuard.ts`), persisting per-machine `fluidBoxes` amounts and temperatures and discarding legacy `v4` factory saves on load while preserving Infinite Zoom, Forest Games, settings, and profile saves.
- Added comprehensive unit test coverage in `CapytorioFluidNetwork.test.ts` (bringing the full unit suite to `18` suites across `package.json` and `scripts/test-changed.mjs`) and routed `CapytorioFluidPipeRenderer.ts` into the lazy `feature-capytorio-3d` chunk to keep all non-vendor chunks under `500 KB`.

## [1.33.0] - 2026-11-30

- Implemented Factorio 2.1.25 connected electrical networks in Capytorio (`CapytorioElectricNetwork.ts`, `CapytorioFactoryEngine.ts`, `CapytorioData.ts`): electric poles (`Small electric pole` `5x5` / `7.5`, `Medium electric pole` `7x7` / `9`, `2x2` `Big electric pole` `4x4` / `32`, and `2x2` `Substation` `18x18` / `18`) automatically form connected copper-wire graphs (Gabriel-pruned, up to `5` auto-wires per pole) with authentic Factorio kW/MW demands and `0..100%` per-network power satisfaction (`0%` halts unpowered electric machines with a `No Power` status and floating No-Power bolt).
- Upgraded the UFO Landing Pad at `(0, 0)` into a built-in `40 MW` substation hub (`18x18` supply area covering `[-9..+9]`, `18`-tile wire reach for auto-connecting nearby poles) stocked with `36` `Small electric pole`s (`42` total including `6` in the starter pocket), and wired the Starter Mall sample blueprint's `4` Steam engines into the grid (`FactorioBlueprintCodec.ts`).
- Added 3D electrical visuals (`CapytorioPowerWireRenderer.ts`, `CapytorioMeshBuilder.ts`): sagging copper catenary wire lines between connected poles, cyan wire-reach preview lines and translucent blue supply-area coverage overlays while holding or placing any pole, and pulsing camera-facing No-Power lightning bolt alerts above unpowered machines.
- Added Factorio-style smart pole drag placement (`CapytorioElectricNetwork.ts`, `CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): dragging any electric pole automatically spaces placements at maximum wire reach or tightens spacing when needed to power unpowered machines along the drag path.
- Added live Solar panel day/night power scaling (`60 kW` peak tied to the 7-minute `420s` Nauvis cycle via `computeFactorioSolarOutput01` in `FramePerformanceGovernor.ts` and `RealisticWorldEnvironment.ts`), `5 MJ` / `300 kW` Accumulator charge and discharge buffering with Factorio's 3-tier priority order (`Solar > Steam/UFO > Accumulator`), two new Factorio technologies (`electric-energy-distribution-2` and `electric-energy-accumulators`, bringing the catalog to `30` technologies), and the Electric Network Info card inside any Pole or Landing Pad inspector modal (`CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`).
- Updated the Smart Starter-Factory Autopilot Tutorial (`CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`) to automatically wire `Small electric pole` relay chains and supply coverage to every Stone, Iron, Copper, and Hub outpost across all Nauvis map seeds and presets.
- Bumped the Capytorio factory save schema cleanly from `version: 3` to `version: 4` (`CapytorioSerializer.ts`, `CapytorioStateGuard.ts`), persisting per-accumulator stored energy (`accumulatorEnergyMj`) and discarding legacy `v3` factory saves on load while preserving Infinite Zoom, Forest Games, settings, and profile saves.
- Added dedicated unit test coverage in `CapytorioElectricNetwork.test.ts` (bringing the full unit test suite to `17` suites across `package.json` and `scripts/test-changed.mjs`) and moved `CapytorioVariantModels.ts` and `CapytorioPowerWireRenderer.ts` into the lazy `feature-capytorio-3d` chunk to keep all non-vendor chunks well under the `500 KB` budget.

## [1.32.0] - 2026-11-30

- Aligned Capytorio's existing item, building, recipe (`106` recipes), and technology (`28` technologies) catalog to Factorio 2.1.25 naming (official English Sentence case), exact non-fluid ingredients, craft times, and batch result counts (`public/data/capytorio/recipe.lua`, `public/data/capytorio/technology.lua`, `CapytorioLuaParser.ts`, `CapytorioData.ts`): added Factorio 2.1 `categories` array parsing and `0.5s` default `energy_required`, removed the obsolete `rocket-control-unit` prototype, updated `rocket-part` to `10` Processing units + `10` Low density structures + `10` Rocket fuel, and removed `Fresh orange` / `Bio-yuzu nutrient` from all core Factorio recipes while keeping optional `Bio-yuzu nutrient` grove fuel.
- Unified Capytorio's dual building/item inventories into a single `pocketItems` inventory (`CapytorioFactoryEngine.ts`, `CapytorioCraftingQueue.ts`, `CapytorioInventoryLogic.ts`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioQuickbar.tsx`, `CapytorioHud.tsx`, `CapytorioPedia.ts`, `CapytorioPediaView.tsx`), removing the duplicate `Machines` craft tab so all starter buildings and upgrades live cleanly in `Logistics` and `Production` with zero duplicate entries in Inventory, Crafting, Quickbar, or Capypedia.
- Upgraded `Electric furnace` to its authentic `3x3` footprint (while keeping `Stone furnace` and `Steel furnace` at `2x2` with `1.0 / 2.0 / 2.0` smelting speeds), locked crafting additional Electric furnaces behind `Advanced material processing 2`, and stocked the UFO Landing Pad with `16` finished Electric furnaces (`20` total with `4` in the starter pocket) plus vanilla starter plates, gears, and circuits so players and the Smart Starter-Factory Tutorial can build automated smelting immediately (`CapytorioData.ts`, `CapytorioVariantModels.ts`, `CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`).
- Added authentic `Wood` (`5.0s` burn) tree harvesting (`+3 Wood` plus `+1` bonus `Fresh orange` per grove tree) and dynamic fuel lookup across Steam engines (`CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`, `CapytorioEntityInfoPanel.tsx`).
- Bumped the Capytorio factory save schema cleanly from `version: 2` to `version: 3` (`CapytorioSerializer.ts`, `CapytorioStateGuard.ts`), discarding legacy `v2` factory saves on load to start a clean Factorio 2.1.25 starter frontier while preserving all Infinite Zoom, Forest Games, settings, and profile saves.
- Polished Capytorio Inspect, Chest, and Capypedia UX (`CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`, `CapytorioQuickbar.tsx`, `CapytorioInventoryLogic.ts`, `CapytorioPedia.ts`, `CapytorioPediaView.tsx`, `PlayStyleManager.ts`): first tap pins any tile/building to the top-right inspector with live hold-and-drag updates while walking, second tap or `Open` opens the centered modal without backdrop flicker, bare terrain tiles (`Meadow Grass`, `Water`) no longer open empty modals, `Assembler Recipe` only renders on Assembling Machines, storage chests hide input/craft progress and combine all 12 storage slots with the red-bar slot limit, and Capypedia removes legacy `"Starter Building"` / `"Starter Kit"` labels and the `"Click any entity below"` helper line.
- Made belt splitters treat the riding player hero like a conveyor item by alternating output lanes (`Left -> Right -> Left -> Right`) via dedicated `splitterHeroToggle` with throttled lateral centering (`CapytorioFactoryEngine.ts`), slowed the world day/night cycle to Factorio's authentic 7-minute (`420s`) Nauvis cycle with `50%` Day (`210s`), `20%` Dusk (`84s`), `10%` Night (`42s`), and `20%` Dawn (`84s`) lighting phases (`FramePerformanceGovernor.ts`, `RealisticWorldEnvironment.ts`, `PlayStyleManager.ts`), and updated the on-foot Home button to walk back to wherever the UFO is currently landed while keeping in-flight Home autopilot returning to the Landing Pad (`UfoFlightSequence.ts`, `PlayStyleManager.ts`).

## [1.31.7] - 2026-11-30

- Made inspecting the parked UFO on the Capytorio Launch Pad 100% consistent and removed automatic UFO boarding on click/tap or `[E]` key (`PlayStyleManager.ts`, `CapyGameView.tsx`, `TelemetryReadout.tsx`): tapping the parked UFO mesh or anywhere on the 3x3 Launch Pad opens the Landing Pad Inspector Modal cleanly, while boarding now occurs strictly when pressing the explicit `Board UFO` button.
- Allowed walking freely through Capytorio Belt Splitters from any direction (`CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`) without opposing pushback or lateral suction when actively walking, while preserving passive conveyor riding through splitters.
- Increased the UFO Landing Pad starter power core from `12 MW` to `40 MW` and expanded the starter supply kit (`160` Iron Plates, `50` Iron Gears, `40` Copper Plates, `24` Stone, `20` Electronic Circuits, `16` Coal) (`CapytorioData.ts`, `CapytorioFactoryEngine.ts`, `CapytorioPedia.ts`) so players and the tutorial can build all starter electric mining drills, foundries, inserters, chests, splitters, and a generous supply of belts at 100% power without needing Coal power early.
- Upgraded Interactive Starter Tutorial hero pathfinding (`CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`) from 4-way horizontal/vertical L-paths to 8-directional Octile A* with thick-ray line-of-sight smoothing, exact physical solid-collider matching (`isCapytorioMachineSolid`, including Inserters and Underground Tunnels), wall-clearance preference, and persistent walkable stuck-escape detours so the Capybara walks directly toward destinations and smoothly steers around obstacles without getting stuck.
- Added streaming belt placement during the Interactive Starter Tutorial (`CapytorioStarterTutorialRunner.ts`) so the Capybara begins laying transport belts as soon as the first crafted belt completes while remaining belts keep crafting in the pocket queue.
- Streamlined the Interactive Starter Tutorial into 7 clean phases (`CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`): Phase 1 builds the unified Stone mining site in a single visit (Stone Drills onto a belt feeding both a raw Stone Storage Chest and a belt-fed Electric Foundry outputting Stone Bricks via belt + Inserter into a Stone Brick Storage Chest, with no second Stone visit), Phase 2 builds all 4 direct-insertion Iron Drills and Foundries first and places a single canonical Iron Plate Storage Chest at the Iron mining site (with zero duplicate Hub chest), the Coal mining/generator phase is skipped entirely (running at 100% on the 40 MW UFO core), and pre-existing belt-draining furnaces can no longer freeze the tutorial on `Smelting iron plates (0/5)`.
- Hardened Interactive Tutorial startup (`CapyGameView.tsx`, `PlayStyleManager.ts`) by closing open drawers, unpausing, clearing residual movement inputs, clearing stale autopilot banners when launching other tutorials, and recovering cleanly from stale lazy-chunk errors after a fresh deploy.

## [1.31.6] - 2026-11-30

- Fixed Capytorio Assembling Machine, Furnace, and Mining Drill output buffers overfilling past capacity (such as `21/20` on `×2` recipes like Iron Gear Wheel or when productivity bonuses trigger): machines now require `output + batchSize <= cap` before starting a craft or emitting productivity bonuses (`CapytorioFactoryEngine.ts`).
- Added live input buffer capacity display (`X/Y`, e.g. `16/16` for 1-ingredient recipes, `X/32` for 2-ingredient recipes, `X/16` for Furnaces/Generators) alongside output capacity in both the Machine Info Window progress summary and `INPUT` buffer header (`CapytorioFactoryEngine.ts`, `CapytorioHud.tsx`).

## [1.31.5] - 2026-11-30

- Guaranteed live game and Capytorio factory state (including filled machine output buffers, input buffers, belt items, and craft queues) are persisted synchronously to `localStorage` before the browser reloads or unloads (`beforeunload`, `pagehide`, and `visibilitychange` when hidden), while preserving optimistic multi-tab revision protection so stale tabs never overwrite newer saves or resurrect deleted data (`ProgressionService.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`).
- Added passive Capytorio factory simulation dirty tracking with zero per-frame allocations and automatic 10-second off-frame checkpoints (`requestIdleCallback`), fixed `onCapytorioFactorySaved` to write synchronously on immediate unload flushes instead of deferring inside an async React state updater, and marked completed pocket crafts dirty immediately.

## [1.31.4] - 2026-11-30

- Added modular unit-test scripts (`test:unit:core`, `test:unit:universe`, `test:unit:capytorio`, `test:unit:tutorial:soak`) and a smart changed-file test runner (`npm run test:changed` via `scripts/test-changed.mjs`) so local development only runs relevant suites while keeping full CI coverage intact.
- Sped up `CapytorioStarterTutorial.test.ts` by running a single fresh random Nauvis seed per execution (logged for reproducibility and overridable deterministically via `CAPY_TUTORIAL_SEED=<N>`), with the full 25-seed / 5-preset soak available on demand via `npm run test:unit:tutorial:soak` (`CAPY_TUTORIAL_FULL_SEEDS=1`).

## [1.31.3] - 2026-11-30

- Fixed Capytorio Assembling Machines (as well as Furnaces and Mining Drills) appearing to keep working indefinitely when their output buffer is full due to a backed-up belt (`CapytorioFactoryEngine.ts`, `CapytorioMeshBuilder.ts`): stopped walk-by auto-pickup (`collectFromNearbyChestsAndOutputs`) from silently draining Assembling Machine and Furnace outputs while standing nearby, made output inserters check the exact perpendicular far belt lane before picking up items, reset `craftProgress` cleanly to `0` as soon as the output buffer hits capacity, and froze 3D gears, press heads, drill augers, and status lamps until space opens up.
- Improved the Capytorio machine info window (`CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`): collapsed **Module Sockets** details by default when no modules are installed (tap to expand), and kept the **Input / Output Buffer** sections permanently rendered at a static minimum height (with live output capacity labels) so buttons and controls never shift while items enter and leave buffers.

## [1.31.2] - 2026-11-30

- Added internal development roadmap documentation and excluded internal dev planning files from public mirror exports.

## [1.31.1] - 2026-11-30

- Added dedicated [`CAPYTORIO.md`](./CAPYTORIO.md) documenting the complete Capytorio subgame architecture, lazy-loaded Vite chunk boundaries, Factorio Lua recipes/techs, WASM Nauvis mapgen, Smart Starter-Factory Autopilot tutorial, unified Capypedia/HUD drawers, controls, persistence, and unit tests.
- Upgraded `AGENTS.md` with Node 22 `.unref?.()` test hygiene, cross-chunk modal isolation rules, clean-room `capyboop/capygame` mirror guardrails, `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0` licensing policy, multi-tab save safety, lockfile hygiene, and task-sizing guidance.
- Audited and synchronized all CapyGame project documentation (`GAME.md`, `TESTING.md`, `TODO.md`, `CONTRIBUTING.md`, `SUPPORT.md`, `SECURITY.md`, `README.md`, `docs/ANDROID_PLAY_STORE.md`, and `public/privacy.html`), fixing modal filenames, adding missing module/settings rows (`masterVolume`, `sfxVolume`, `musicVolume`, `uiSoundsEnabled`, `'mist'`, `gpuBloomStrength`), updating CI timeout/concurrency docs, and documenting `capy_game_last_route_v1` and `capy_last_route` in Privacy Policy Section 2 with matching regression tests in `SaveAndCloudSync.test.ts`.

## [1.31.0] - 2026-11-30

- Combined the **About CapyGame** and **Interactive Tutorials** pages directly into **Capypedia** as native entries under a new **Guide** category (`CapytorioPedia.ts`, `CapytorioPediaView.tsx`, `CapytorioStateGuard.ts`), accessible across Infinite Zoom, Forest Games, and Capytorio from a single lazily loaded Capypedia modal in `CapyGameView.tsx`.
- Made **About CapyGame** (`about`) the default Capypedia page whenever you first press **Help** or open Capypedia with nothing selected/inspected (and as a safe, non-mutating fallback for empty or unknown entry IDs), with a prominent in-Capypedia link on the About page that opens the **Interactive Tutorials** (`tutorials`) entry with full Back/Forward navigation.
- Preserved all About content (version badge, quick controls, Wube Software / Factorio and Frank Hamand / `factorio-mapgen` attribution, Settings, Send Feedback, Privacy Policy, Terms of Service, Report a Bug, and Resume Game) and all 5 interactive tutorial cards inside Capypedia, wired the active Tutorial Banner's **All Tutorials** button directly to the Tutorials entry, and split Capypedia's pure-data catalog (`feature-capytorio-catalog`) and SVG icons (`feature-capytorio-icons`) in `vite.config.ts` so opening Help in Infinite Zoom or Forest Games never downloads Three.js, WASM mapgen, or the Capytorio factory engine.

## [1.30.3] - 2026-11-29

- Hardened `.github/workflows/deploy-branch.yml` with explicit job timeouts (`timeout-minutes: 15` on `Build & Test`, `timeout-minutes: 10` on `Deploy to GitHub Pages`) and moved `cancel-in-progress: true` onto the `build` job so newer commits immediately cancel superseded or stuck builds while keeping the short `deploy` job serialized (`deploy-pages`, `cancel-in-progress: false`) to prevent half-aborted Pages publishes.
- Enabled `cancel-in-progress: true` on `.github/workflows/deploy-cloudflare.yml` (which already enforces `timeout-minutes: 10` and performs atomic Wrangler Worker deploys) so newer `main` commits immediately supersede in-flight Cloudflare builds, and updated CI regression tests in `ProgressionAndPhysics.test.ts`.

## [1.30.2] - 2026-11-29

- Switched CapyGame's source code license from `AGPL-3.0-or-later` to the canonical **PolyForm Noncommercial License 1.0.0 (`PolyForm-Noncommercial-1.0.0`)** (`LICENSE`, `package.json`, `package-lock.json`) and aligned original creative assets to **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (`CC BY-NC-SA 4.0`)** (`ASSETS_LICENSE.md`) so the repository stays free to play, read, learn from, and mod noncommercially while prohibiting third-party commercial cloning or ad-monetized repackaging.
- Updated `README.md`, `THIRD_PARTY_LICENSES.md`, `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `public/terms.html` (including explicit permission for gameplay recording/streaming), and license regression assertions in `TutorialCatalog.test.ts` to accurately describe CapyGame as source-available under `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0`.

## [1.30.1] - 2026-11-29

- Moved the About CapyGame action buttons (Settings, Send Feedback, Privacy Policy, Terms of Service, Report a Bug, and Resume Game) inside the scrollable modal body (`CapyAboutModal.tsx`) so they appear cleanly at the bottom after scrolling down instead of occupying persistent vertical space on mobile screens.

## [1.30.0] - 2026-11-29

- Updated the Capytorio **Help** button (`CapyGameView.tsx`, `CapytorioStateGuard.ts`) and Building Inspector header (`CapytorioHud.tsx`) so pressing Help while inspecting any base or variant building (either in the Building Inspector modal or pinned in the Entity Info panel) opens that building's Capypedia entry directly along with its live inspection context.
- Added **Place More (`×N`)** and **Craft +1** action buttons to both the Building Inspector window (`CapytorioHud.tsx`) and the expanded Entity Info panel (`CapytorioEntityInfoPanel.tsx`, backed by `resolveInspectedBuildingBuildState` in `CapytorioInventoryLogic.ts`) so players can immediately equip more of the inspected building from inventory, or craft more directly if none remain in inventory.

## [1.29.0] - 2026-11-29

- Added mobile-friendly long-press support (`CapytorioLongPress.ts`, `CapytorioSlotIcon.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioQuickbar.tsx`, `CapytorioHud.tsx`) so pressing and holding any inventory item, crafting recipe/building, quickbar slot, or assembler recipe for 450 ms opens its Capypedia entry without needing an Alt key, complete with a golden hold progress bar, touch vibration feedback, scroll-movement cancellation, and post-trigger ghost-click/context-menu suppression so lifting your finger never dismisses Capypedia.
- Updated the Capytorio **Help** button (`CapyGameView.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioInventoryLogic.ts`) to automatically open the Capypedia entry for whichever inventory item (including non-placeable materials like Iron Plate) or crafting recipe/building is currently selected inside the Character drawer.

## [1.28.0] - 2026-11-29

- Added multi-tab local save conflict protection in `ProgressionService.ts` using an optimistic save revision and per-tab ownership marker (`capy_game_save_meta_v1`) alongside `capy_game_save_v3` and `capy_game_settings_v1`, preventing stale browser tabs from silently overwriting newer progress in `flushPendingSave()` or `saveSettings()`.
- Added live cross-tab synchronization via `window` `storage` events and `BroadcastChannel` (with graceful fallback) that immediately pauses autosaving in older background tabs, seamlessly refreshes tabs with no unsaved local changes on focus, and surfaces a mobile-friendly in-app banner (`CapySaveConflictBanner.tsx`) with **Load Latest Save** and **Keep Playing Here** (with explicit inline replacement confirmation) whenever local state diverges.
- Updated `resetStats()` ("Delete all save data") and `importSaveBundleJson()` (Save Import / Cloud Restore) to advance the save revision and broadcast immediately so stale tabs never resurrect deleted or older data on `pagehide` or `visibilitychange`, documented `capy_game_save_meta_v1` in Section 2 of `public/privacy.html`, and added deterministic multi-tab unit tests in `SaveAndCloudSync.test.ts`.
- Unified the Capytorio Character Inventory (`CapytorioInventoryCraftDrawer.tsx`, `CapytorioInventoryLogic.ts`) to remove the separation between starter buildings and regular inventory contents (merging and deduplicating into one grid), added **Owned / All Items** and **All / Craftable** visibility toggles, and changed crafting menu tiles so tapping selects the item first instead of auto-crafting before pressing **Craft**.

## [1.27.0] - 2026-11-29

- Upgraded the Capytorio Smart Starter Factory Tutorial planner (`CapytorioStarterTutorialPlanner.ts`, inside the lazy `feature-capytorio-tutorial` chunk) to collect all starter items from the UFO Landing Pad first, build direct-insertion Mining Drill -> Electric Foundry arrays directly on Iron (symmetric 2+2 array preferred), Copper, and Stone (Drill -> Foundry -> Supply Chest) patches, and branch Iron Plates off the main bus via a Belt Splitter into an extendable 3-Assembler Iron Gear production line.
- Added 8-symmetry rotatable and mirrorable Starter Hub placement (4 rotations by 2 horizontal mirror states) with automatic 2-block split hub fallback on cramped or watery seeds, spatial column-sweep build ordering, Underground Tunnel-capable A* belt routing (`routeBeltWithTunnels`), and existing player-factory adoption (reusing working player Coal Power Generators, Stone Brick foundries, or direct-insertion smelters).
- Upgraded the tutorial autopilot runner (`CapytorioStarterTutorialRunner.ts`) with empty-chest stall recovery and upstream self-repair (diagnosing power, drills, foundries, belts/tunnels, splitters, and inserters), walking toward the next build site while pocket-crafting, dynamic mid-run belt re-routing around player-placed obstacles with Underground Tunnels, and continuous reactive power monitoring below 85% grid satisfaction.
- Expanded `CapytorioStarterTutorial.test.ts` to verify UFO salvage ordering, direct-insertion layouts, extendable Gear lines, 8-symmetry hub rotation, 2-block split fallback, Underground Tunnel routing, walk-while-crafting, dynamic belt re-routing, empty-chest self-repair, reactive power recovery, and player-factory adoption across 25+ seeds and all 5 presets.

## [1.26.2] - 2026-11-29

- Renamed the Settings "Reset State" / "Start Over" button to "Delete all save data" and guarded it behind an in-app confirmation dialog (`CapySettingsModal.tsx`, `CapyGameView.tsx`) so players cannot accidentally erase local progress, unlocks, sanctuary buildings, or their Capytorio factory in a single click.
- Added regression coverage in `ProgressionAndPhysics.test.ts` verifying the "Delete all save data" button label and in-app confirmation dialog invariants.

## [1.26.1] - 2026-11-29

- Upgraded the Capytorio Smart Starter Factory Tutorial iron smelting layout from 2 split foundries to a clean 4-in-a-row Electric Foundry manifold line with an optional second Iron Mining Drill, dedicated Iron Plate and Copper Plate Supply Chests, balanced Gear Assembler iron feed, and a Belt Supply Chest slot cap so starter plates stockpile rapidly without starving downstream Inserter production (`CapytorioStarterTutorialPlanner.ts`).
- Upgraded `CapytorioStarterTutorialRunner.ts` and `PlayStyleManager.ts` to calculate full-phase material budgets, stock up strictly from Supply Chests in batched trips (zero direct belt pickups), pause proximity auto-pickup while autopilot is active, and batch-craft machines and belt lines cleanly per step instead of running back and forth for a few plates at a time.
- Redesigned `CapytorioTutorialDirectorBar.tsx` to consolidate `1x`, `2x`, and `4x` into a single cycle-speed button and move all action controls onto a dedicated right-aligned row below the full-width status and metrics lines so mobile layouts never compress captions vertically.
- Expanded `CapytorioStarterTutorial.test.ts` to assert the 4-in-a-row Iron Foundry layout, zero direct belt pickups, batched Supply Chest trips, and live production across all 25+ planner seeds and 5 full-simulation seeds.

## [1.26.0] - 2026-11-29

- Enabled direct fast-replacement of existing Transport Belts when placing any Splitter tier (single clicks, drag-placement, and blueprint pasting) without requiring manual belt deconstruction first, refunding replaced belts and their carried items to pocket stock with green placement previews and atomic single-step Undo/Redo support (`CapytorioFactoryEngine.ts`, `CapytorioBlueprintService.ts`, `CapytorioMeshBuilder.ts`, `PlayStyleManager.ts`).
- Made Splitters passable to the player capybara (`SurfaceCollisionMath.ts`) and upgraded zero-allocation conveyor momentum (`CapytorioFactoryEngine.getBeltMomentumAtLocalPos`) so riding a belt into a splitter smoothly pulls the capybara inside and routes it through the splitter's Left/Right output lanes like an item (honoring tier speed, output priority, item filter exclusion, connected outgoing belts, and alternating 50/50 splitting).
- Added unit tests in `CapytorioFactoryEngine.test.ts` and `UfoFlightSequence.test.ts` covering 1-belt and 2-belt splitter replacement, failure stock preservation, Undo/Redo restoration, splitter collision passability, and item-like hero splitter transit.

## [1.25.3] - 2026-11-29

- Hardened the post-deploy Cloudflare smoke test so Cloudflare edge bot challenges (`HTTP 403` with `cf-mitigated` / challenge markers) against CI `curl` probes fall back cleanly to verifying the active `capygame` Worker deployment via the authenticated Cloudflare API while keeping Cloudflare Bot Fight Mode enabled and still failing on real HTTP errors or misconfigured redirects.

## [1.25.2] - 2026-11-29

- Fixed Smart Starter Factory Tutorial planning failures on close or inverted Nauvis resource layouts (including seed `5999915`) by upgrading `CapytorioStarterTutorialPlanner.ts` with multi-directional perimeter drill diversity, an ore-avoiding multi-anchor hub search, a binary-heap A* belt router with wider search bounds, and open top-corridor Copper approach protection.
- Fixed starter smelting deadlocks in Phases 2 and 4 (`CapytorioStarterTutorialRunner.ts`) by requiring full drill-to-furnace belt connectivity before skipping hand-mining, adding a 3-second no-ore smelting watchdog, and adding a Copper-to-Electric-Foundry smelting fallback.
- Fixed Transport Belt Assembler Iron Plate starvation by repositioning Iron Foundry #2 from `hx+5` to `hx+4` so Iron Plates land directly on the Belt Assembler feed tile and overflow to Inserter and Electronic Circuit production, ensuring all four starter outputs (Iron Gears, Transport Belts, Smart Inserters, and Stone Bricks) produce reliably across seeds.
- Added obstacle-avoiding A* hero waypoint pathfinding (`routeWalkableHeroPath`) with stuck-recovery sidestepping, craft-cancellation starter-stock protection in `wait_craft`, paused-with-explanation handling on blocked build tiles, and automatic autopilot pause on manual build, mine, demolish, belt-drag, or drawer/modal interactions (`PlayStyleManager.ts`, `CapyGameView.tsx`).
- Improved mobile readability and recovery in `CapytorioTutorialDirectorBar.tsx` with wrapped error/paused captions, `Retry` and `World Gen` recovery controls when blocked, live readiness counts for all four starter outputs, and a collapsible 9-step phase checklist.
- Fixed real-seed map generation setup in `CapytorioStarterTutorial.test.ts` and expanded unit coverage across 25+ real Nauvis seeds, all 5 World Gen presets, multi-seed end-to-end 4-output factory runs, obstacle-avoiding hero pathfinding, and craft-cancellation protection.

## [1.25.1] - 2026-11-29

- Fixed an uncaught `TypeError: Cannot read properties of undefined (reading 'isReady')` inside Three.js r182's `WebGLRenderer.compileAsync` (`checkMaterialsReady`) when a material or renderer is disposed or loses WebGL context while background shader prewarming timers are in flight.
- Added a cancellable, disposal- and context-loss-safe incremental shader compiler (`src/capygame/engine/gpu/SafeShaderCompile.ts`) wired into `PlayStyleManager.ts` (post-paint prewarm, idle pipeline warmup, and occluder shader prewarm) that compiles at most one unique material per frame/slice and cancels all pending handles on `dispose()`, backed by unit tests in `UniverseAndGpuMath.test.ts`.
- Renamed user-facing `Capytoriopedia` labels and help copy to `Capypedia` and removed the `Factorio Tribute` footer from the bottom of the Capypedia window (`CapytorioPediaView.tsx`, `CapytorioEntityInfoPanel.tsx`, `CapyGameView.tsx`, `CapytorioPedia.ts`, `TutorialCatalog.ts`, and `TutorialCatalog.test.ts`).

## [1.25.0] - 2026-11-29

- Added an interactive Smart Starter-Factory Autopilot Tutorial for Capytorio (`CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`, `CapytorioTutorialDirectorBar.tsx`, `PlayStyleManager.ts`, `CapytorioMeshBuilder.ts`, `TutorialCatalog.ts`, `CapyAboutModal.tsx`, `CapyGameView.tsx`) launchable from the Help / Tutorials menu and the Capytorio tutorial banner (`Run Autopilot`).
- Dynamically scans any Nauvis seed around the Landing Pad to discover starter Iron Ore, Copper Ore, Coal, and Stone patches, plans water-free collision-free drills, outposts, a 50/50 Iron Ore Belt Splitter smelting line, and a compact Starter Production Hub, and routes orthogonal belts via A* around terrain obstacles.
- Physically walks the Capybara through strictly hand-mining ore, smelting plates, pocket-crafting every placed machine via the live crafting queue without consuming pre-existing starter stock, dragging smart belts, igniting Coal Steam Power, smelting Stone Bricks, and automating Supply Chests for Iron Gears, Transport Belts, and Smart Inserters, complete with step captions, Pause/Resume, manual-input auto-pause, 1x/2x/4x speed controls, a 3D ground target beacon, and seamless Take Over that keeps the live factory running.
- Isolated the tutorial planner and runner into a lazily loaded `feature-capytorio-tutorial` Vite chunk to preserve cold-boot bundle budgets, and added deterministic multi-seed planner and end-to-end autopilot unit tests in `CapytorioStarterTutorial.test.ts`.

## [1.24.1] - 2026-11-29

- Updated Capytorio building collision geometry (`SurfaceCollisionMath.ts`, `PlayStyleManager.ts`) with rounded AABB building corners (`resolveCircleRoundedAabbPush`), a slimmer capybara building-squeeze radius (`HERO_BUILDING_SQUEEZE_RADIUS`), and sub-stepped multi-pass collision resolution so the capybara can squeeze smoothly between directly adjacent buildings both sideways and diagonally (including 4-way corner junctions) while remaining firmly blocked by solid building interiors and preserving parked UFO hull collision.
- Added unit tests in `UfoFlightSequence.test.ts` verifying sideways seam squeezing, diagonal corner squeezing, and solid building center blocking.

## [1.24.0] - 2026-11-29

- Upgraded Capytorio smart belt placement (`CapytorioLogisticsMath.ts`, `CapytorioFactoryEngine.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`) so dragging across tiles with any Transport Belt tool on both desktop mouse and mobile touch smoothly interpolates gap-free orthogonal lines and auto-orients straight runs and 90-degree corners in a single undoable stroke.
- Added bidirectional belt-line reversal: rotating either end belt of an existing line and dragging along the line (with a Belt tool or directly from the rotated/inspected belt in Inspect mode) reorients the entire straight or curved line in place with zero extra belt cost while preserving carried belt items cleanly across 180-degree flips.
- Hid the Capytorio Redo button (`CapytorioHud.tsx`) until Undo has been pressed and an action is available to redo (`snap.history.canRedo`), and synchronized `package-lock.json` version and `AGPL-3.0-or-later` license metadata with expanded unit test coverage in `CapytorioLogisticsMath.test.ts` and `CapytorioFactoryEngine.test.ts`.

## [1.23.4] - 2026-11-29

- Enabled dedicated `/beta/` and per-PR `/pull/<number>/` GitHub Pages preview deployments in `.github/workflows/deploy-branch.yml` for `push` and `pull_request` events targeting both `main` and `beta`, preserving `/beta/` and `/pull/` during root `main` `rsync` deploys, isolating `beta -> main` and `main -> beta` pull requests to `/pull/<number>/`, gating `pull_request` deployments strictly to same-repo PRs (`head.repo.full_name == github.repository`), and posting clickable `[Open Preview]` and workflow-run comments (`<!-- capy-pages-preview -->`) on open pull requests.
<!-- capy-dev-only:start -->
- Re-enabled closed-PR GitHub Pages preview cleanup for same-repo pull requests in `.github/workflows/cleanup-closed-pr.yml` (keeping `beta` protected from branch deletion) and added `'beta'` to `PROTECTED_ROOT_DIRS` in `.github/scripts/cleanup-gh-pages-previews.mjs` so automated preview cleanup never removes `gh-pages/beta/`.
<!-- capy-dev-only:end -->
- Added static and behavioral unit tests in `src/capygame/services/ProgressionAndPhysics.test.ts` verifying `deploy-branch.yml` target mapping, `/beta/` and `/pull/` exclusions, fork-PR deploy gating, and PR preview comment rendering, and updated `TESTING.md` with the beta and PR preview pipeline documentation.

## [1.23.3] - 2026-11-29

- Fixed the Capytorio World Generator drawer (`CapytorioWorldGenDrawer.tsx`) resetting unsaved edits and closing its confirmation dialog on telemetry ticks by comparing `activeConfig` by value (`areCapytorioMapGenConfigsEqual` / `configsEqual`) rather than object reference, with self-echo tracking (`CapytorioWorldGenSync.ts`) so mid-drag previews never snap sliders backward.
- Added immediate slider draft updates with a 200 ms live-preview debounce and pointer/touch/keyboard release flush on fresh Capytorio worlds (`machineCount === 0`), suppressing per-tick click sound, toast spam, and mid-drag autosave thrashing while preserving immediate discrete actions.
- Added a same-config no-op fast path and a 3-entry LRU compiled-kernel cache in `CapytorioTerrainGen.ts` so `FactorioNoise.resetHeap()` only runs on cache misses while `mapGenRevision` still increments on every config switch for 3D ground deck and planetary clipmap repainting.
- Sped up GitHub Actions CI (`.github/workflows/deploy-branch.yml`, `.github/workflows/deploy-cloudflare.yml`) by adding a `build:vite` script (`vite build`) in `package.json` and running `npm run lint` and `npm run test:unit` concurrently with explicit PID exit-code verification before `npm run build:vite` and `npm run verify:playstore`, keeping local `npm run build` unchanged.

## [1.23.2] - 2026-11-29

- Switched CapyGame to a standard dual FOSS license: canonical FSF **GNU AGPL-3.0-or-later** (`LICENSE`, `"license": "AGPL-3.0-or-later"` in `package.json` and `package-lock.json`) for all source code, **CC BY-SA 4.0** (`ASSETS_LICENSE.md`) for original art, audio, and creative assets, and a dedicated `THIRD_PARTY_LICENSES.md` linking Frank Hamand's [`frankh/factorio-mapgen`](https://github.com/frankh/factorio-mapgen) (`MIT License`, `Copyright (c) 2026 Frank Hamand`), Wube Software game-data notices, and dependency licenses.
- Added warm MIT attribution and upstream links to **Frank Hamand**'s [`frankh/factorio-mapgen`](https://github.com/frankh/factorio-mapgen) WASM Nauvis terrain generator alongside Wube Software / Factorio in the About CapyGame modal (`CapyAboutModal.tsx`, `TutorialCatalog.ts`), `README.md`, and `THIRD_PARTY_LICENSES.md`, and corrected vendored header and documentation URLs across `src/capygame/engine/capytorio/factorioMapgen/` and `CapytorioTerrainGen.ts` to point to `https://github.com/frankh/factorio-mapgen`.
- Removed the legacy `CC BY-NC-SA 4.0` `LICENSE.md` file and updated license notices and contributor agreements across `CONTRIBUTING.md`, `SUPPORT.md`, `.github/PULL_REQUEST_TEMPLATE.md`, and `public/terms.html`.
- Rewrote `README.md` into a concise, authentic indie-game overview covering Infinite Zoom, Forest Games, and Capytorio, removed unused debug/audit gallery PNGs (`audit_*.png`, `optics_*.png`) and unreferenced duplicate cosmic PNGs from `docs/gallery/`, excluded internal Android Play Store and roadmap checklists from public exports, and expanded unit test coverage in `TutorialCatalog.test.ts` (including a public-repo `AGENTS.md` existence guard and Frank Hamand attribution checks).

## [1.23.1] - 2026-11-29

- Updated repository CI maintenance tooling and contributor pull request workflow guidelines.
<!-- capy-dev-only:start -->
- Added a manual `Open Bot PR` GitHub Actions workflow (`.github/workflows/open-pr.yml`) using `actions/github-script@v9` with strict branch and title validation, `env:`-only input passing, least-privilege permissions (`contents: read`, `pull-requests: write`, `issues: write`), and idempotent create-or-update support for both `main` and stacked feature bases so AI-opened pull requests are authored by `github-actions[bot]`.
- Documented bot-authored pull request creation and version-free pull request title guidelines in contributor documentation, excluded `.github/workflows/open-pr.yml` from public mirror exports, and added `open-pr.yml` leak protection to `FORBIDDEN_PERSONA_REGEX`.
- Added unit tests in `src/capygame/services/ProgressionAndPhysics.test.ts` verifying `.github/workflows/open-pr.yml` static security invariants, `FORBIDDEN_PERSONA_REGEX` enforcement, and workflow script execution against mocked GitHub REST API calls for create, stacked-base, update, and invalid-input rejection paths.
<!-- capy-dev-only:end -->

## [1.23.0] - 2026-11-29

- Added an anonymous in-game **Send Feedback** modal (`CapyFeedbackModal.tsx`, lazily loaded from `CapyGameView.tsx` and accessible from both **About** and **Settings -> Saves & App** alongside the direct **Report a Bug** link) so players can submit bug reports, feature requests, or general feedback to `capyboop/capygame` Issues without needing a GitHub account.
- Added the Cloudflare Worker feedback relay (`worker/index.ts`, `worker/feedbackProtocol.ts`, `wrangler.jsonc`) serving `POST /api/feedback` with strict origin allowlisting, isolated per-IP rate limiting (`FEEDBACK_RATE_LIMITER`, `namespace_id: "2001"`, 5 requests per 60 seconds), bounded 8 KiB streaming body enforcement, honeypot filtering, markdown/HTML/bidi/`@mention` sanitization, upstream timeout and URL validation, and graceful `503`/`502`/offline fallback links prefilled for GitHub YAML Issue Forms (`summary` for bugs, `proposal` for features, `body` for general feedback).
- Added `/api/` bypass protection in `public/sw.js` and updated `public/privacy.html`, `public/terms.html`, `docs/ANDROID_PLAY_STORE.md`, `AGENTS.md`, `README.md`, and `TESTING.md` to disclose the optional anonymous feedback relay and cover all 14 unit test suites (including `src/capygame/services/FeedbackAndWorker.test.ts`).

## [1.22.0] - 2026-11-29

- Added a warm **Capytorio Inspiration & Attribution** tribute card in the About CapyGame modal (`CapyAboutModal.tsx`) and a compact attribution footer in Capytoriopedia (`CapytorioPediaView.tsx`), backed by `CAPYTORIO_ATTRIBUTION_COPY` in `TutorialCatalog.ts`, thanking Wube Software for developing Factorio, linking directly to `https://github.com/wube/factorio-data`, and clarifying that Capytorio is an unofficial fan tribute not affiliated with Wube Software.
- Added a dedicated **Credits & Attribution** section and inline Capytorio overview attribution linking `wube/factorio-data` in `README.md`.
- Added **Report a Bug** buttons in both the About CapyGame modal footer (`about-report-bug-btn`) and the Settings Saves & App panel (`settings-report-bug-btn`), and updated the Privacy Policy (`public/privacy.html`) and Terms of Service (`public/terms.html`) support links to open `https://github.com/capyboop/capygame/issues/new/choose`.
- Added unit tests in `TutorialCatalog.test.ts` and `ProgressionAndPhysics.test.ts` verifying Wube Software attribution copy, external link security attributes (`rel="noopener noreferrer"`), and `/issues/new/choose` bug-report link parity.

## [1.21.0] - 2026-11-28

- Completely separated Forest World from Capytorio's surface map and physics (`PlayStyleManager.ts`, `PhysicsWorldBridge.ts`, `ContiguousWorldTopology.ts`): removed the legacy coordinate-threshold visibility leak (`camera.position.x >= 680` / `< 450`) and isolated Capytorio continental ground physics so Forest islands, ocean, mountains, fluids, trees, and obstacle colliders never appear or interfere anywhere on Capytorio's map.
- Placed Forest World on the opposite hemisphere of Capy-Earth (`FOREST_FAR_HEMISPHERE_LON_DEG` at `22.5°N 138.0°W`, 180 degrees opposite Capytorio at `22.5°N 42.0°E`) with dual glowing orbital beacons (`SeamlessUniverseSimulator.ts`, `FramePerformanceGovernor.ts`) and hemisphere-aware atmospheric descent alignment.
- Enabled full bidirectional planetary orbital transit between hemispheres (`UfoFlightSequence.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`): players can orbit 360 degrees around the planet manually or use the new orbital `Other Side` maneuver button to swing between Capytorio and Forest World, launch into orbit from Forest World's UFO, and land smoothly on whichever hemisphere their UFO is orbiting over.

## [1.20.0] - 2026-11-28

- Fixed UFO forward orientation in `UfoFlightSequence.ts` so the craft's `-Z` nose, windscreen, and pilot face strictly in the direction of flight with forward nose-down pitch and properly banked turns rather than flying backwards.
- Updated `computeCameraPoseForUfoAltitude` and `PlayStyleManager.ts` so rising into high altitudes smoothly lowers the UFO toward the bottom-center of the screen (`hudDist = 22.0`, `hudDrop = -7.2`) to match its exact space framing and scale.
- Raised Capytorio cloud deck altitudes (`CAPYTORIO_CLOUD_LOWER_Y = 3200`, `CAPYTORIO_CLOUD_UPPER_Y = 9500` in `CapytorioOrbitalLodMath.ts`) so regional factory views stay completely clear of clouds.
- Expanded directional sun and moon shadow draw distance (`HardwareGpuEngine.ts`, `RealisticWorldEnvironment.ts`, `PlayStyleManager.ts`) from a fixed 32 m frustum to a dynamic 88 m..220 m frustum scaling with camera height.
- Added automatic Landing Pad touchdown (`shouldAutoLandOverCapytorioPad`) when zooming in to ground level while hovering over the Capytorio Landing Pad, and activated the Inspect tool (`mine`) by default in `CapytorioFactoryEngine.ts`.
- Scaled Capytorio on-foot walking speed upward with camera zoom height (`computeCapytorioWalkSpeedForAltitude`), capped walking zoom-out at `CAPYTORIO_WALK_MAX_ZOOM_DIST` (~1.35 km) so walking stays over visible terrain and requires boarding the UFO to reach orbit, and enabled the right-rail Home button while walking to sprint back to the Landing Pad.

## [1.19.1] - 2026-11-28

- Fixed the Capytorio flying UFO turning transparent or disappearing between roughly 6.5 km and 240 km altitude by keeping `depthTest` enabled on all five planetary clipmap rings in `CapytorioPlanetarySurfaceLayer.ts`, compositing `SeamlessUniverseSimulator.ts` orbital planet globe and surface LOD meshes behind the clipmap (`renderOrder` -25..-18 with `depthWrite` disabled during high-altitude surface blend), and raising translucent `ChronoVesselRig.ts` canopy, visor, porthole, and thruster accents above planetary cloud strata (`renderOrder` 21..22).
- Replaced the abrupt ground-teleport handoff when flying inward from Capytorio orbit with a symmetric `enterAirFlightFromOrbit` transition (`PlayStyleManager.ts`, `UfoFlightSequence.ts`) using exact inverse altitude math (`computeCapytorioAirFlightDistForOrbitLog`, `beginAirFlightFromOrbit`), smooth overhead camera alignment, and gently damped atmospheric entry momentum so flying into and out of orbit is one continuous, reversible experience.
- Added unit tests in `UfoFlightSequence.test.ts` verifying high-altitude clipmap depth-sorting invariants and round-trip orbit-to-air-flight altitude continuity.

## [1.19.0] - 2026-11-28

- Added hybrid browser-storage location persistence (`persistLocationRoute`, `readPersistedLocationRoute`, `resolveInitialLocationRoute`, `readInitialLocationRoute`, `clearPersistedLocationRoute` in `UrlHashRoute.ts`) using `localStorage` (`capy_game_last_route_v1`) with automatic fallback to `sessionStorage` and a scoped cookie (`capy_last_route`) so reloads inside cross-origin preview iframes (such as AI Studio) restore the exact last mode and coordinates even when the host resets the iframe URL.
- Enforced hash-over-storage precedence in `PlayStyleManager.ts` and `CapyGameView.tsx`: explicit URL fragments (`#factory,x,z`, `#zoom,level`, `#forest`) always override saved storage, while bare reloads without a fragment automatically restore the last Factory tile, Forest district/position, or Infinite Zoom scale level with zero extra UI chrome.
- Flushed persisted location on `visibilitychange` (hidden) alongside mode switches, `pagehide`, and `beforeunload`, cleared saved location inside `ProgressionService.resetStats()`, and added unit test coverage for hybrid precedence and storage fallback cascades in `UrlHashRoute.test.ts`.

## [1.18.0] - 2026-11-28

- Added deep-link URL fragment routing (`UrlHashRoute.ts`, `PlayStyleManager.ts`, `CapyGameView.tsx`) supporting `#factory,gx,gz` (e.g. `/#factory,0,0`), `#zoom,level` (named universe scale bands like `#zoom,planet` and `#zoom,galaxy`, aliases, or exact numeric log10 meters), and `#forest` (plus `#forest,x,z` and district routes like `#forest,spore`).
- Enabled immediate direct booting from URL fragments so reloading the page or opening a `#factory,gx,gz`, `#zoom,level`, or `#forest` link skips the default cosmic intro and returns directly to the requested mode and coordinates.
- Kept the browser URL fragment continuously synchronized with the player's current location via throttled `window.history.replaceState` (preserving Android Back Sentinel history state, flushing on mode switch and `pagehide` / `beforeunload`, and handling live address-bar `hashchange` edits), with unit test coverage in `UrlHashRoute.test.ts`.

## [1.17.0] - 2026-11-28

- Consolidated the surface and Infinite Zoom / space bottom-right zoom buttons into one unified, pixel-locked vertical rail (`CapyGameView.tsx`) anchored at `bottom-[calc(86px+var(--sab))] right-[calc(0.5rem+var(--sar))]` with identical `w-8 h-8` `+` and `-` buttons across surface and space so players can keep pressing or holding `-` from the surface all the way to the multiverse without the button moving or unmounting.
- Moved the Straight / Spiral flight path toggle above the `+` / `-` zoom buttons as a compact icon-only button matching `Home` and `Orbit`, placed the Play / Pause button directly between `+` and `-` while in space, and removed the duplicate Fast Forward and Rewind speed buttons.
- Updated Infinite Zoom tutorial copy (`TutorialCatalog.ts`), E2E assertions (`scripts/test-capygame.mjs`), and unit tests (`ProgressionAndPhysics.test.ts`) to cover the unified surface-to-space zoom rail.

## [1.16.0] - 2026-11-28

- Moved the live UFO flying altitude readout (`ufo-altitude-readout`) directly onto the coordinates line inside the top-right Capytorio info window (`CapytorioEntityInfoPanel.tsx`, `CapytorioHud.tsx`, `CapyGameView.tsx`) so coordinates and altitude appear cleanly together without a floating center banner.
- Renamed the UFO return button to `Home` (removing `(0,0)`), moved both `Home` and `Enter Orbit` into the bottom-right control rail as compact icon-only buttons matching the `+`/`-` zoom controls (`TelemetryReadout.tsx`, `CapyGameView.tsx`), and removed the `"Tap Map to Fast-Travel · Pinch / +/- Zoom"` hint line.
- Compacted the bottom Capytorio quickbar (`CapytorioQuickbar.tsx`) into a single horizontal line across all screen sizes with icon-only action buttons (no text labels) on the right side of the hotbar, combined the separate Inventory and Craft buttons into a single Character button opening the tabbed Inventory/Crafting drawer, and tightened bottom offsets for the zoom rail, crafting queue, clipboard bar, and `Land UFO` prompt.

## [1.15.0] - 2026-11-28

- Added a live flying altitude HUD readout (`ufo-altitude-readout`, `formatUfoAltitudeMeters` in `UfoFlightSequence.ts`, `LiveModeTelemetry.ufoAltitudeMeters` in `types.ts`, `TelemetryReadout.tsx`) above the in-flight UFO action buttons so players can see their exact current height above ground in meters or kilometers while flying.
- Locked the flying UFO camera directly to the UFO's live smoothed position and altitude (`computeCameraPoseForUfoAltitude` and logarithmic climb smoothing in `UfoFlightSequence.ts`, `tickUfoAirFlight` in `PlayStyleManager.ts`) so the camera always follows the UFO cleanly without jumping ahead while the UFO catches up, and framed the UFO centrally across all altitudes (`6 m` to `234 km`) so it never disappears off the top of portrait or landscape screens.
- Fixed missing `applySurfaceDrawDistanceAndCulling(true)` updates during active `air_flight` (`PlayStyleManager.ts`), keeping `camera.near` (`<= 4 m`), `camera.far`, and sky-dome scale synchronized at high altitudes so the sky dome never clips across the viewport and the UFO never near-clips.
- Made entering orbit from air flight (`enterOrbitFromAirFlight`, `launchIntoCosmos`, `adjustZoom`, and `computeCapytorioOrbitHandoffLogForRadius`) hand off seamlessly from the UFO's exact live height and world coordinates all the way to planetary orbit with zero vertical or horizontal jump, and added unit test coverage in `UfoFlightSequence.test.ts`.

## [1.14.0] - 2026-11-28

- Centered the Capytorio UFO landing site directly on top of the Home Landing Pad at `(0, 0)` (`UFO_CAPYTORIO_PAD_SURFACE_Y = 0.22` in `UfoFlightSequence.ts`, `evaluateUfoLandingAt` and `landAirFlightUfo` in `PlayStyleManager.ts`) with automatic centering when landing near `(0, 0)` and clean ground spawn/disembark clearance at `(0, 4.35)`.
- Updated pressing the `Capytorio` button from the initial cosmic loading scene (`CapyGameView.tsx`, `PlayStyleManager.ts`, `UfoFlightSequence.ts`) to rapid-zoom continuously all the way through the universe (Multiverse, Galaxies, Solar System, Planet, and Clouds) down to the Capytorio surface without snapping past space scales.
- Added an elastic Landing Pad placement animation (`setLandingPadDeployProgress` in `CapytorioMeshBuilder.ts`, `computeLandingPadDeployProgress01` in `UfoFlightSequence.ts`) that deploys and locks the Home Landing Pad directly underneath the UFO during touchdown with a cyan power-core flare and particle burst, followed by the full Capybara disembark hop animation onto the grass in front of the pad.
- Updated and expanded `UfoFlightSequence.test.ts` to cover centered Landing Pad touchdown, rapid universe-to-surface zoom timing, Landing Pad deployment progression, and Capybara disembark continuity.

## [1.13.0] - 2026-11-28

- Updated Capytorio high-altitude UFO flight (`computeAirFlightCameraPose` and `computeAirFlightAltitudeForCamera` in `UfoFlightSequence.ts`, `tickUfoAirFlight` in `PlayStyleManager.ts`) so the UFO stays close to the camera while the view transitions smoothly from oblique near ground toward top-down, keeping the UFO neatly framed on screen while showing the exact ground location directly underneath it, with `camera.near` clamped during air flight to prevent near-plane clipping.
- Scaled UFO flight speed much higher at upper altitudes (`computeAirFlightSpeedForAltitude` in `UfoFlightSequence.ts`, up to `18,000 m/s` base speed) with speed-scaled autopilot deceleration so players can traverse distant continents rapidly and arrive cleanly at waypoints or `Home (0,0)`.
- Replaced the Surveyor Beacon at `(0, -3)` with a sculpted **Landing Pad** at `(0, 0)` (`CapytorioData.ts`, `CapytorioFactoryEngine.ts`, `CapytorioSerializer.ts`, `CapytorioMeshBuilder.ts`, `CapytorioEntityInfoPanel.tsx`, `CapytorioHud.tsx`, `CapytorioPedia.ts`, `CapySettingsModal.tsx`) that stores starter supplies (`iron_plate`, `copper_plate`, `iron_gear`, `electronic_circuit`, `stone`, `coal`) inside an interactive 2,400-item chest compatible with `[E]`, UI transfer buttons, and Smart Inserters, while supplying `12.0 MW` of continuous fuel-free base power so electric starter machines run immediately without coal bootstrapping.
- Added unit tests in `UfoFlightSequence.test.ts` and `CapytorioFactoryEngine.test.ts` covering high-altitude top-down framing, rapid altitude speed scaling, Landing Pad power/chest/inserter logistics, and save serialization round-trips.

## [1.12.0] - 2026-11-28

- Gated the Capytorio `Land UFO` button and ground landing reticle (`UfoFlightSequence.ts`, `PlayStyleManager.ts`, `TelemetryReadout.tsx`) so `Land UFO` only appears when flying close to the ground (`<= 140 m` camera altitude) over clear dry land, hiding when over water, buildings, or at higher altitudes.
- Added a high-altitude `Enter Orbit` button (`enterOrbitFromAirFlight` in `PlayStyleManager.ts`, `isUfoHighEnoughForOrbit` in `UfoFlightSequence.ts`) that appears when soaring high in the sky (`>= 1,800 m` camera altitude) in Capytorio to launch cleanly into planetary orbit.
- Synced the top-right Capytorio entity info window (`PlayStyleManager.ts`, `CapytorioEntityInfoPanel.tsx`) during UFO flight so it continuously tracks and displays the exact `(gx, gz)` coordinates and tile details directly underneath the UFO across terrain, water, ores, trees, and machines.
- Added an in-flight `Home (0,0)` autopilot button (`flyAirFlightUfoHome` in `PlayStyleManager.ts`, `TelemetryReadout.tsx`, `CapyGameView.tsx`) that automatically flies the UFO back to Capytorio origin `(0, 0)` (or the Sanctuary home pad), cancelling cleanly on manual steering or tap-to-fly input, and added unit test coverage in `UfoFlightSequence.test.ts`.

## [1.11.0] - 2026-11-28

- Rationalised the Capytorio onscreen HUD into a single top line (`CapyGameView.tsx`, `CapytorioHud.tsx`) placing `Tech`, unified `Capytoriopedia/Help`, and `Menu` together on the top-right row and removing the overlapping second floating button row, while adding a direct `Tutorials` button inside the Capytoriopedia header (`CapytorioPediaView.tsx`).
- Moved `World` (World Generator) and `Alt` (Alt-Mode overlays) off the main screen and into the expanded Capytorio Menu strip (`capytorio-menu-strip`) alongside a `Factory Settings` shortcut, and aligned `CapytorioEntityInfoPanel.tsx` and `CapytorioWorldGenDrawer.tsx` cleanly beneath the single top line.
- Added a dedicated `Capytorio` tab (`settings-tab-capytorio`) to `CapySettingsModal.tsx` housing all Capytorio game settings (`Camera View`, `Alt-Mode Overlays`, `Belt End Item Spill`, `World Generator`, and `Survey Beacon Home`) and added unit and E2E test coverage.

## [1.10.0] - 2026-11-28

- Reorganized the settings menu (`CapySettingsModal.tsx`) into five accessible tabs (`Gameplay`, `Graphics`, `World`, `Audio`, and `Saves & App`) with keyboard navigation (`ArrowLeft`, `ArrowRight`, `Home`, `End`), ARIA `tablist`/`tab`/`tabpanel` semantics, and a pinned header housing the `Basic` / `Advanced` mode switch.
- Updated `scripts/test-capygame.mjs` and added a unit test in `ProgressionAndPhysics.test.ts` verifying all five settings tabs, ARIA attributes, keyboard navigation, and mode switching.

## [1.9.1] - 2026-11-28

- Fixed the mid-altitude Capytorio zoom band (`185 m` to `340 m`) turning dry land solid light blue by adding `waterDeckAlpha` to `CapytorioOrbitalLodMath.ts` so `waterDeck` fades out cleanly across `130 m` to `180 m` and hides completely before `groundDeck` disables `depthWrite` in `CapytorioMeshBuilder.ts`.
- Updated local-air UFO fast-travel flight (`computeAirFlightAltitudeForCamera` in `UfoFlightSequence.ts` and `tickUfoAirFlight` in `PlayStyleManager.ts`) so the flying UFO smoothly climbs higher into the sky relative to the camera when zooming out, scales the ground landing reticle for readability at altitude, and settles cleanly back to ground zoom upon landing.
- Reset Capytorio's oblique zoom distance back to ground level (`resetCapytorioZoomToGroundLevel` in `PlayStyleManager.ts`) across all orbit-to-Capytorio re-entry paths so returning from orbit never jumps back up into the sky from the previous zoom level, and prevented mobile overflow on the air-flight control hint in `TelemetryReadout.tsx`.

## [1.9.0] - 2026-11-28

- Removed the static `#static-boot-shell` loading screen and its frozen progress bar from `index.html` and cleaned up its dismissal hooks in `CapyGameView.tsx` so the application loads straight into the live viewport without a stuck splash overlay.
- Added zero-allocation solid collision resolution (`SurfaceCollisionMath.ts`, wired into `PlayStyleManager.ts`) preventing the player capybara from clipping through the parked UFO hull and solid factory/sanctuary buildings while keeping flat Capytorio transport belts walkable.
- Tightened the parked UFO interaction prompt to trigger strictly when physically touching the saucer rim (`3.35 m` contact radius), replaced the orbital launch action with local-air fast-travel flight (`UfoFlightSequence.ts` `'air_flight'` phase, `TelemetryReadout.tsx` `Board UFO` / `Land UFO` controls), added altitude-scaled WASD, Shift boost, and tap-on-map flight with a live dry-land landing reticle, and allowed landing and reparking the UFO anywhere on clear dry land across the map.
- Extended `UfoFlightSequence.test.ts` and updated `ProgressionAndPhysics.test.ts` to cover solid UFO/building collisions, touching-only UFO boarding, local-air fast-travel flight, landing anywhere, and loading-screen removal.

## [1.8.0] - 2026-11-27

- Added a 5-ring nested GPU planetary surface clipmap (`CapytorioPlanetarySurfaceLayer.ts`, scales 1 through 256 covering 640 m up to 163.84 km) powered by `factorio-mapgen`'s extended multi-scale overview surface evaluator (`_sampleOverviewSurface`) so genuine Factorio Nauvis biomes, razor-sharp coastlines, lakes, forests, and ore fields remain continuously visible edge-to-edge all the way from ground level into high orbit with zero mid-screen cutoff or blocky shorelines.
- Added live factory footprint rasterization into every active clipmap ring plus single-draw-call simplified 3D instanced machine and belt proxies (`CapytorioMeshBuilder.ts`, `CapytorioOrbitalLodMath.ts`) matched 1:1 to Capytorio's daylight 3D palette so factories keep their exact look while shrinking smoothly down to a single pixel at extreme altitude.
- Added two counter-drifting procedural GLSL patchy cloud strata with open sky breaks and smooth camera-proximity lens fade alongside soft Rayleigh daylight atmospheric haze, and aligned `PlayStyleManager.ts`'s orbital globe handoff (`16 km`) and sky-to-space transition (`7 km` to `90 km`) for unbroken continuous zoom from the factory floor through orbit into space.
- Added unit tests in `FactorioMapGen.test.ts` covering continuous 10 m to 234 km LOD coverage, cloud lens fade, multi-scale chunk baking (scales 1..256), and live factory pixel stamping.

## [1.7.0] - 2026-11-27

- Replaced Capytorio's clean-room procedural terrain and resource approximation with the genuine `frankh/factorio-mapgen` Factorio 2.0 Nauvis generator (`src/capygame/engine/capytorio/factorioMapgen/`, bundled in its own lazy-loaded chunk `feature-capytorio-mapgen`), running its built-in WebAssembly SIMD noise engine and 32x32 chunk cache to generate authentic Nauvis terrain tiles, all 6 resources with exact Factorio richness, and all 18 Nauvis tree species with exact 1/16-tile placement and biome-matched canopy palettes.
- Massively expanded Capytorio's 3D visible render distance (up to a 112-tile radius / 225x225 tile view, 8,192 instanced trees, and 8,192 instanced ore deposits) and replaced row-by-row terrain scanning with concentric outward square-ring scanning so forests and ore fields extend symmetrically edge-to-edge without mid-screen clipping.
- Added a zero-allocation FPS-driven adaptive LOD governor (`CapytorioAdaptiveLod.ts`) that renders full unrestricted view distance, fruit accents, and foliage shadows whenever frame rate is healthy and only steps down foliage quality or view distance during sustained low-FPS dips before recovering automatically.
- Updated `FactorioMapGen.test.ts` and `CapytorioFactoryEngine.test.ts` to verify genuine `factorio-mapgen` WASM Nauvis generation, all 6 resources, tree species detail, and adaptive FPS throttling/recovery.

## [1.6.1] - 2026-11-27

- Fixed Capytorio ore patches overlapping into mixed-resource blobs by replacing the 6 independent colliding resource grids in `CapytorioTerrainGen.ts` with a unified non-overlapping macro-cell spot allocator that assigns at most one resource deposit per region, enforces a 2-tile neutral meadow moat between different resource types, shapes veins with organic 2-octave anisotropic distortion, spaces Crude Oil wells at least 3 tiles apart for 3x3 Pumpjacks, and pushes outer Crude Oil and Uranium Ore cleanly outside the starter clearing.
- Fixed ore patches visually bleeding onto coastal water by adding a 2-tile dry shoreline buffer to `sampleCapytorioBaseResource` and doubling `CapytorioMeshBuilder.ts` terrain deck vertex resolution (`TERRAIN_DECK_SEGS = 128`, 1 tile per segment) for crisp tile-aligned coastlines, while modulating 3D ore plate and crystal scale by tile richness with natural per-tile jitter.
- Added automated spatial purity, shoreline buffer, starter-clearance, and Pumpjack well-spacing regression tests to `FactorioMapGen.test.ts`.

## [1.6.0] - 2026-11-27

- Integrated a seeded Factorio-style procedural world generator directly into Capytorio's live 3D terrain (`CapytorioTerrainGen.ts` and `CapytorioMeshBuilder.ts`), featuring deterministic Taus88 PRNG noise, five land biomes (Lush Meadow, Meadow Grass, Arid Dirt, Golden Sand, and Red Desert), four water depth tiers, and five world presets (Default, Rich Resources, Rail World, Island, and Desert Frontier) that rebuild the 3D terrain immediately when changed.
- Added a clean MIT-licensed binary Factorio 1.1 / 2.0 / 2.1 map exchange string (`>>>...<<<`) and numeric seed codec (`FactorioMapExchangeCodec.ts`) plus a non-obstructive docked `World` generator drawer (`CapytorioWorldGenDrawer.tsx`) with live instant 3D terrain switching on fresh fields and a backup-first confirmation prompt before replacing an existing factory.
- Implemented the full 6-resource Factorio Nauvis resource suite (`Iron Ore`, `Copper Ore`, `Coal`, `Stone`, `Crude Oil`, and `Uranium Ore`) across terrain generation, 3D resource rendering, Lua recipes/technologies, `Capytoriopedia`, and factory simulation, including `Pumpjack` oil extraction, `Solid Fuel` refining, `Centrifuge` uranium enrichment, and `Uranium Fuel Cell` power generation.
- Upgraded Capytorio saves to schema `version: 2` with full `mapGen` persistence (`CapytorioStateGuard.ts`, `CapytorioSerializer.ts`), removed legacy v1 Capytorio save support, and added the `FactorioMapGen.test.ts` unit test suite.

## [1.5.2] - 2026-11-27

- Updated the browser window title, OpenGraph title, and Apple web app title in `index.html` to `CapyBoop Game`.
- Fixed the mobile Capytorio HUD button layout so bottom quickbar item slots and labeled command buttons (`Rotate`, `Inspect`, `Inv`, `Craft`, `Copy`) reflow cleanly into two unclipped rows on narrow screens, removed duplicate bottom safe-area padding on `.hud-safe-quickbar`, raised the `+` / `-` zoom controls, crafting queue, blueprint clipboard bar, and UFO prompt cleanly above the quickbar with safe-area insets across all modes, and moved the top-right entity info panel below the `Tech` and `Capytoriopedia` buttons so they never overlap.

## [1.5.1] - 2026-11-27

- Added a standalone Terms of Service page at `public/terms.html` (served at `https://capyboop.com/terms.html`) matching the dark styling and concise tone of `public/privacy.html`, covering free client-side zero-server operation, local saves and user-initiated Google Drive (`drive.file` / `CapyGame-Cloud-Save.json`) and Google Play Games backups, player ownership of saves and creations, acceptable use, and an "as-is" warranty disclaimer with links to `./`, `./privacy.html`, and `https://github.com/capyboop/capygame/issues`.
- Added cross-links to Terms of Service in `public/privacy.html`, added an embedded `CapyTermsModal` viewer alongside `CapyPrivacyModal` in the in-game About and Settings modals (both Basic and Advanced views), precached `./terms.html` in `public/sw.js`, added `/terms.html` cache headers in `public/_headers`, and validated `terms.html` in `scripts/verify-playstore-readiness.mjs` and unit tests.

## [1.5.0] - 2026-11-27

- Overhauled the procedural Web Audio engine in `AudioService.ts` and pure DSP module `AudioSynthesisMath.ts` with a 3-bus studio architecture (independent `musicBus`, `sfxBus`, and `uiBus` routed through a warm master low-pass polish filter, dynamics compressor, and damped stereo reverb), perceptual `x^1.75` volume curves, subtle pitch humanization, and per-voice anti-spam cooldowns.
- Replaced harsh unfiltered sine/triangle boop effects across all three modes: replaced the repetitive background marimba loop with mode-aware soundscapes (a scale-mapped celestial cosmic drone in Infinite Zoom, sparse warm Lydian fifth/octave Forest plucks, and industrial hum in Capytorio), replaced ~30 UI button `playCoin()` chimes and mode-switch `playJump()` boings with subtle wooden `playUiClick()` micro-taps, and resculpted jump, pickup, cosmic warp, brick, trampoline, and fanfare envelopes.
- Added persistent independent Audio Mixer controls (Master Volume, Sound Effects, Ambient Music sliders, Subtle UI Clicks toggle, and a Preview Test trigger) to both Basic and Advanced views in `CapySettingsModal.tsx`, synced automatically with `ProgressionService` save bundles (`capygame-save-bundle-v2`).
- Split the monolithic Capytorio Vite bundle into three on-demand chunks (`feature-capytorio-sim`, `feature-capytorio-3d`, and `feature-capytorio-hud`), enforced a strict `<= 500 KB` per-chunk budget guard in `scripts/verify-playstore-readiness.mjs`, and added `npm run verify:playstore` plus npm dependency caching to GitHub Actions CI workflows.
- Extracted pure, zero-Three.js domain modules (`AudioSynthesisMath.ts`, `ForestPlacementMath.ts`, `CapytorioLogisticsMath.ts`) with three new `node:test` unit suites, eliminated `THREE.Vector3` allocations inside `PlayStyleManager.switchMode()`, and added the `CapyWebGlContextBanner` recovery overlay for `webglcontextlost`/`webglcontextrestored` events.

## [1.4.2] - 2026-11-27

- Updated `public/_headers` to serve `Cross-Origin-Opener-Policy: same-origin-allow-popups` and removed `Cross-Origin-Embedder-Policy: require-corp` so Google Identity Services sign-in popups return tokens cleanly and Google profile avatars load without CORP blocking (Rapier3D physics falls back automatically to zero-copy transferable `Float32Array` buffers), and synchronized header assertions in `ProgressionAndPhysics.test.ts` plus `TODO.md` and `docs/ANDROID_PLAY_STORE.md`.
- Fixed embedded preview iframe focus handoff so players can click directly from CapyGame back into a host page text input without getting focus-trapped: removed `document.activeElement.blur()` from the `window` blur handler (preventing Chromium OOPIF focus bounce), disabled native pointer lock, mouse `setPointerCapture`, and top-level `history.pushState`/`history.back` sentinels inside embedded iframes, and added `lostpointercapture` plus `window` `pointerup`/`pointercancel` drag cleanup.
- Fixed the first-interaction freeze when clicking or scrolling inside an embedded preview iframe by separating lightweight soft focus-suspension (`resolveSuspensionMode` -> `'soft'`, keeping WebGL2 `EffectComposer` FBOs and the Rapier3D worker warm) from deep pause (`'deep'` on manual pause or hidden tab), waking the animation loop immediately on the first `pointerdown`, and rendering an immediate frame on wheel zoom while background-suspended.

## [1.4.1] - 2026-11-27

- Removed the Firebase SDK dependency and client config file, switching Google Drive cloud save sync in `CloudSyncService.ts` to direct, lazy-loaded Google Identity Services (GIS) OAuth configured via the public `VITE_GOOGLE_CLIENT_ID` environment variable (zero Firebase SDK, zero Google API keys, strict in-memory OAuth token caching with revoke on sign-out, and graceful offline fallback when unset).
- Removed the unused `vendor-firebase` Vite chunk and `optimizeDeps` entries, added a cold-boot guard in `scripts/verify-playstore-readiness.mjs` ensuring `dist/index.html` never eagerly loads `accounts.google.com/gsi/client`, and wired `VITE_GOOGLE_CLIENT_ID` from GitHub Actions repository variables into `deploy-branch.yml` and `deploy-cloudflare.yml`.
- Added `.gitignore` and release-export exclusion guards for local OAuth/config files, updated unit tests in `SaveAndCloudSync.test.ts` to verify configured vs. empty client ID handling, and updated `docs/ANDROID_PLAY_STORE.md`, `TODO.md`, `GAME.md`, `TESTING.md`, and `README.md`.

## [1.4.0] - 2026-11-26

- Restored lazy cold-boot loading of `vendor-three` and `feature-universe` by isolating pure shared non-Three modules (`types.ts`, `UniverseScaleMath.ts`, `GameplayFunMath.ts`, `forestMicroSpecimens.ts`, `ProceduralGameConfig.ts`, `appVersion.ts`, and `CapytorioStateGuard.ts`) into a lightweight `capy-shared-core` Vite chunk so `dist/index.html` never eagerly preloads 3D or factory chunks.
- Fixed Forest Micro-Glade opacity crossfade and specimen syncing after lazy loading by updating `layer.materials = this.collectLayerMaterials(group)` and calling `diorama.setActiveSpecimen(this.activeForestSpecimenId)` inside the async `ForestMicroDioramaBuilder` import callback in `SeamlessUniverseSimulator.ts`.
- Upgraded save portability to full-profile `capygame-save-bundle-v2` (progress, Capytorio factory, simulation settings, procedural world seeds/presets, Yuzu Mountain parkour personal-best ghost replay, and timestamps, with full backward compatibility for v1/raw JSON) and surfaced Save Backup & Cloud Sync in both Basic and Advanced Settings with drag-and-drop JSON import and side-by-side preview confirmation.
- Added live client-side Google Drive cloud save sync in `FirebaseDriveAuth.ts` and `CloudSyncService.ts` (lazy-loaded Firebase Auth popup + Google Drive v3 `drive.file` backup with strict in-memory token caching and explicit side-by-side overwrite/restore/delete confirmation) plus automatic detection of a native Android Google Play Games Services v2 bridge in `NativeBridge.ts`.
- Expanded Google Play Store release readiness with Play Store home-screen shortcuts and `related_applications` in `public/manifest.webmanifest` and `twa-manifest.json`, updated `public/privacy.html` and `docs/ANDROID_PLAY_STORE.md` (Play Games v2 bridge setup and Data Safety table), and added the automated `npm run verify:playstore` preflight check.

## [1.3.0] - 2026-11-26

- Split all 6 Forest Games 3D district builders (`buildSharedArchipelagoBase`, `buildSelectableCapyHeroCircle`, `buildSanctuary`, `buildSporeWorld`, `initRunnerPools`/`spawnRunnerTrackSegment`, and `initFallGuysArena`) out of `PlayStyleManager.ts` into an on-demand async `ForestDistrictBuilders.ts` chunk, lazy-loaded `ForestMicroDioramaBuilder.ts` only when zooming into micro scale, and isolated `SeamlessUniverseSimulator` + `UniverseShaders` into a dedicated `feature-universe` Vite chunk so `PlayStyleManager` stays well under Vite's 500 KB chunk budget.
- Added Android hardware Back button dismissal via a lightweight `history.pushState`/`popstate` modal sentinel and optional Capacitor `backButton` listener in `NativeBridge.ts` so pressing Back closes open modals and drawers cleanly before exiting.
- Applied display cutout and gesture-bar safe-area inset classes (`hud-safe-top`, `hud-safe-bottom`, `hud-safe-bottom-left`, `hud-safe-bottom-right`, `hud-safe-flight-panel`, `hud-safe-quickbar`) across `CapyGameView`, `TelemetryReadout`, and `CapytorioQuickbar`.
- Added Google Play TWA packaging scaffolding (`public/.well-known/assetlinks.json`, `twa-manifest.json`, and `docs/ANDROID_PLAY_STORE.md`), updated `public/manifest.webmanifest` screenshot labels, refreshed all 4 store screenshots from the live `v1.3.0` build, removed obsolete `docs/gallery/capygame_breakout.png`, aligned `scripts/test-capygame.mjs` with `v1.3.0` async chunks and 3-mode shortcuts, and synchronized `TODO.md`, `GAME.md`, `TESTING.md`, and `README.md`.

## [1.2.10] - 2026-11-26

- Trimmed 755 KB of 512px PWA install icons (`icon-512.png` and `icon-maskable-512.png`) from the Service Worker background precache list in `public/sw.js` while keeping `favicon.svg`, `icon-192.png`, and `apple-touch-icon.png` precached.
- Moved periodic Capytorio factory autosave serialization off the animation frame into `requestIdleCallback` (with a `setTimeout` fallback) to eliminate frame hitches on large factories, while keeping explicit flushes on mode switch, pause, UFO launch, and unload synchronous.
- Extracted the Settings Modal, Performance Diagnostics & Debug Report Modal, First-Run Chrono-Genesis Setup Modal, and secondary cold-boot-invisible panels out of `CapyGameView` into `React.lazy()` components so the initial `index.js` bundle drops cleanly below 250 KB raw.
- Dynamically imported and instantiated the legacy `CosmicUniverseBuilder` only when a legacy cosmic stage is activated, removing it from cold-boot loading and initialization.
- Replaced the stale `"Orbital Skydive"` bounty in Forest Games with `"Orchard Shake"` (wired to shaking ripe fruit from matching Sanctuary citrus trees, with safe migration for existing saved player bounties) and removed the unused `tickCapytorioEcosystemOnly` method from `PlayStyleManager`.

## [1.2.9] - 2026-11-26

- Replaced the monolithic synchronous surface world builder with mode-scoped lazy building and incremental background hydration so entering Forest Games builds only the active district immediately and entering Capytorio never builds Forest districts or downloads the 4.24 MB Rapier3D physics worker.
- Switched Forest Games NPC crowds (Sanctuary buddies, Spore critters, Runner mini-capybaras, Fall Guys rivals, and the hero selection circle) to lean NPC LOD tiers while keeping the player Hero Capybara at full LOD, and hid distant inactive district NPC herds while keeping unified island landmarks visible.
- Eliminated Infinite Zoom band-jump and mode-return click-handler freezes by avoiding synchronous double-rendering while the animation loop is active, warming one universe scale layer per idle slice, and replacing synchronous occluder `renderer.compile()` with async compilation.
- Guarded Capytorio's automatic live `.lua` HTTP fetches behind development mode and enforced `NODE_ENV=production` during `vite build` so production bundles always ship optimized production React and skip redundant `.lua` network requests.
- Code-split the About/Tutorials and Procedural JSON Config Editor modals out of `CapyGameView` using `React.lazy()` to reduce the initial boot bundle.

## [1.2.8] - 2026-11-26

- Restored lazy loading of the Three.js renderer and Capytorio chunks by isolating `FocusGuard.ts` into its own lightweight shared chunk so initial page load no longer eagerly preloads 1.37 MB of 3D and factory bundles.
- Removed the obsolete throwaway WebGL2 probe canvas at startup and switched to single-context software WebGL detection directly on `PlayStyleManager`'s `THREE.WebGLRenderer`.
- Replaced the 551 KB WebP favicon with a tiny SVG favicon (`assets/favicon.svg`), removed `capybara.webp` from Service Worker precaching, moved `#static-boot-shell` outside `#root` and tucked it behind the canvas on Frame 1 to lock LCP, and fixed Cloudflare Pages `_headers` immutable cache overrides with `! Cache-Control`.
- Fixed mobile top-bar overlap and crowding across Infinite Zoom, Forest Games, and Capytorio: removed the colliding secondary `"Stopped"`/scale pill and squished duplicate `Capy Island` button on phones, hid `Mute` and `Fullscreen` below `md` widths, and removed duplicate `Pause`, `Help`, `Settings`, and `Menu` buttons from Capytorio's secondary top-right bar.

## [1.2.7] - 2026-11-26

- Removed unrealistic bright glowing bloom halos caused by specular highlight reflections off shiny glass, metal, and water surfaces.
- Replaced the unclamped bloom high-pass filter with a specular-safe threshold and firefly clamp, attenuated extreme HDR studio lightboxes in the environment reflection map, and removed artificial mirror-clearcoat spikes from the UFO canopy, metallic trim, and water surfaces.

## [1.2.6] - 2026-11-26

- Updated the Infinite Zoom bottom status bar to display the active zoom level name and scale cleanly in both Basic and Advanced modes.
- Removed the unneeded Chase Pod 3P toggle row from the bottom status bar.
- Restored direct Forest and Capytorio quick-skip buttons in the bottom bar so players can jump straight into either game in one tap without overlapping the flight controls.

## [1.2.5] - 2026-11-26

- Fixed a crash when toggling the Spiral / Straight flight button or changing settings during Infinite Zoom startup before entering Forest Games (`updateBioluminescentNightGlow` now safely guards the lazily constructed Capybara mesh).
- Made all runtime, startup, and WebGL error recovery screens text-selectable and added one-tap Copy Error buttons with iframe-safe clipboard fallbacks.
- Prevented CapyGame from stealing input focus, intercepting keystrokes, or keeping heavy background 3D loops active when unfocused or running in an embedded preview pane alongside another window or chat input.
- Hardened keyboard, pointer capture, pointer lock, and Capytorio search-input focus handlers to strictly verify active window focus and visibility before running, and to release focus cleanly when blurred.

## [1.2.4] - 2026-11-26

- Renamed "CapyGame 3D" to "CapyGame" across the boot screen, browser title, web app manifest, About and Privacy Policy pages, error fallback, and performance reports.

## [1.2.3] - 2026-11-26

- Standardized CapyGame's 3D renderer cleanly on WebGL2 across desktop and mobile, removing the experimental WebGPU backend so Infinite Zoom's cosmic shaders, multiverse bubbles, nebulae, and lighting render identically everywhere with zero placeholder stripes or bloom streaks.
- Removed the unused WebGPU bundle chunks and backend switcher from Settings while keeping older saved settings compatible by normalizing any prior GPU backend choice to WebGL2 automatically.
- Fixed the bottom-right Infinite Zoom HUD overlap on medium desktop viewports so the flight info strip and speed controls always stay cleanly separated across phone, tablet, and desktop widths.

## [1.2.2] - 2026-11-26

- Toned down reflective metal glare across Capytorio machines, belts, brass gears, and copper coils with brushed satin finishes, riveted enamel casings, deeper ribbed rubber belt treads, richer organic meadow turf textures, and warmer, higher-contrast sunlight and sky reflections.
- Replaced text labels on top of Capytorio buildings in Alt-Mode with crisp item, machine, and alert icons so you can see what each building is crafting or filtering at a glance.
- Removed the text labels from Capytorio's top-left Undo and Redo buttons so they display compact arrow icons only, freeing horizontal space on mobile screens.

## [1.2.1] - 2026-11-26

- Polished Infinite Zoom transitions from Planet down to DNA by grounding the Forest Glade clearing and overlapping it smoothly into Leaf & Fur with zero empty gaps.
- Dissolved the cell nucleus sphere smoothly before the camera reaches its shell and added a luminous Chromatin Fiber and Nucleosome transition layer bridging Biological Cells into the DNA Helix.
- Tightened Planet, Atmosphere, Land Masses, and Ecosystems crossfades so at most two terrain or cloud layers overlap at once in Infinite Zoom while preserving Capytorio's full orbital planet descent.
- Lowered material depth-write fade cutoffs, harmonized sky transitions with smoothstep easing, replaced the sudden camera pitch floor snap with a continuous smoothstep ramp, and added adaptive auto-zoom pacing across wide inter-band spans.

## [1.2.0] - 2026-11-26

- Separated CapyGame into three standalone modes with a top-bar switcher (**Infinite Zoom**, **Forest Games**, and **Capytorio**) so only the active game's 3D world, sky, lighting, and HUD are shown at once.
- Made Infinite Zoom a pure, continuous zoom experience from Multiverse down to Planck scale with no playable Forest landing detour and no Forest islands, ocean, weather, or surface UI bleeding into the view.
- Unified the four Forest mini-games (Sanctuary, Spore Lagoon, Number Stampede, and Yuzu Mountain) onto one bridge-free island connected by meadow footpaths, with camera zoom clamped to comfortable playable distances so scrolling out never accidentally launches Infinite Zoom.
- Isolated Capytorio as a standalone factory mode while preserving its parked UFO, boarding, liftoff, and orbital landing sequence, pausing the factory simulation, flushing pending factory autosaves, and muting factory ambient audio whenever switching to Infinite Zoom or Forest Games.
- Updated interactive tutorials to launch cleanly into their matching standalone game and moved Capytorio clipboard move-mode side effects out of the React state updater.

## [1.1.2] - 2026-11-25

- Enabled moving freely across the Capytorio factory while Copy, Cut, or Paste blueprint mode is active via dragging anywhere outside the ghost footprint, right/middle-click dragging, holding Space while dragging, using WASD/Arrow keys, or toggling the new Move button in the clipboard bar.
- Updated Capytorio blueprint ghost tracking so the ready-to-paste ghost travels smoothly with your cursor or Capybara as you walk to a new location and automatically unlocks distant anchors when moving across the factory.

## [1.1.1] - 2026-11-25

- Added an instant inline-styled boot shell in `index.html` with a matching non-blocking overlay that clears on Frame 1, giving immediate Largest Contentful Paint without layout shift.
- Split `PlayStyleManager` and `three` out of the initial entry bundle by extracting `getPresetPatchForGpuQuality` into `GpuEngineTypes.ts` and dynamically loading the 3D engine after first paint.
- Eliminated synchronous cold-boot stalls by lazily building the Alpine mountain heightfield PBR mesh on demand or during idle time, disabling WebGL shader error checks outside development, and replacing constructor `compile()` calls with post-paint `compileAsync()`.
- Cached viewport dimensions inside `PlayStyleManager` to remove per-frame `clientWidth`/`clientHeight` layout reads, enabled Service Worker `navigationPreload` in `public/sw.js`, and moved tutorial completion toast dispatch out of the React state updater.

## [1.1.0] - 2026-11-25

- Renamed the overview modal to "About CapyGame" with the live application version (`v1.1.0`) shown in the header and removed "System Architecture" and "Surface Sectors" (`4536578`).
- Added interactive tutorial launchers from the Help / About modal for Cosmic Flight, Capy Island & Capy-Snake, Capytorio Factory, and Pilot & Spaceship Setup with a non-blocking step banner (`Prev`, `Next`, `All Tutorials`, and `Finish`) (`4536578`).
- Made the Help button easy to reach from Basic and Advanced top bars, the collapsed top-right corner, Settings, Adventure Guide, and the Capytorio toolbar (`4536578`).
- Added the SemVer + `CHANGELOG.md` workflow rule to `AGENTS.md` and synced `package.json`, `package-lock.json`, and `vite.config.ts` (`4536578`).

## [1.0.0] - 2026-11-25

Initial `1.0.0` development history spanning `2026-11-10` through `2026-11-25` prior to adopting incremental SemVer releases.

### 2026-11-25

- Restored clean `npm ci` lockfile sync, simplified unit test execution, fixed the Capytorio integrity percentage readout and repair tooltip, disposed `InstancedMesh` GPU buffers, and tightened Service Worker and error boundary origin isolation (`4fff42d`).
- Added deployment safeguards, security headers, and engine/physics/UI hardening across the codebase (`433059c`).
- Fixed 1-frame UFO touchdown camera/hero pops, aligned Capytorio orbital fade curves, optimized camera handling and audio state transitions, and removed oversized debug media (`122f2de`).
- Optimized scene rendering and culling specifically for Capytorio factory mode (`cac52dd`).

### 2026-11-24

- Added the UFO boarding and orbital flight launch/landing sequence between surface worlds and space (`624f890`).
- Implemented the crisp Alt-Mode overlay layer displaying recipes and machine icons in Capytorio (`f3f0a70`).
- Normalized triangle winding for curved transport belts so belt geometry renders right-side-out (`ac7514b`).
- Optimized development server configuration (`f587f0b`).
- Added the steam turbine machine and expanded entity icon variants (`7fa5e6c`).
- Optimized Service Worker caching and lazy-loaded heavy UI panels (`0b01a6f`).
- Optimized terrain rendering performance and HUD telemetry updates (`b26f3ad`).
- Ignored the `.aistudio` directory in git (`ea2ebff`).
- Cleaned up Capytorio engine internals and UI assets (`cb4fd7a`).
- Cleaned up shader warmup state and optimized dependencies (`32ed210`).
- Added Factorio blueprint string import and export support to Capytorio (`c69ef3f`).

### 2026-11-23

- Enabled GitHub Pages auto-deploy on `capyboop/capygame` and guarded build artifact propagation (#7) (`086df33`).
- Added offshore pump support for Capytorio and refined dev server config (`666d48b`).
- Updated 3rd-person sightline occlusion to smooth `4x4` screen-space Bayer dither transparency (`0f4a0d7`).
- Switched sightline occlusion to a focused play-area cutout corridor (`d07b164`).
- Added public community docs, issue/PR templates, and clean-room replay workflow for `capyboop/capygame` (#6) (`d9afb09`).
- Implemented custom Capytorio hover tooltips and optimized cosmic initialization (`69d5464`).

### 2026-11-22

- Implemented entity settings copy and paste across Capytorio factory machines (`4c9b7d6`).
- Added the built-in Capytoriopedia (`Pedia`) reference system (`e52b08e`).
- Added support for partial blueprint pasting when some tiles are obstructed (`e9e93e2`).
- Added clipboard copy and cut selection tools for factory layouts (`42eb77b`).
- Implemented interactive box and lasso clipboard selection controls (`72b4742`).
- Added tile hover previews and machine inspection state in Capytorio (`c990705`).

### 2026-11-21

- Extracted the Capytorio interface into a dedicated `CapytorioHud` component (`04bf89a`).
- Updated Cloudflare Worker routing to redirect `capyboop.com/paint` and `paint.capyboop.com` straight to `capypaint.com` (#5) (`27478a0`).

### 2026-11-19

- Added Cloudflare Worker redirect from `capyboop.com/paint` to `paint.capyboop.com` (#4) (`75c1a7d`).
- Implemented the dual-lane transport belt simulation and distinct 3D item shapes (`8185fc9`).
- Configured Cloudflare Worker deployment for `capyboop.com` (#3) (`5114f04`).

### 2026-11-18

- Implemented mobile zoom controls and smooth orbit-to-surface transitions (`fa2e6ca`).
- Refined the Capytorio UI, pocket crafting workflow, and HUD responsiveness (`68ebd75`).
- Updated cosmic Playwright tests to use reliable click interactions (`73f8318`).

### 2026-11-17

- Added the Capytorio Lua data integration layer for Factorio-compatible recipes and technologies (`41f78bb`).
- Added orbital/surface gameplay math helpers and updated store metadata (`1a9574c`).

### 2026-11-16

- Persisted the player's Straight vs. Spiral flight trajectory preference in settings (`575b7c2`).
- Set curved 360-degree Spiral flight as the default space trajectory (`207a875`).
- Refactored spaceship cruise control physics for smooth momentum-damped flight (`b80afaa`).
- Replaced the space speed slider with compact 3-button media transport controls (`Rewind`, `Play/Pause`, `Fast Forward`) (`9b4968d`).
- Updated hero starting positions and tuned jump physics in tests (`43bd6a9`).

### 2026-11-15

- Added fullscreen toggle support and vertical spine physics coupling (`49ea9b4`).
- Implemented Dachshund Capy-Snake hybrid body mechanics and orange trail growth (`7e13347`).
- Updated world scale parameters and Play Store roadmap documentation (`140a5cd`).
- Added `UniverseScaleMath` utilities and expanded the unit test suite (`9c8f0a9`).
- Updated E2E test coverage and improved PWA offline cache resilience (`1229827`).
- Merged pull request #2 (`shthed/docs/drop-3d-branding`) dropping the `3D` suffix across docs (`2b2f08b`).
- Merged pull request #1 (`shthed/antigravity/capyboop-mirror-and-ci`) setting up the public mirror and CI (`683ab10`).
- Dropped the `3D` suffix from CapyGame repository documentation (`ad2f23c`).
- Added the Forest Micro-Diorama glade system (`10^-2 m`) with 11 randomized specimens (`9218c9f`).

### 2026-11-14

- Configured the clean-room `capyboop` mirror and hardened CI workflows (`6bb73cc`).
- Added kid-friendly Basic Mode and automated scale-band thumbnail captures (`e36edf9`).
- Implemented the Yuzu Mountain ghost recording and playback system (`4a36345`).
- Configured Cloudflare Pages deployment pipeline (`e87b664`).
- Implemented low-memory mode to bound GPU texture and buffer footprint (`d7c1925`).
- Implemented `O(1)` hidden-subtree scene matrix culling and WebGPU optimizations (`1404b95`).
- Updated the application favicon (`3b1188b`).
- Added desktop/iframe mouselook camera controls and configurable sensitivity/inversion settings (`6aaa597`).

### 2026-11-13

- Expanded universe zoom scale documentation and updated the project roadmap (`0406b46`).
- Integrated native WebGPU initialization and Three.js Shading Language (TSL) pipelines (`97b4710`).
- Added the Chrono-Vessel spacecraft rig and Chrono-Genesis pilot/universe setup configurator (`bdd094c`).

### 2026-11-12

- Implemented whole-screen sightline clearing for unobstructed 3rd-person visibility (`74c0a5b`).
- Implemented localized sightline occlusion fading (`8d3cda4`).
- Added automated unit testing, updated helper scripts, and synced docs (`0083a36`).
- Implemented the unified stellar system architecture for continuous cosmic zooming (`1892f0b`).
- Flattened the repository directory structure to the project root (`cefcc16`).

### 2026-11-10

- Removed Android APK build steps from the web deployment workflow (`228c96a`).
- Improved robustness of the Android build pipeline step (`b19e0f6`).
- Updated application configuration and build pipeline scripts (`e68e13e`).
- Expanded CapyGame with DNA evolution traits and Sanctuary building placement (`3323d36`).
- Added GitHub Actions automation for cleaning up stale branches and PR previews (`50ab5a9`).
- Initial commit establishing the CapyGame 3D universe simulator and archipelago (`af29e1e`).
