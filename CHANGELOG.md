# Changelog

All notable changes to CapyGame are documented in this file using Semantic Versioning.

## [1.49.1] - 2026-12-02 ([#52](https://github.com/shthed/capygame/pull/52))

- Preserved clickable commit links across `CHANGELOG.md` when publishing to `capyboop/capygame`, automatically remapping every merged pull request and historical commit link to its matching commit on the public repository so readers can browse changed files for every release directly.

## [1.49.0] - 2026-12-02 ([#49](https://github.com/shthed/capygame/pull/49))

- Redesigned Iron and Copper mining and smelting in the Smart Starter Factory tutorial into easily expandable, straight-line aligned counter-flow columns. Opposing on-patch drills feed a left-aligned off-patch Splitter and counter-flow center plate belt with an inline buffer chest and underground exit, keeping the far end completely open for adding more drills or furnaces and preventing raw-ore side-loading.
- Upgraded Smart Starter Factory tutorial re-runs so existing Stone mining and Stone brick setups are always adopted and never recreated, and re-running on an existing factory expands existing Iron and Copper mining and smelting lines in place instead of duplicating Stone or the Starter Hub.
- Sped up tutorial belt laying across both the Smart Starter Factory and Coal Power tutorials so the Capybara runs continuously along long straight belt lines without stop-and-aim pauses, placing straight belts as fast as you can run while keeping corners crisp and readable.
- Hardened tutorial autopilot belt dragging and emergency pole wiring so autopilot corners never retroactively weave unplanned underground belts across unrelated nearby belts or drain starter underground belt stock, and borrowing an unpowered furnace never collides with planned tiles.

## [1.48.2] - 2026-12-02 ([#48](https://github.com/shthed/capygame/pull/48))

- Added clickable links to all merged pull requests and historical commit hashes in `CHANGELOG.md`, making it easy to jump straight from any release note to its full PR or commit on GitHub.
- Shortened changelog entries into concise 1--3 sentence plain-English summaries describing what changed and why it helps, leaving detailed implementation notes for pull request descriptions.
- Updated clean-room mirror export tooling so private commit URLs strip cleanly alongside PR links without creating broken links on the public mirror.

## [1.48.1] - 2026-12-02 ([#47](https://github.com/shthed/capygame/pull/47))

- Fixed Google Drive Sign-In hanging on retries after offline or flaky connections, and preloaded sign-in when opening Save & Cloud Sync so first-click sign-in works reliably on Safari and mobile browsers.
- Hardened canvas pointer cancellation so interrupted drags and lost touch captures reset cleanly without triggering accidental builds, demolishes, inspections, or jumps.
- Fixed the return links inside the in-game Privacy Policy and Terms of Service modals so they navigate cleanly instead of loading a nested copy of CapyGame inside the modal.

## [1.48.0] - 2026-12-02 ([#46](https://github.com/shthed/capygame/pull/46))

- Updated the Burner mining drill with a dedicated 3D model and one-sided ore output matching Factorio 2.1, plus a new Flip action (`[H]` or HUD buttons) to switch between left and right output. This makes compact opposing drill layouts easy to build and preserves flipped designs across undo, copy/paste, saves, and blueprints.
- Redesigned the Coal Power Plant autopilot tutorial to build a self-powering 6-drill coal mine and a midpoint power row sized for exact boiler fuel demand, with open room to scale toward a full 1:20:40 setup. Re-running the tutorial automatically doubles the existing plant and coal mine in place instead of running duplicate belts.
- Streamlined tutorial travel into a shorter single circuit and added smooth zoom-out fast walking across long distances in both Capytorio tutorials. The camera zooms back in gently on arrival so every building placement stays calm and easy to follow.

## [1.47.1] - 2026-12-02 ([#45](https://github.com/shthed/capygame/pull/45))

- Removed the heart button above the bottom-right zoom rail to keep camera zoom and flight controls uncluttered.
- Automatically swapped the top-right tile inspector for a compact Organs dropdown whenever you zoom in to see transparent organs, letting you jump between body systems with a single tap or pin the list open to read descriptions.
- Adjusted organ-selection camera framing so the entire transparent Capybara stays comfortably centered on both landscape screens and narrow portrait phones.

## [1.47.0] - 2026-12-02 ([#44](https://github.com/shthed/capygame/pull/44))

- Added fluid-network and connected-partner highlighting when selecting, hovering, or placing an underground pipe, even with Alt-mode off. Animated tunnel dashes, a pulsing beacon on the linked exit, and partner coordinates in the inspector make long underground plumbing easy to trace at a glance.
- Added smart underground pipe dragging that automatically places paired entry and exit pipes up to 10 tiles apart, rotates the exit to match your drag direction, and chains seamlessly over longer distances. Dragging clears straight-through regular pipes while preserving T-branches and restoring pulled-back pipes if you shorten or undo.

## [1.46.1] - 2026-12-02 ([#40](https://github.com/shthed/capygame/pull/40))

- Started frozen-world Capybara anatomy exploration and the Organs menu earlier as you zoom in, so the full transparent body and all living internal organs are clearly visible even on portrait mobile screens.
- Redesigned the Organs menu into a compact top-right dropdown with single-tap expand/collapse, scrollable access to all 11 body systems, and quick Orbit, Pan, Reset, and Exit controls that stay clear of mobile zoom buttons and bottom toolbars.
- Paused outside-world timers, weather, water ripples, and gameplay shortcuts whenever Anatomy Explorer is active, so zooming in to inspect organs never triggers accidental movement, builds, or combo loss.

## [1.46.0] - 2026-12-02 ([#41](https://github.com/shthed/capygame/pull/41))

- Redesigned Iron mining and smelting in the Smart Starter-Factory tutorial to keep the ore patch clear of furnaces and smelt raw ore in a clean off-patch array. This makes it much easier for players to expand drills and furnaces later without tearing down starter layouts.
- Matched tutorial autopilot walking speed to normal on-foot speed while slowing building placement to a calm, easy-to-follow pace at `1x`. Players can study each placement step comfortably without waiting through sluggish walks, while `4x` remains available for quick runs.
- Added phase goals and collapsible "Why" engineering notes in the tutorial bar explaining the factory design choices behind each step across both tutorials.

## [1.45.1] - 2026-12-02 ([#43](https://github.com/shthed/capygame/pull/43))

- Aligned Boiler and Heat Exchanger water consumption to Factorio's 1:10 water-to-steam ratio, so a single Offshore pump now supports up to 200 Boilers or 116 Heat Exchangers.
- Enforced authentic fuel-slot limits, stack-based machine input/output buffers, 9x9 square Beacon coverage, and Space Age rocket-capacity signals so high-ingredient recipes and multi-fuel burners behave accurately without artificial stalls or overflows.
- Fixed a rare Starter Tutorial routing bug where an underground belt exit could loop back onto itself, making automated tutorial runs more reliable across seeds.

## [1.45.0] - 2026-12-02 ([#42](https://github.com/shthed/capygame/pull/42))

- Started fading in the Capybara's living internal organs as soon as you begin zooming in, while the entire Capybara still fits comfortably on screen. Early preloading keeps the cutaway smooth with zero pop-in.
- Added zoom-adaptive shadows that tighten automatically as you zoom closer to your Capybara, producing crisp close-up shadows in both live gameplay and Anatomy Explorer.
- Added visible bolted pipe couplings with live fluid sight-glasses between touching fluid buildings, plus Factorio-style Alt-mode fluid icons along filled pipes so you can spot active and dry lines at a glance.

## [1.44.0] - 2026-12-02 ([#36](https://github.com/shthed/capygame/pull/36))

- Upgraded both Capytorio autopilot tutorials with multi-tier power-pole routing and expanded starter poles, ensuring distant ore patches and shoreline power sites stay reliably powered on any map seed.
- Accelerated tutorial planning and enabled full Free Build Mode support in both tutorials so players can run them cleanly even with zero starter items.
- Added a **Move** button to the top-right tile info panel to pick up and reposition any building as a ghost while keeping its recipes, modules, and settings intact, and enlarged tiny panel buttons alongside new **UI Size** and **Text Size** sliders in Settings.
- Fixed the backwards `Pipe to ground` 3D model so it connects flush with regular pipes, made Inventory, Crafting, and Capypedia searches match across all categories regardless of active filters, and improved Capypedia sorting so live items appear first in progression order.

## [1.43.0] - 2026-12-02 ([#39](https://github.com/shthed/capygame/pull/39))

- Added 3D internal biology camera exploration with smooth fly-in, 360-degree orbit, full-body panning, and micro-zoom. Zooming close or selecting an organ pauses the outside world while keeping the Capybara's living heartbeat, breathing, blood flow, and nerve impulses animated.
- Added the interactive **Organs & Biology** menu (accessible from the HUD, menus, or `[O]`) to spotlight any of 11 biological systems, switch between Orbit and Pan controls, and view live heart-rate telemetry.
- Isolated mouse, keyboard, touch-pinch, Escape, and Android Back gestures inside Anatomy Explorer so orbiting and panning never clash with building tools or the touch joystick.

## [1.42.0] - 2026-12-02 ([#37](https://github.com/shthed/capygame/pull/37))

- Added direct links throughout Capypedia to the Official Factorio Wiki, Factoriopedia Online, and Wube Software's `factorio-data` source repository. Players can jump straight from any of the 351 Factorio-backed entries to official reference pages while keeping Capytorio-original entries free of broken links.

## [1.41.0] - 2026-12-02 ([#38](https://github.com/shthed/capygame/pull/38))

- Added biomechanical Capybara skeletal movement with realistic joint bending and world-locked footsteps that adapt to uneven terrain with zero foot-sliding.
- Made ground-level heat pipes walkable with reactive hot-pipe foot avoidance: your Capybara strolls calmly across cold pipes, steps into cool pockets around hot pipes, and hops playfully with steam puffs and sizzle audio over scorching grids.
- Added continuous micro-zoom into a living 3D internal Capybara anatomy rig revealing flexing muscles, moving bones, a beating heart, breathing lungs, digestive organs, flowing blood vessels, and firing nerves.

## [1.40.1] - 2026-12-01 ([#35](https://github.com/shthed/capygame/pull/35))

- Audited and aligned all 10 Capytorio catalog packs and simulation rules with Factorio 2.1.26 data, fixing stack sizes, rocket weights, spoilage, fuel values, power draws, footprints, and per-machine module slot limits.
- Added authentic fuel and spent-fuel slot capacities across Nuclear reactors and all burner machines so manual loading and inserter fueling match Factorio expectations.

## [1.40.0] - 2026-12-01 ([#34](https://github.com/shthed/capygame/pull/34))

- Added the Thermal Heat Network and full Nuclear Power loop, including Nuclear reactors with neighbor bonuses, Heating towers, glowing floor-level Heat pipes, Heat exchangers, Steam turbines, and Uranium mining and enrichment.
- Added 5-tier Quality, Speed/Efficiency/Productivity/Quality modules, Beacons, and the Recycler so players can upgrade item quality and scale late-game factory throughput.
- Added the Circuit Network with Red and Green wires, wireless Radar signal buses, and Constant, Arithmetic, Decider, and Selector combinators for automated machine gating and RGB lamp control.
- Added Roboports, flying Logistic and Construction bots, all 5 Logistic chests, Upgrade and Deconstruction Planners, and Armor equipment grids with Exoskeletons and Belt Immunity.
- Added a **Free Build Mode** toggle in Capytorio Settings for sandbox testing, plus pinnable Quickbar item slots, two-way chest transfers, in-place chest upgrades, and cleaner blueprint toolbar ergonomics.
- Fixed an orbital UFO landing physics bug that could make the Capybara sink underground when arriving at Capytorio from space.

## [1.39.0] - 2026-12-01 ([#33](https://github.com/shthed/capygame/pull/33))

- Split Capytorio's gameplay controller into a lazy-loaded chunk and eliminated per-frame memory allocations, keeping cold startup lean and frame rates smooth.
- Added multi-surface background simulation support, upgraded Boilers into a dedicated building type, and added automatic IndexedDB overflow storage so large factories exceeding 1.5 MB save and export reliably without hitting browser `localStorage` limits.
- Shipped a Factorio 2.1.25 simulation fidelity update covering unified burner fuel rules, accurate Steam turbine thermal scaling, underground belt weaving, Pumpjack richness floors, authentic chest slot counts, and data-driven tech modifiers.

## [1.38.0] - 2026-12-01 ([#32](https://github.com/shthed/capygame/pull/32))

- Split Capytorio's Factorio 2.1.25 catalog into 10 lazy-fetched Lua data packs cached offline, covering Base Game, Space Age, Quality, Elevated Rails, 22 fluids, 8 planets, and non-lethal Sausage Dog factions without bloating the initial app bundle.
- Upgraded Capypedia to **Capypedia 2.0**, which now loads on demand from any game mode, adds Live vs. Upcoming filters and new categories, and displays solid, fluid, and probability recipes accurately.

## [1.37.0] - 2026-12-01 ([#29](https://github.com/shthed/capygame/pull/29))

- Added automatic window-state persistence so reloading or returning from a background mobile tab restores your open Capypedia page, Settings tab, Capytorio drawer, or inspected tile right where you left off.
- Made holding Zoom Out (`-`) climb seamlessly from any surface mode all the way to the Multiverse, and upgraded holding Zoom In (`+`) to dive smoothly back to your exact ground position in seconds.
- Added `0.1x` and `0.5x` slow-motion tutorial speeds, calmer reading pauses, and full tutorial step Undo so players can study, rewind, and replay autopilot actions comfortably.

## [1.36.0] - 2026-12-01 ([#30](https://github.com/shthed/capygame/pull/30))

- Moved far-field Nauvis macro terrain generation into a fast off-thread WebAssembly worker and expanded the planetary terrain rings, eliminating frame drops during high-altitude flight and zooming.
- Seamless 1:1 land-to-orbit planet transitions now shrink your exact live continents smoothly onto the curved Nauvis globe all the way into interstellar space.
- Added realistic gravity-turn orbital launch, peaceful inertial orbital piloting, and supersonic atmospheric re-entry complete with glowing plasma bow-shock visuals, aerobraking drag, wind audio, and an inline speed indicator.

## [1.35.1] - 2026-12-01 ([#31](https://github.com/shthed/capygame/pull/31))

- Unified the top menu bar across all three game modes into one consistent dark-glass pill cluster with a compact dropdown menu. This removes jumping header bars and duplicate buttons, keeping Undo and tile inspector panels rock-steady.

## [1.35.0] - 2026-11-30 ([#28](https://github.com/shthed/capygame/pull/28))

- Added the interactive **Coal Power Plant (Autopilot)** tutorial in Capypedia, guiding players through building a self-starting coal power station and smartly adopting or repairing existing water and power setups.
- Tied the UFO Landing Pad's 40 MW reactor power to the docked UFO so taking off drops pad power while keeping its Substation relay active for your coal or solar grid.
- Polished Capybara traversal and charm: power poles are now walkable, pipes trigger vaulting hops, underground belts carry you beneath the surface, idle inserters playfully relocate you, and water triggers diving, swimming, and wet-fur shakes on shore.
- Improved smart-dragging for belts, pipes, underground belts, and poles, upgraded storage chests to Factorio stack sizes with an optional auto-collect toggle, split Capypedia Tutorials into Capytorio and CapyGame guides, and added automatic stale-preview redirects and reload recovery for Beta and PR preview links.

## [1.34.0] - 2026-11-30 ([#27](https://github.com/shthed/capygame/pull/27))

- Added Factorio-style segment-based fluid mechanics with 8 base fluids, Offshore pumps, Pumps, Storage tanks, Boilers, Steam engines, Steam turbines, Pumpjacks, Oil refineries, Chemical plants, and one-click fluid flushing.
- Expanded the recipe and technology catalog with authentic oil processing, cracking, lubricant, sulfuric acid, and fluid-requiring advanced items, backed by auto-connecting 3D pipes, fluid sight-glasses, and live fluid gauges.
- Added unified smart dragging for pipes and belts that automatically jumps obstacles with underground pairs, trots your Capybara alongside the line, and pocket-crafts replacement belts, pipes, or poles on the fly.

## [1.33.0] - 2026-11-30 ([#26](https://github.com/shthed/capygame/pull/26))

- Added connected electrical power networks with Small, Medium, and Big electric poles, Substations, sagging 3D copper wires, blue coverage previews, and No-Power lightning alerts above unpowered buildings.
- Turned the UFO Landing Pad into a built-in 40 MW Substation hub, added smart pole-drag spacing, and implemented Solar panels and Accumulators synced to Nauvis's day/night cycle with authentic power priorities.
- Updated the Smart Starter-Factory tutorial to automatically wire electric poles across every starter mining outpost and hub.

## [1.32.0] - 2026-11-30 ([#25](https://github.com/shthed/capygame/pull/25))

- Aligned Capytorio's recipes, technologies, and naming to Factorio 2.1.25, upgraded Electric furnaces to 3x3 with starter stock on the Landing Pad, and added harvestable Wood from trees.
- Merged duplicate building and item tabs into one unified pocket inventory, polished single-tap pinning vs. full modal inspection, and cleaned up chest and Capypedia screens.
- Made belt splitters alternate your riding Capybara across output lanes like an item, matched the day/night cycle to Factorio's 7-minute Nauvis cycle, and made the on-foot Home button walk back to wherever your UFO is parked.

## [1.31.7] - 2026-11-30 ([#24](https://github.com/shthed/capygame/pull/24))

- Made tapping the parked UFO or Launch Pad consistently open the Landing Pad inspector instead of accidentally boarding, reserving boarding strictly for the explicit **Board UFO** button.
- Allowed walking freely through belt splitters without getting stuck while keeping passive conveyor riding intact, and boosted the Landing Pad starter power core to 40 MW with a more generous starter kit.
- Upgraded Starter Tutorial hero pathfinding to smooth 8-directional obstacle-avoiding movement, added streaming belt placement while crafting, and simplified the tutorial into 7 cleaner phases with safer startup handling.

## [1.31.6] - 2026-11-30 ([#23](https://github.com/shthed/capygame/pull/23))

- Fixed machines overfilling their output buffers past capacity on multi-item recipes or productivity bonuses.
- Added live input buffer capacity counts alongside output counts in the machine inspector so you can see buffer fullness at a glance.

## [1.31.5] - 2026-11-30 ([#22](https://github.com/shthed/capygame/pull/22))

- Guaranteed that live factory progress, machine buffers, belt items, and crafting queues save synchronously before page reloads or tab switches, preventing lost progress while keeping multi-tab save conflict protection intact.

## [1.31.4] - 2026-11-30 ([#21](https://github.com/shthed/capygame/pull/21))

- Added modular test scripts and a smart changed-file test runner so local development verifies changes much faster while CI continues running the full test suite.
- Updated Starter Tutorial unit tests to run a fresh random map seed per run (with optional multi-seed soak runs on demand) to catch edge cases faster.

## [1.31.3] - 2026-11-30 ([#20](https://github.com/shthed/capygame/pull/20))

- Fixed machines appearing to keep running when their output buffer is full on a backed-up belt: animations, gears, and progress now pause cleanly until space opens up, and standing nearby no longer silently drains assembler or furnace outputs.
- Collapsed empty Module Sockets by default and locked Input/Output buffer heights in the machine info panel so buttons never jump around while items move.

## [1.31.2] - 2026-11-30 ([#19](https://github.com/shthed/capygame/pull/19))

- Added internal development roadmap documentation and excluded internal planning files from public mirror exports.

## [1.31.1] - 2026-11-30 ([#18](https://github.com/shthed/capygame/pull/18))

- Added a dedicated [`CAPYTORIO.md`](./CAPYTORIO.md) guide covering Capytorio's architecture, gameplay systems, controls, and save format.
- Audited and synchronized project guides, contributor docs, and Privacy Policy storage disclosures so documentation matches live behavior.

## [1.31.0] - 2026-11-30 ([#17](https://github.com/shthed/capygame/pull/17))

- Combined **About CapyGame** and **Interactive Tutorials** directly into **Capypedia** under a new Guide category, accessible from all three game modes with Back/Forward navigation.
- Split Capypedia data and icons into lightweight lazy chunks so pressing **Help** from Infinite Zoom or Forest Games opens instantly without downloading heavy 3D factory bundles.

## [1.30.3] - 2026-11-29 ([#16](https://github.com/shthed/capygame/pull/16))

- Added CI job timeouts and automatic cancellation for superseded builds on GitHub Pages and Cloudflare workflows so newer commits deploy faster without getting stuck behind stale runs.

## [1.30.2] - 2026-11-29 ([#15](https://github.com/shthed/capygame/pull/15))

- Switched CapyGame's source code to the **PolyForm Noncommercial License 1.0.0** and original creative assets to **CC BY-NC-SA 4.0**, keeping the game free to play, study, and mod noncommercially while preventing commercial repackaging.
- Updated repository licenses, contributor docs, and Terms of Service (including explicit permission for gameplay recording and streaming) to match.

## [1.30.1] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Moved the About CapyGame action buttons inside the scrollable modal body so they no longer take up permanent vertical space on mobile screens.

## [1.30.0] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Made pressing **Help** while inspecting a building open its matching Capypedia entry directly with live context.
- Added **Place More** and **Craft +1** buttons to the building inspector so you can equip or craft additional copies of an inspected building in one tap.

## [1.29.0] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Added mobile long-press support (450 ms hold with a visual progress bar and haptic feedback) across inventory, crafting, quickbar, and recipe slots to open Capypedia entries without needing a keyboard Alt key.
- Made the Capytorio **Help** button automatically open the Capypedia entry for whichever inventory item or crafting recipe is currently selected.

## [1.28.0] - 2026-11-29 ([`2a91f4b`](https://github.com/shthed/capygame/commit/2a91f4b))

- Added multi-tab save conflict protection so stale browser tabs never silently overwrite newer progress or resurrect deleted saves. When two open tabs diverge, an in-app banner lets you load the latest save or explicitly keep playing in the current tab.
- Unified Capytorio's Character Inventory into one deduplicated grid with Owned/All and Craftable filters, and made tapping a craft tile select it first before crafting.

## [1.27.0] - 2026-11-29 ([`4e03983`](https://github.com/shthed/capygame/commit/4e03983))

- Upgraded the Smart Starter-Factory tutorial to salvage UFO supplies first, build scalable direct-insertion smelting and gear lines, rotate or split the starter hub to fit tight terrain, and route belts around obstacles with underground tunnels.
- Added automatic stall recovery, upstream self-repair, walk-while-crafting, dynamic re-routing around player-built obstacles, and reuse of existing player power or smelting builds.

## [1.26.2] - 2026-11-29 ([`3308926`](https://github.com/shthed/capygame/commit/3308926))

- Renamed the Settings reset button to **Delete all save data** and added an in-app confirmation dialog so players cannot accidentally wipe progress in one click.

## [1.26.1] - 2026-11-29 ([`92b171f`](https://github.com/shthed/capygame/commit/92b171f))

- Improved the Starter Factory tutorial's smelting layout, batched Supply Chest trips, and redesigned the tutorial director bar for cleaner mobile readability with a single speed-cycle button.

## [1.26.0] - 2026-11-29 ([`92b171f`](https://github.com/shthed/capygame/commit/92b171f))

- Allowed placing any Belt Splitter directly on top of existing belts without demolishing them first, refunding replaced belts and carried items with full Undo/Redo support.
- Made splitters passable so riding a belt into a splitter carries your Capybara smoothly through its output lanes like an item.

## [1.25.3] - 2026-11-29 ([#14](https://github.com/shthed/capygame/pull/14))

- Hardened the post-deploy Cloudflare smoke test to fall back cleanly to API deployment checks when Cloudflare Bot Fight Mode challenges CI probes, preventing false deployment failures while keeping bot protection active.

## [1.25.2] - 2026-11-29 ([`cc58456`](https://github.com/shthed/capygame/commit/cc58456))

- Fixed Starter Tutorial layout, smelting, and belt-starvation bugs on tight Nauvis seeds so all four starter outputs produce reliably across map presets.
- Added obstacle-avoiding hero pathfinding, automatic pause when you take manual control, and clearer mobile recovery buttons (`Retry` and `World Gen`) if a build tile is blocked.

## [1.25.1] - 2026-11-29 ([`3695e99`](https://github.com/shthed/capygame/commit/3695e99))

- Fixed a startup shader-warmup crash when a renderer is disposed or loses WebGL context by switching to cancellable, one-material-per-frame shader compilation.
- Renamed user-facing "Capytoriopedia" labels to **Capypedia** and removed the redundant bottom footer for a cleaner encyclopedia layout.

## [1.25.0] - 2026-11-29 ([`3695e99`](https://github.com/shthed/capygame/commit/3695e99))

- Added the interactive **Smart Starter-Factory (Autopilot)** tutorial for Capytorio, which scans your live map seed and walks your Capybara step-by-step through mining, smelting, crafting, power, and automated starter production.
- Included live captions, Pause/Resume, speed controls (`1x`/`2x`/`4x`), a 3D ground beacon, and seamless Take Over so you can keep playing with the live factory at any moment.

## [1.24.1] - 2026-11-29 ([`9f82491`](https://github.com/shthed/capygame/commit/9f82491))

- Smoothed Capytorio building collisions with rounded corners and a slimmer squeeze radius so your Capybara can slip comfortably between adjacent buildings and diagonal corners without clipping inside walls.

## [1.24.0] - 2026-11-29 ([`d2067ee`](https://github.com/shthed/capygame/commit/d2067ee))

- Upgraded smart belt dragging on desktop and mobile to lay gap-free straight runs and 90-degree corners in one undoable stroke, and added in-place belt-line reversal that preserves carried items at zero extra cost.
- Hid the Capytorio Redo button until an action has been undone to keep the HUD uncluttered.

## [1.23.4] - 2026-11-29 ([#13](https://github.com/shthed/capygame/pull/13))

- Enabled dedicated `/beta/` and per-PR `/pull/<number>/` GitHub Pages preview deployments with automatic preview links posted on open pull requests, making it easy to test changes live before merging.
- Added automatic cleanup of closed-PR preview folders while keeping the main site and `/beta/` preview protected.

## [1.23.3] - 2026-11-29 ([#12](https://github.com/shthed/capygame/pull/12))

- Fixed the Capytorio World Generator drawer resetting unsaved edits on refresh ticks, added smooth live slider previews on fresh worlds, and cached terrain kernels so switching world settings feels snappy.
- Sped up GitHub Actions CI by running type-checking and unit tests concurrently before production builds.

## [1.23.2] - 2026-11-29 ([#11](https://github.com/shthed/capygame/pull/11))

- Added dedicated third-party license attribution crediting Frank Hamand's [`frankh/factorio-mapgen`](https://github.com/frankh/factorio-mapgen) WASM Nauvis terrain generator (`MIT`) and Wube Software game-data notices across About CapyGame and repository docs.
- Refreshed `README.md` into a concise indie-game overview, cleaned up unused debug screenshots, and transitioned the repository to a standard dual FOSS license structure (later updated to PolyForm Noncommercial in `1.30.2`).

## [1.23.1] - 2026-11-29 ([#10](https://github.com/shthed/capygame/pull/10))

- Updated repository CI maintenance tooling and contributor pull request workflow guidelines so automated pull requests are cleanly structured and easy to review.

## [1.23.0] - 2026-11-29 ([#8](https://github.com/shthed/capygame/pull/8))

- Added an anonymous in-game **Send Feedback** modal in About and Settings backed by a rate-limited Cloudflare Worker relay, allowing players to report bugs or suggest features without needing a GitHub account.

## [1.22.0] - 2026-11-29 ([#9](https://github.com/shthed/capygame/pull/9))

- Added a **Capytorio Inspiration & Attribution** card in About CapyGame and Capypedia thanking Wube Software for Factorio, clarifying non-affiliation, and linking to `wube/factorio-data`.
- Added direct **Report a Bug** buttons in About and Settings alongside updated Privacy Policy and Terms of Service support links.

## [1.21.0] - 2026-11-28 ([`effdac8`](https://github.com/shthed/capygame/commit/effdac8))

- Completely separated Forest World from Capytorio's surface map and physics so Forest terrain and obstacles never bleed into your factory.
- Placed Forest World on the opposite hemisphere of Capy-Earth with dual orbital beacons and a new **Other Side** orbital maneuver, letting you fly your UFO freely between both worlds from orbit.

## [1.20.0] - 2026-11-28 ([`eae27b2`](https://github.com/shthed/capygame/commit/eae27b2))

- Fixed UFO flight orientation so the craft faces forward with natural pitch and banking, improved high-altitude framing, raised cloud decks clear of factory views, and expanded sun/moon shadow draw distance.
- Added automatic Landing Pad touchdown when zooming down over the pad, defaulted Capytorio to the Inspect tool, scaled walking speed with camera height, and enabled the on-foot Home button to sprint back to base.

## [1.19.1] - 2026-11-28 ([`4ce3d5a`](https://github.com/shthed/capygame/commit/4ce3d5a))

- Fixed the flying UFO turning transparent or disappearing at high altitudes and replaced the abrupt orbit-to-ground jump with a smooth, reversible atmospheric entry transition.

## [1.19.0] - 2026-11-28 ([`a2b4c46`](https://github.com/shthed/capygame/commit/a2b4c46))

- Added automatic browser-storage location persistence so reloading CapyGame returns you to your exact last game mode, factory tile, Forest spot, or Infinite Zoom scale—even inside embedded preview frames—while still letting explicit `#hash` links take priority.

## [1.18.0] - 2026-11-28 ([`9d0d6f3`](https://github.com/shthed/capygame/commit/9d0d6f3))

- Added shareable deep-link URL hashes (`#factory,x,z`, `#zoom,level`, and `#forest`) that boot straight into the requested mode and location and stay synced as you explore.

## [1.17.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Unified the surface and space zoom controls into one pixel-locked bottom-right rail so you can hold `-` smoothly from ground level all the way to the Multiverse without buttons shifting underneath your thumb.

## [1.16.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Moved the flying altitude readout into the top-right info card, moved **Home** and **Enter Orbit** onto the bottom-right icon rail, and compacted the Capytorio quickbar into a single clean row with a combined Character button for Inventory and Crafting.

## [1.15.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Added a live flying altitude readout and locked the UFO camera smoothly to the craft across all altitudes, eliminating high-altitude sky clipping and ensuring seamless jumps from air flight into planetary orbit.

## [1.14.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Centered UFO landings directly onto the Home Landing Pad with an animated pad deployment and Capybara disembark hop, and made launching Capytorio from space smoothly zoom through every cosmic scale down to the surface.

## [1.13.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Improved high-altitude UFO camera framing and boosted upper-atmosphere flight speeds so exploring distant continents feels fast and readable.
- Replaced the Surveyor Beacon with an interactive **Landing Pad** at `(0, 0)` that stores starter supplies and supplies 12 MW of continuous base power right from the start.

## [1.12.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Made **Land UFO** appear only when hovering low over clear dry land, added an **Enter Orbit** button at high altitude, synced the tile inspector underneath your flying UFO, and added an in-flight **Home** autopilot button.

## [1.11.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Simplified the Capytorio top HUD into one uncluttered line, tucked World Generator and Alt-Mode into the Menu strip, and added a dedicated **Capytorio** tab inside Settings.

## [1.10.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Reorganized Settings into five accessible tabs (`Gameplay`, `Graphics`, `World`, `Audio`, and `Saves & App`) with keyboard navigation and a pinned Basic/Advanced toggle for quicker discovery.

## [1.9.1] - 2026-11-28 ([`5152f36`](https://github.com/shthed/capygame/commit/5152f36))

- Fixed dry land turning light blue at mid-altitude zoom, smoothed UFO climbing during local air flight, and reset Capytorio zoom cleanly to ground level when returning from orbit.

## [1.9.0] - 2026-11-28 ([`adc5e70`](https://github.com/shthed/capygame/commit/adc5e70))

- Removed the stuck static boot overlay so CapyGame loads directly into the live 3D viewport, and added solid building and UFO collisions while keeping flat belts walkable.
- Added local-air UFO fast-travel flight with a live dry-land landing reticle so you can take off, cruise over your factory, and land anywhere on dry ground.

## [1.8.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Added a 5-ring planetary terrain clipmap with live factory footprints, procedural drifting cloud layers, and atmospheric haze so Nauvis coastlines, forests, and factories remain crisp all the way from ground level into high orbit.

## [1.7.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Integrated the genuine `frankh/factorio-mapgen` WebAssembly Nauvis terrain generator for authentic biomes, all 6 resources, and 18 tree species, while expanding 3D view distance and adding automatic FPS-adaptive detail scaling.

## [1.6.1] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Fixed overlapping mixed-resource ore blobs and ore bleeding into water, giving each resource clean separation, dry shoreline buffers, crisper coastlines, and proper pumpjack spacing.

## [1.6.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Added a live seeded Factorio-style World Generator drawer with 5 biomes, 5 world presets, and Factorio map exchange string import/export so players can customize and preview new worlds instantly.
- Added all 6 Nauvis resources including Crude Oil and Uranium Ore along with Pumpjacks, Centrifuges, Solid Fuel, and Nuclear Fuel Cells.

## [1.5.2] - 2026-11-27 ([`a8efd1e`](https://github.com/shthed/capygame/commit/a8efd1e))

- Updated the app title to **CapyBoop Game** and fixed mobile Capytorio HUD spacing so quickbar buttons, zoom controls, and the top-right tile info panel reflow cleanly without clipping or overlapping.

## [1.5.1] - 2026-11-27 ([`43238cc`](https://github.com/shthed/capygame/commit/43238cc))

- Added a concise Terms of Service page and embedded in-game viewer alongside Privacy Policy in About and Settings, clarifying free client-side play and player save ownership.

## [1.5.0] - 2026-11-27 ([`601caca`](https://github.com/shthed/capygame/commit/601caca))

- Overhauled Web Audio into a warm 3-bus studio mixer with mode-specific ambient soundscapes, subtle wooden UI clicks, and independent Master, SFX, Music, and UI Click controls in Settings.
- Split Capytorio into smaller on-demand chunks for faster startup and added a graceful recovery overlay if the browser temporarily loses WebGL graphics context.

## [1.4.2] - 2026-11-27 ([`1ff5c7a`](https://github.com/shthed/capygame/commit/1ff5c7a))

- Adjusted cross-origin headers so Google Sign-In popups and profile avatars work cleanly, and fixed embedded preview iframe focus traps and first-click freezes so clicking in and out of the game feels seamless.

## [1.4.1] - 2026-11-27 ([`49cb238`](https://github.com/shthed/capygame/commit/49cb238))

- Replaced the Firebase SDK with direct, lazy-loaded Google Identity Services OAuth for Google Drive cloud saves, cutting bundle weight while keeping tokens strictly in memory.

## [1.4.0] - 2026-11-26 ([`e73ada7`](https://github.com/shthed/capygame/commit/e73ada7))

- Upgraded save portability with full-profile JSON backup/restore and optional Google Drive cloud sync featuring side-by-side overwrite/restore confirmations, plus Android Play Games detection.
- Restored fast lazy cold-boot loading of 3D bundles, fixed Forest Micro-Glade fade transitions, and added Play Store preflight readiness checks.

## [1.3.0] - 2026-11-26 ([`af5a859`](https://github.com/shthed/capygame/commit/af5a859))

- Lazy-loaded Forest districts, micro-dioramas, and universe shaders on demand to keep initial loads fast, added Android hardware Back button dismissal for modals, and applied notch and gesture-bar safe-area insets across the HUD.
- Added Google Play TWA packaging scaffolding and refreshed store screenshots.

## [1.2.10] - 2026-11-26 ([`ee68d76`](https://github.com/shthed/capygame/commit/ee68d76))

- Trimmed startup bundle and Service Worker precache weight by lazy-loading secondary modals, moving periodic factory autosaves off animation frames to eliminate hitches, and replacing a stale Forest bounty with **Orchard Shake**.

## [1.2.9] - 2026-11-26 ([`c6f8f8f`](https://github.com/shthed/capygame/commit/c6f8f8f))

- Switched to mode-scoped lazy world building and leaner NPC crowd detail so entering Capytorio skips downloading Forest physics and switching modes no longer causes brief freezes.

## [1.2.8] - 2026-11-26 ([`1827c35`](https://github.com/shthed/capygame/commit/1827c35))

- Restored lazy loading of 3D bundles, replaced the oversized favicon with a lightweight SVG, and cleaned up mobile top-bar crowding across all three modes.

## [1.2.7] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Toned down harsh bloom halos on shiny glass, metal, and water surfaces so reflections look natural and comfortable on the eyes.

## [1.2.6] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Restored one-tap Forest and Capytorio quick-skip buttons in the Infinite Zoom bottom bar and displayed the active zoom scale cleanly in both Basic and Advanced modes.

## [1.2.5] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Fixed a startup crash when toggling flight trajectory during Infinite Zoom, added selectable error text with one-tap Copy Error buttons, and stopped CapyGame from stealing keyboard focus when running in an unfocused embedded window.

## [1.2.4] - 2026-11-26 ([`7de1d4e`](https://github.com/shthed/capygame/commit/7de1d4e))

- Renamed "CapyGame 3D" to **CapyGame** across titles, manifests, and documentation.

## [1.2.3] - 2026-11-26 ([`0e74465`](https://github.com/shthed/capygame/commit/0e74465))

- Standardized 3D rendering on WebGL2 across desktop and mobile for consistent cosmic visuals without experimental backend glitches, and fixed medium-width Infinite Zoom HUD overlap.

## [1.2.2] - 2026-11-26 ([`0e74465`](https://github.com/shthed/capygame/commit/0e74465))

- Softened harsh metallic glare across Capytorio machines and terrain with richer satin finishes, replaced Alt-Mode text labels with crisp item icons, and switched Undo/Redo to compact icon buttons for mobile screens.

## [1.2.1] - 2026-11-26 ([`1215ee0`](https://github.com/shthed/capygame/commit/1215ee0))

- Smoothed Infinite Zoom transitions from Planet down to DNA by removing visual gaps, adding a Chromatin Fiber bridge into the DNA helix, and smoothing sky crossfades and camera pitch.

## [1.2.0] - 2026-11-26 ([`1215ee0`](https://github.com/shthed/capygame/commit/1215ee0))

- Separated CapyGame into three focused standalone modes (**Infinite Zoom**, **Forest Games**, and **Capytorio**) with a top-bar switcher so each mode has a clean world, lighting, and HUD.
- Made Infinite Zoom a pure continuous zoom from Multiverse to Planck scale and unified all four Forest mini-games onto one bridge-free island connected by meadow footpaths.

## [1.1.2] - 2026-11-25 ([`c42f727`](https://github.com/shthed/capygame/commit/c42f727))

- Enabled moving freely around your Capytorio factory while Copy, Cut, or Paste blueprint mode is active, with the blueprint ghost tracking smoothly alongside your cursor or Capybara.

## [1.1.1] - 2026-11-25 ([`c42f727`](https://github.com/shthed/capygame/commit/c42f727))

- Improved cold-boot speed by splitting Three.js out of the initial entry bundle, lazily building Alpine mountain meshes, compiling shaders asynchronously, and enabling Service Worker navigation preload.

## [1.1.0] - 2026-11-25 ([`4536578`](https://github.com/shthed/capygame/commit/4536578))

- Renamed the overview modal to **About CapyGame** with live version display, added interactive tutorial launchers with a non-blocking step banner, and made the Help button easy to reach across all modes.
- Adopted SemVer versioning and synchronized `CHANGELOG.md` workflow rules.

## [1.0.0] - 2026-11-25

Initial `1.0.0` development history spanning `2026-11-10` through `2026-11-25` prior to adopting incremental SemVer releases.

### 2026-11-25

- Restored clean `npm ci` lockfile sync, simplified unit test execution, fixed the Capytorio integrity percentage readout and repair tooltip, disposed `InstancedMesh` GPU buffers, and tightened Service Worker and error boundary origin isolation ([`4fff42d`](https://github.com/shthed/capygame/commit/4fff42d)).
- Added deployment safeguards, security headers, and engine/physics/UI hardening across the codebase ([`433059c`](https://github.com/shthed/capygame/commit/433059c)).
- Fixed 1-frame UFO touchdown camera/hero pops, aligned Capytorio orbital fade curves, optimized camera handling and audio state transitions, and removed oversized debug media ([`122f2de`](https://github.com/shthed/capygame/commit/122f2de)).
- Optimized scene rendering and culling specifically for Capytorio factory mode ([`cac52dd`](https://github.com/shthed/capygame/commit/cac52dd)).

### 2026-11-24

- Added the UFO boarding and orbital flight launch/landing sequence between surface worlds and space ([`624f890`](https://github.com/shthed/capygame/commit/624f890)).
- Implemented the crisp Alt-Mode overlay layer displaying recipes and machine icons in Capytorio ([`f3f0a70`](https://github.com/shthed/capygame/commit/f3f0a70)).
- Normalized triangle winding for curved transport belts so belt geometry renders right-side-out ([`ac7514b`](https://github.com/shthed/capygame/commit/ac7514b)).
- Optimized development server configuration ([`f587f0b`](https://github.com/shthed/capygame/commit/f587f0b)).
- Added the steam turbine machine and expanded entity icon variants ([`7fa5e6c`](https://github.com/shthed/capygame/commit/7fa5e6c)).
- Optimized Service Worker caching and lazy-loaded heavy UI panels ([`0b01a6f`](https://github.com/shthed/capygame/commit/0b01a6f)).
- Optimized terrain rendering performance and HUD telemetry updates ([`b26f3ad`](https://github.com/shthed/capygame/commit/b26f3ad)).
- Ignored the `.aistudio` directory in git ([`ea2ebff`](https://github.com/shthed/capygame/commit/ea2ebff)).
- Cleaned up Capytorio engine internals and UI assets ([`cb4fd7a`](https://github.com/shthed/capygame/commit/cb4fd7a)).
- Cleaned up shader warmup state and optimized dependencies ([`32ed210`](https://github.com/shthed/capygame/commit/32ed210)).
- Added Factorio blueprint string import and export support to Capytorio ([`c69ef3f`](https://github.com/shthed/capygame/commit/c69ef3f)).

### 2026-11-23

- Enabled GitHub Pages auto-deploy on `capyboop/capygame` and guarded build artifact propagation ([#7](https://github.com/shthed/capygame/pull/7)) ([`086df33`](https://github.com/shthed/capygame/commit/086df33)).
- Added offshore pump support for Capytorio and refined dev server config ([`666d48b`](https://github.com/shthed/capygame/commit/666d48b)).
- Updated 3rd-person sightline occlusion to smooth `4x4` screen-space Bayer dither transparency ([`0f4a0d7`](https://github.com/shthed/capygame/commit/0f4a0d7)).
- Switched sightline occlusion to a focused play-area cutout corridor ([`d07b164`](https://github.com/shthed/capygame/commit/d07b164)).
- Added public community docs, issue/PR templates, and clean-room replay workflow for `capyboop/capygame` ([#6](https://github.com/shthed/capygame/pull/6)) ([`d9afb09`](https://github.com/shthed/capygame/commit/d9afb09)).
- Implemented custom Capytorio hover tooltips and optimized cosmic initialization ([`69d5464`](https://github.com/shthed/capygame/commit/69d5464)).

### 2026-11-22

- Implemented entity settings copy and paste across Capytorio factory machines ([`4c9b7d6`](https://github.com/shthed/capygame/commit/4c9b7d6)).
- Added the built-in Capytoriopedia (`Pedia`) reference system ([`e52b08e`](https://github.com/shthed/capygame/commit/e52b08e)).
- Added support for partial blueprint pasting when some tiles are obstructed ([`e9e93e2`](https://github.com/shthed/capygame/commit/e9e93e2)).
- Added clipboard copy and cut selection tools for factory layouts ([`42eb77b`](https://github.com/shthed/capygame/commit/42eb77b)).
- Implemented interactive box and lasso clipboard selection controls ([`72b4742`](https://github.com/shthed/capygame/commit/72b4742)).
- Added tile hover previews and machine inspection state in Capytorio ([`c990705`](https://github.com/shthed/capygame/commit/c990705)).

### 2026-11-21

- Extracted the Capytorio interface into a dedicated `CapytorioHud` component ([`04bf89a`](https://github.com/shthed/capygame/commit/04bf89a)).
- Updated Cloudflare Worker routing to redirect `capyboop.com/paint` and `paint.capyboop.com` straight to `capypaint.com` ([#5](https://github.com/shthed/capygame/pull/5)) ([`27478a0`](https://github.com/shthed/capygame/commit/27478a0)).

### 2026-11-19

- Added Cloudflare Worker redirect from `capyboop.com/paint` to `paint.capyboop.com` ([#4](https://github.com/shthed/capygame/pull/4)) ([`75c1a7d`](https://github.com/shthed/capygame/commit/75c1a7d)).
- Implemented the dual-lane transport belt simulation and distinct 3D item shapes ([`8185fc9`](https://github.com/shthed/capygame/commit/8185fc9)).
- Configured Cloudflare Worker deployment for `capyboop.com` ([#3](https://github.com/shthed/capygame/pull/3)) ([`5114f04`](https://github.com/shthed/capygame/commit/5114f04)).

### 2026-11-18

- Implemented mobile zoom controls and smooth orbit-to-surface transitions ([`fa2e6ca`](https://github.com/shthed/capygame/commit/fa2e6ca)).
- Refined the Capytorio UI, pocket crafting workflow, and HUD responsiveness ([`68ebd75`](https://github.com/shthed/capygame/commit/68ebd75)).
- Updated cosmic Playwright tests to use reliable click interactions ([`73f8318`](https://github.com/shthed/capygame/commit/73f8318)).

### 2026-11-17

- Added the Capytorio Lua data integration layer for Factorio-compatible recipes and technologies ([`41f78bb`](https://github.com/shthed/capygame/commit/41f78bb)).
- Added orbital/surface gameplay math helpers and updated store metadata ([`1a9574c`](https://github.com/shthed/capygame/commit/1a9574c)).

### 2026-11-16

- Persisted the player's Straight vs. Spiral flight trajectory preference in settings ([`575b7c2`](https://github.com/shthed/capygame/commit/575b7c2)).
- Set curved 360-degree Spiral flight as the default space trajectory ([`207a875`](https://github.com/shthed/capygame/commit/207a875)).
- Refactored spaceship cruise control physics for smooth momentum-damped flight ([`b80afaa`](https://github.com/shthed/capygame/commit/b80afaa)).
- Replaced the space speed slider with compact 3-button media transport controls (`Rewind`, `Play/Pause`, `Fast Forward`) ([`9b4968d`](https://github.com/shthed/capygame/commit/9b4968d)).
- Updated hero starting positions and tuned jump physics in tests ([`43bd6a9`](https://github.com/shthed/capygame/commit/43bd6a9)).

### 2026-11-15

- Added fullscreen toggle support and vertical spine physics coupling ([`49ea9b4`](https://github.com/shthed/capygame/commit/49ea9b4)).
- Implemented Dachshund Capy-Snake hybrid body mechanics and orange trail growth ([`7e13347`](https://github.com/shthed/capygame/commit/7e13347)).
- Updated world scale parameters and Play Store roadmap documentation ([`140a5cd`](https://github.com/shthed/capygame/commit/140a5cd)).
- Added `UniverseScaleMath` utilities and expanded the unit test suite ([`9c8f0a9`](https://github.com/shthed/capygame/commit/9c8f0a9)).
- Updated E2E test coverage and improved PWA offline cache resilience ([`1229827`](https://github.com/shthed/capygame/commit/1229827)).
- Merged pull request [#2](https://github.com/shthed/capygame/pull/2) (`shthed/docs/drop-3d-branding`) dropping the `3D` suffix across docs ([`2b2f08b`](https://github.com/shthed/capygame/commit/2b2f08b)).
- Merged pull request [#1](https://github.com/shthed/capygame/pull/1) (`shthed/antigravity/capyboop-mirror-and-ci`) setting up the public mirror and CI ([`683ab10`](https://github.com/shthed/capygame/commit/683ab10)).
- Dropped the `3D` suffix from CapyGame repository documentation ([`ad2f23c`](https://github.com/shthed/capygame/commit/ad2f23c)).
- Added the Forest Micro-Diorama glade system (`10^-2 m`) with 11 randomized specimens ([`9218c9f`](https://github.com/shthed/capygame/commit/9218c9f)).

### 2026-11-14

- Configured the clean-room `capyboop` mirror and hardened CI workflows ([`6bb73cc`](https://github.com/shthed/capygame/commit/6bb73cc)).
- Added kid-friendly Basic Mode and automated scale-band thumbnail captures ([`e36edf9`](https://github.com/shthed/capygame/commit/e36edf9)).
- Implemented the Yuzu Mountain ghost recording and playback system ([`4a36345`](https://github.com/shthed/capygame/commit/4a36345)).
- Configured Cloudflare Pages deployment pipeline ([`e87b664`](https://github.com/shthed/capygame/commit/e87b664)).
- Implemented low-memory mode to bound GPU texture and buffer footprint ([`d7c1925`](https://github.com/shthed/capygame/commit/d7c1925)).
- Implemented `O(1)` hidden-subtree scene matrix culling and WebGPU optimizations ([`1404b95`](https://github.com/shthed/capygame/commit/1404b95)).
- Updated the application favicon ([`3b1188b`](https://github.com/shthed/capygame/commit/3b1188b)).
- Added desktop/iframe mouselook camera controls and configurable sensitivity/inversion settings ([`6aaa597`](https://github.com/shthed/capygame/commit/6aaa597)).

### 2026-11-13

- Expanded universe zoom scale documentation and updated the project roadmap ([`0406b46`](https://github.com/shthed/capygame/commit/0406b46)).
- Integrated native WebGPU initialization and Three.js Shading Language (TSL) pipelines ([`97b4710`](https://github.com/shthed/capygame/commit/97b4710)).
- Added the Chrono-Vessel spacecraft rig and Chrono-Genesis pilot/universe setup configurator ([`bdd094c`](https://github.com/shthed/capygame/commit/bdd094c)).

### 2026-11-12

- Implemented whole-screen sightline clearing for unobstructed 3rd-person visibility ([`74c0a5b`](https://github.com/shthed/capygame/commit/74c0a5b)).
- Implemented localized sightline occlusion fading ([`8d3cda4`](https://github.com/shthed/capygame/commit/8d3cda4)).
- Added automated unit testing, updated helper scripts, and synced docs ([`0083a36`](https://github.com/shthed/capygame/commit/0083a36)).
- Implemented the unified stellar system architecture for continuous cosmic zooming ([`1892f0b`](https://github.com/shthed/capygame/commit/1892f0b)).
- Flattened the repository directory structure to the project root ([`cefcc16`](https://github.com/shthed/capygame/commit/cefcc16)).

### 2026-11-10

- Removed Android APK build steps from the web deployment workflow ([`228c96a`](https://github.com/shthed/capygame/commit/228c96a)).
- Improved robustness of the Android build pipeline step ([`b19e0f6`](https://github.com/shthed/capygame/commit/b19e0f6)).
- Updated application configuration and build pipeline scripts ([`e68e13e`](https://github.com/shthed/capygame/commit/e68e13e)).
- Expanded CapyGame with DNA evolution traits and Sanctuary building placement ([`3323d36`](https://github.com/shthed/capygame/commit/3323d36)).
- Added GitHub Actions automation for cleaning up stale branches and PR previews ([`50ab5a9`](https://github.com/shthed/capygame/commit/50ab5a9)).
- Initial commit establishing the CapyGame 3D universe simulator and archipelago ([`af29e1e`](https://github.com/shthed/capygame/commit/af29e1e)).
