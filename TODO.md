# CapyGame -- Active Roadmap & Production TODO

This document tracks all remaining Capytorio expansion milestones (`v1.42.0` through `v1.45.0`), Android packaging, Play Console submission, cloud auth domain setup, physical-device QA, and release engineering tasks for **CapyGame** (`https://capyboop.com/`, `com.capyboop.capygame`).

> [!NOTE]
> **Task Hygiene Rule**: Do not leave completed items in `TODO.md`. When a task or milestone is finished, remove it immediately rather than checking it off. Never use emojis or ASCII art in documentation files.

For subsystem references, see:
- **Technical Architecture & Engine Reference**: [`GAME.md`](./GAME.md)
- **Capytorio Subgame Technical & Design Reference**: [`CAPYTORIO.md`](./CAPYTORIO.md)
- **Testing & Verification Guide**: [`TESTING.md`](./TESTING.md)
- **Android Play Store & TWA Guide**: [`docs/ANDROID_PLAY_STORE.md`](./docs/ANDROID_PLAY_STORE.md)
<!-- capy-dev-only:start -->
- **Contributor & Operational Playbook**: [`AGENTS.md`](./AGENTS.md)
- **Working AI Studio Roadmap & Prompts**: [`docs/ai/roadmap-and-prompts.md`](./docs/ai/roadmap-and-prompts.md)
<!-- capy-dev-only:end -->

---

## Capytorio Expansion Roadmap (Milestones 2--5: `v1.42.0`--`v1.45.0`)

All canonical Factorio 2.1.26 + Space Age + Quality + Elevated Rails + Sausage Dog prototypes live in `public/data/capytorio/*.lua`, Capypedia 2.0 is self-bootstrapping, `CapytorioPlayController.ts` is lazily split, `CapytorioUniverseManager` + `CapytorioSurfaceState` provide the multi-surface spine, `v6` saves with two-phase IndexedDB overflow (`capy_game_factory_idb_v1`) are active, and Milestone 1 (Heat/Nuclear, 5-tier Quality/Recycler, Circuits/Combinators, Roboport Bots, Planners, Personal Equipment Grid, Free Build Mode) is complete in `v1.40.0`.

Every milestone below must preserve strict `<= 500 KB` per-chunk sizing for all non-vendor bundles, `< 340 KB` for `PlayStyleManager`, zero cold-boot preloads, zero per-frame allocations in hot paths, and green CI (`lint`, `test:unit`, `build:vite`, `verify:playstore`, clean-room mirror dry-run).

### Locked Design Decisions

- **Authentic Factorio 2.0 Smart Rail Planner**: Click-to-click and drag-to-path auto-routing for 16-direction curved ground and elevated rails, automatic `Rail ramp` (`4x16`) and `Rail support` (`4x4`) insertion over obstacles/water when Elevated Rails is unlocked, plus a quick Ground / Elevated layer toggle across desktop and `390px` mobile.
- **Non-Lethal Sausage Dogs & Peaceful Toggle**: Kennels spawn outside a safe starter radius (protecting starter tutorials and early builds) and launch belt raids as factory activity/pollution grows; includes a live **Peaceful Sausage Dogs** toggle in Settings and World Gen that pauses raids immediately without deleting Kennels.
- **Space Age Progression with UFO Personal Synergy**: Space Platforms handle automated orbital science and bulk interplanetary freight; planets unlock for instant **Remote View (`M`)** once their planet-discovery technology is researched and first reached; the Capybara UFO can fly freely to any unlocked CapySol planet carrying personal pocket items while automated freight stays on Space Platforms.

### Milestone 2 (`v1.42.0` | `P1`) -- 16-Direction & Elevated Railways, Vehicles & Non-Lethal Sausage Dogs

**Target Lazy Chunks**: `feature-capytorio-rails` and `feature-capytorio-dogs` in [`vite.config.ts`](./vite.config.ts) (each `<= 500 KB`); pin `QuadrupedGaitSolver.ts` in `capy-shared-core` so Forest Games and Sausage Dogs share zero-allocation spine math without cross-chunk leaks.

- **16-Direction Railways, Elevated Rails, Signals, Trains & Vehicles**:
  - Build `src/capygame/engine/capytorio/CapytorioRailNetwork.ts`: 16-direction ground and elevated rail graph (`Rail`, `Rail ramp` `4x16`, `Rail support` `4x4`, `Train stop`, `Rail signal`, `Rail chain signal`), automatic block partitioning, deadlock-safe chain-signal reservation, and Factorio 2.0 **Smart Rail Planner** (click-to-click / drag-to-path curve router with automatic ramp/support insertion and desktop + `390px` mobile Ground/Elevated layer toggle).
  - Implement `Locomotive` (chemical fuel MJ/MW acceleration), `Cargo wagon`, `Fluid wagon` (`50,000` fluid capacity with station pump docking), and Factorio 2.0 **Train Groups & Interrupts** (fuel-low interrupt, wildcard station dispatch, circuit wait conditions).
  - Implement drivable `Car`, `Tank` (with equipment grid + shell/flamethrower), and `Spidertron` (8-leg IK stepping over buildings/pipes + remote control + personal roboport) with smooth Capybara embark/disembark and mobile virtual-stick controls.
  - Build `src/capygame/engine/capytorio/CapytorioRailRenderer.ts`: instanced rail ties/tracks, elevated viaduct piers/ramps, glowing block/chain signal lamps, and articulated multi-car trains & vehicles.
- **Non-Lethal Sausage Dog Factions, Belt Jamming, Tunnel/Splitter Suction & Turret Counterplay**:
  - Build `src/capygame/engine/capytorio/CapytorioSausageDogSystem.ts` and `CapytorioTurretCombatMath.ts`: procedural **Sausage Dog Kennels** outside a safe starter radius, activity/pollution-scaled waves and evolution tiers (`Small` -> `Medium` -> `Big` -> `Behemoth`), and a live **Peaceful Sausage Dogs** toggle in Settings & World Gen.
  - Drive articulated PBD spines via `QuadrupedGaitSolver.ts` (`Math.min(maxSegments, naturalSegments + stolenItems.length)`) with post-PBD solid-building/water push-out; dogs playfully nip the Capybara (zero harm), snack on belt/ground items carrying stolen items visibly on their back via shared `itemInstancedByShape`, and physically jam belts (`beltJamTiles`).
  - Implement **Playful Tunnel & Splitter Suction**: dogs entering `Underground belt` hoods travel underground segment-by-segment at belt speed and pop out the paired exit hood (with safe surface ejection if demolished mid-transit), and squeeze through `2x1` `Splitter` chutes out the active output lane.
  - Implement Factorio turret/ammo/damage/resistance math (`Gun turret`, `Laser turret`, `Flamethrower turret`, `Wall`, `Gate`, `Radar`) popping stolen items cleanly onto dry ground (`isProtectedRecovery`, 100% non-evicting recovery) and shrinking dogs segment-by-segment until they retreat to their Kennel at 1 segment.
  - Build `src/capygame/engine/capytorio/CapytorioSausageDogRenderer.ts`: pooled articulated dachshund meshes, Kennel structures, and muzzle/laser/flame VFX.
- **Verification**: Add `CapytorioRailwaysAndVehicles.test.ts` and `CapytorioSausageDogs.test.ts`, plus `npm run test:unit:tutorial:soak` and `npm run test:game`.

### Milestone 3 (`v1.43.0` | `P1`) -- `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Remote View

**Target Lazy Chunk**: `feature-capytorio-space` (`<= 500 KB`) and parameterized `capytorioTerrain.worker.ts` (`<= 500 KB`).

- **`9x9` Rocket Silo & Orbital Logistics**:
  - Upgrade `Rocket silo` to Space Age `9x9` footprint (`50` `Rocket part`s per launch, `1,000 kg` rocket payload capacity computed from `items.lua` weights, automatic orbital request fulfillment).
  - Implement `Cargo landing pad` (`8x8` hub), attachable `Cargo bay` (`4x4` storage/drop-pod expansion), and Factorio 2.1 `Landing pad unloading bay` (`4x5` / `5x4` direct belt/inserter unloading).
- **Space Platforms & Orbital Science**:
  - Build `src/capygame/engine/capytorio/CapytorioSpacePlatformEngine.ts`: `Space platform starter pack` deployment creating `space_platform_*` surfaces inside `CapytorioUniverseManager.ts` (`gravity = 0`, `Space platform foundation` placement, `Space platform hub`, `Asteroid collector`, `Crusher` crafting `1 carbon + 1 ice + 2 iron-plate -> 5 Space science pack`, `Thruster` burning `Thruster fuel` + `Thruster oxidizer`, orbital velocity & asteroid chunk encounters between CapySol planets).
- **Trigger Tech Progression & Notifications**:
  - Wire Factorio 2.1 `research_trigger` progression (`mine-entity`, `craft-item`, `build-entity`, `capture-spawner`, `create-space-platform`) into `CapytorioFactoryEngine.ts`, HUD research banner, and unlock toast notifications.
- **Dual CapySol 3D Flight + Instant Remote View (`M`)**:
  - Bind Nauvis, Vulcanus, Fulgora, Gleba, Aquilo, and active Space Platforms to real 3D orbits in `SeamlessUniverseSimulator.ts` and `PlayStyleManager.ts`.
  - Add instant **Remote View (`M`)** switcher modal/rail (`CapytorioRemoteViewBar.tsx`) listing unlocked planets & platforms with live power/alert badges; unlock planets for Remote View once their discovery tech is researched and first reached, while UFO shuttle flight carries personal pocket items.
  - Parameterize `capytorioTerrain.worker.ts` with a `surfaceId` selector for off-thread planetary generators.
- **Verification**: Add `CapytorioSpaceAndRemoteView.test.ts`, plus `npm run test:game` and `npm run test:pwa`.

### Milestone 4 (`v1.44.0` | `P1`) -- Space Age Planets (Vulcanus, Fulgora, Gleba, Aquilo) & Promethium Endgame

**Target Lazy Chunks**: Dynamically import per-planet terrain & biome kernels (`feature-capytorio-planet-vulcanus`, `feature-capytorio-planet-fulgora`, `feature-capytorio-planet-gleba`, `feature-capytorio-planet-aquilo`), each strictly `<= 500 KB`.

- **Wave 1 -- Vulcanus & Fulgora**:
  - **Vulcanus**: Lava lakes, Ashlands/Basalt biomes, `Calcite`, `Tungsten ore`, `Sulfuric acid` geysers, `Foundry` (`5x5`, `+50%` built-in productivity, `Molten iron`/`Molten copper` casting), `Big mining drill` (`5x5`, `50%` resource drain), `Turbo transport belt` / `Fast` / `Underground (11)` / `Splitter`, `Artillery turret` & `Artillery wagon`, and 64-segment non-lethal **Lava Mega-Sausage-Dogs**.
  - **Fulgora**: Elevated plateaus surrounded by `Heavy oil` oceans (bridged by `Elevated rails`), `Scrap` vaults + 12-output `scrap-recycling` (`shared_probability`), periodic nocturnal lightning storms harvested by `Lightning rod` / `Lightning collector` into `Accumulator` banks, `Electromagnetic plant` (`4x4`, `+50%` prod), `Tesla turret`, `Mech armor` (jetpack hover over oceans/obstacles), and `enemyFaction: null`.
- **Wave 2 -- Gleba, Aquilo & Deep-Space Promethium Endgame**:
  - **Gleba**: Marsh/Highland biomes (`Yumako` & `Jellynut` soil), `Agricultural tower`, `Biochamber` (`3x3`, `+50%` prod, nutrient fuel), real-time **Spoilage** (`spoil_ticks` scaled `+30%/level` by Quality, rotting into `Spoilage` or hatching `biter_egg`s), `Captive kennel` fed `Bioflux`, `Stack inserter` (4-high belt stacking up to `240 items/s` on Turbo belts), `Biolab` (`5x5`, `2x` research speed, `50%` science pack drain), and non-lethal **Marsh / Pentapod Hounds**.
  - **Aquilo & Shattered Planet Endgame**: Ammonia oceans requiring `Ice platform` + `Concrete` (or `Foundation`), `< 30 C` entity freezing & `Heat pipe` / `Heating tower` thermal thaw grid (using pinned `entities.lua` heating kW), `Cryogenic plant` (`5x5`, 8 module slots), `Fluoroketone` hot/cold closed cooling loops, `Fusion reactor` (`10 MW` draw + proportional plasma burn + direct-coupled `Fusion generator`), `Railgun turret`, and `Solar System Edge` -> `Shattered Planet` route harvesting `Promethium asteroid chunk`s for `Promethium science pack` & infinite Research Productivity.
- **Verification**: Add `CapytorioPlanetsWave1.test.ts` and `CapytorioPlanetsWave2.test.ts` covering all 4 planets and `v6` multi-surface save round-trips.

### Milestone 5 (`v1.45.0` | `P1`) -- Visual DAG Tech Tree, 7-Slot Queue, Power/Production Graphs, Lazy Stage Tutorials & Full E2E

**Target Lazy Chunks**: `feature-capytorio-dag-graphs`, `feature-capytorio-tutorial-nuclear`, and `feature-capytorio-tutorial-space` (each `<= 500 KB`).

- **Interactive Visual DAG Tech Tree & 7-Slot Research Queue**:
  - Build `src/capygame/components/capytorio/CapytorioTechTreeDag.tsx`: pan/zoom SVG/Canvas topological DAG layout rendering all Base + Space Age technologies, prerequisite edges, `research_trigger` badges, planet color coding, search filter, and Factorio 2.0 **7-slot Research Queue** (persisted in `v6` save).
- **Zero-Allocation Power & Production Statistics Graphs**:
  - Build `src/capygame/engine/capytorio/CapytorioStatsHistory.ts` (`Float32Array` ring buffers across `5s`, `1m`, `10m`, and `1h` time windows with zero per-tick allocations) and `src/capygame/components/capytorio/CapytorioGraphsModal.tsx` showing live MW Production/Consumption curves and Items/min + Fluids/min graphs per surface.
- **Generalized Director Bar & Lazy Stage Tutorials**:
  - Migrate Starter, Coal Power, and upcoming stage tutorials (Oil, Nuclear Power, First Rocket & Space Platform, Planets) onto the shared declarative stamp engine (`CapytorioTutorialStampEngine.ts`), unified routers (`CapytorioTutorialRouters.ts`), and `CapytorioRecipeDagSolver.ts` with a live **Optimize Factory** bottleneck advisor in `CapytorioTutorialDirectorBar.tsx`.
- **Full E2E & Living Doc Sync**:
  - Expand `scripts/test-capygame.mjs` (desktop + `390px` mobile E2E covering Quality, Circuits/Bots, Rails, Sausage Dogs, Remote View, DAG Tech Tree, and Graphs), run `npm run test:unit:tutorial:soak` and `npm run test:pwa`, and synchronize all docs.

### Milestone 6 (`P1`) -- On-the-Fly Procedural Generation from Raw `wube/factorio-data`

**Target Lazy Chunk**: `feature-capytorio-lua-vm` (`<= 500 KB` JS wrapper; WASM loaded on demand).

- **Sandboxed Lua 5.2 WASM Prototype Compiler**:
  - Execute upstream `wube/factorio-data` (`core`, `base`, `elevated-rails`, `quality`, `space-age`) through Factorio's 3-stage prototype lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`) with shims for `data:extend`, `require`, `defines`, `mods`, `util`, `table.deepcopy`, and `.cfg` locale parsing, keeping offline `public/data/capytorio/*.lua` packs as a zero-network fallback.
  - Compile `data.raw` noise expressions dynamically for live multi-planet mapgen and derive procedural 3D machine silhouettes, fluid/heat ports, and SVG icons directly from prototype metadata.

### Milestone 7 (`P1`) -- Factorio 2.0 Blueprint Parity & Shattered Planet Intelligent Tutorial / Optimizer Agent

**Target Lazy Chunks**: `FactorioBlueprintCodec.ts` and modular lazy stage chunks `feature-capytorio-tutorial-*` (each `<= 500 KB`).

- **Full Factorio 2.0 Blueprint Import/Export**:
  - Support Blueprint Books, 16-direction & elevated rails, ramps/supports, Space Platform foundations/hubs, parameterized blueprints, 2.0 multi-condition combinators, train schedules & interrupts, logistic request sections, modules, quality tags, and tile grids with lossless round-trip verification.
- **Intelligent End-to-End Tutorial & Factory-Optimizer Agent**:
  - Compose data-driven stage planners on `CapytorioRecipeDagSolver.ts`, `CapytorioTutorialStampEngine.ts`, and `CapytorioTutorialRouters.ts` covering Oil/Blue/Purple/Yellow Science, Bots, Rail Outposts, Nuclear Power, Space Platforms, Vulcanus, Fulgora, Gleba, Aquilo, and the Promethium / Shattered Planet endgame, plus live bottleneck detection and automated factory upgrades.

### Milestone 8 (`P2`) -- Factorio `.zip` Save Bridge & Official-Server Co-op Bridge

- **Version-Proof Factorio `.zip` Save Sync Bridge**:
  - Pair a thin companion Factorio Lua mod with `CapytorioFactorioSaveBridge.ts` to import and export surfaces, entities, tiles, inventories, train schedules, circuits, research, and map exchange settings cleanly across Factorio patches without fragile binary `level.dat0` memory dumps.
- **Live Official Factorio Server Co-op & Native Capytorio Multiplayer**:
  - Add a lightweight WebSocket-to-RCON/Lua relay bridge allowing Capytorio 3D browser clients and desktop Factorio players to play together on the same live official Factorio headless server without C++ lockstep CRC desyncs, alongside native Capytorio-to-Capytorio rooms via Cloudflare Durable Objects.

---

## Android Play Store Packaging & Production Rollout

### Play Store Phase 1: Signed Android `.aab`, Digital Asset Links & Production Auth (`P0`)

- **Generate Upload Keystore & Build Signed TWA Bundle**:
  - Create a release upload keystore outside version control (CI secrets / encrypted vault only).
  - Run `bubblewrap update --manifest=twa-manifest.json && bubblewrap build` with Android `compileSdk`/`targetSdk` API `35+` and `minSdk` `24`.
- **Publish Live Google Play App Signing SHA-256 Fingerprint**:
  - Enroll `com.capyboop.capygame` in Google Play App Signing, replace `REPLACE_WITH_PLAY_APP_SIGNING_SHA256_FINGERPRINT` in `public/.well-known/assetlinks.json`, and verify `https://capyboop.com/.well-known/assetlinks.json` returns HTTP 200 `application/json` with zero redirects.
- **Configure Production Google Sign-In Client ID & Authorized Origins**:
  - Create a public Web Application OAuth 2.0 Client ID in Google Cloud Console with `https://capyboop.com` (and `http://localhost:3000` for dev) under **Authorized JavaScript origins**, enable the Google Drive API (`drive.file` scope), and set the `VITE_GOOGLE_CLIENT_ID` repository variable in GitHub Actions so Google Drive sign-in activates in production builds.
- **Validate WebAssembly, Worker & Offline Caching in Android TWA**:
  - Confirm `@dimforge/rapier3d-compat` physics worker, `capytorioTerrain.worker.ts`, and `public/sw.js` offline fallback serve `./index.html`, `./privacy.html`, `./data/capytorio/*.lua`, and hashed JS/Wasm chunks cleanly in standalone Android Chrome Custom Tabs (TWA) mode.

### Play Store Phase 2: Google Play Console Policy, Hosting & Store Upload (`P0`)

- **Verify Production HTTPS Privacy URL**:
  - Confirm `https://capyboop.com/privacy.html` and `https://capyboop.com/terms.html` serve the current policies over HTTPS and submit the privacy policy URL in Play Console (`App content -> Privacy policy`).
- **Complete Data Safety, Play Games Config, Permissions & IARC Rating**:
  - Submit the Play Console Data Safety questionnaire declaring optional Google Account info (User ID / Email) and In-game save files (encrypted in transit, never shared with third parties, user-deletable in Settings or Google Drive) using [`docs/ANDROID_PLAY_STORE.md`](./docs/ANDROID_PLAY_STORE.md).
  - If shipping a native Capacitor/WebView wrapper alongside or instead of a pure TWA, configure Play Games Services v2 (`APP_ID`, Play App Signing SHA-1, Saved Games enabled) and wire `window.Capacitor.Plugins.PlayGames` / `window.CapyPlayGamesBridge`.
  - Audit `metadata.json` and generated Android `AndroidManifest.xml` to ensure zero unused permissions remain before submission.
  - Complete the IARC content rating questionnaire and select general-audience age groups.
- **Upload Store Listing Copy & Graphic Assets**:
  - Upload `public/assets/feature-graphic-1024x500.png` and refreshed `public/assets/screenshot-*.png` captures with the listing copy from [`docs/ANDROID_PLAY_STORE.md`](./docs/ANDROID_PLAY_STORE.md).

### Play Store Phase 3: Physical Android Device QA & Lifecycle Resilience (`P1`)

- **Hardware GPU & Thermal Profiling on Real Android Devices**:
  - Test the standardized WebGL2 rendering path, Rapier3D physics stepping, shallow-water ripples, and 60 FPS LOD governor on representative low-tier, mid-tier, and flagship Android phones/tablets (Adreno, Mali, Tensor).
  - Verify automatic quality downgrade presets maintain responsive frame pacing without thermal runaway or WebGL out-of-memory crashes.
- **End-to-End Google Drive Sync & Save Portability QA**:
  - Verify live Google Sign-In popup, `CapyGame-Cloud-Save.json` upload, cross-device conflict comparison modal, cloud restore, cloud delete confirmation, and sign-out token clearing on Android Chrome/TWA and desktop browsers.
- **Android Lifecycle Pause, Audio Focus & WebGL Context Recovery QA**:
  - Verify `visibilitychange` / `pagehide` audio suspension, held-input clearing, and `ProgressionService.flushPendingSave()` behavior on physical Android devices when receiving calls or switching apps.
  - Test `webglcontextlost` and `webglcontextrestored` recovery so returning from heavy background apps restores the 3D viewport without a black screen.

### Play Store Phase 4: Pre-Submission CI Gates & Staged Play Console Rollout (`P1`)

- **CI Verification & Release Candidate Gate**:
  - Require green `npm run test:pwa` and `npm run test:game` runs alongside the automated CI lint, unit-test, build, and `verify:playstore` gates before generating the signed `.aab`.
- **Staged Google Play Rollout Track Progression**:
  - Deploy signed `.aab` to **Internal Testing** track and verify clean TWA boot, offline launch, hardware Back dismissal, cutout insets, and save persistence on physical Android devices.
  - Complete **Closed Testing** requirements (verify Play Console personal account 12-tester / 14-day opt-in criteria if applicable) and address all Pre-Launch Report crashes, ANRs, or accessibility warnings.
  - Promote to **Production** via staged rollout (`10% -> 25% -> 50% -> 100%`) while monitoring Android Vitals crash/ANR thresholds.

---

## Future Enhancements (`P2`)

- **Capytorio Factorio-Compatible Save File (`.zip`) Export & Import**:
  - Implement Factorio-compatible `.zip` save bundle export and import for Capytorio factories (building on the `v1.6.0` map exchange string codec and full 6-resource terrain generator).
- **Home Landing Pad `(0, 0)` Overwrite Protection & Settings/Manifest Polish**:
  - Guard the Home Landing Pad tile `(0, 0)` against accidental building or blueprint placement with a clear notice (auto-refunding any legacy `(0, 0)` building into pocket storage on load).
  - Move DOM focus cleanly to the newly activated tab button on `ArrowLeft`/`ArrowRight`/`Home`/`End` in `CapySettingsModal.tsx`, recognize `?mode=zoom|forest|capytorio|factory` query shortcuts in `UrlHashRoute.ts`, and update `twa-manifest.json` / `public/manifest.webmanifest` shortcuts to `/#zoom`, `/#forest`, and `/#factory`.
