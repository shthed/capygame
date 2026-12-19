# CapyGame -- Active Roadmap & Production TODO

This document tracks all remaining Capytorio expansion milestones (`Milestones 5--8`), Android packaging, Play Console submission, cloud auth domain setup, physical-device QA, and release engineering tasks for **CapyGame** (`https://capyboop.com/`, `com.capyboop.capygame`).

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

## Capytorio Expansion Roadmap (Milestones 5--8)

**Verified Baseline (`v1.155.2`, 77 unit suites)**: All canonical Factorio `2.1.26` + Space Age + Quality + Elevated Rails + Sausage Dog prototypes live in `public/data/capytorio/*.lua` with **100% live Capypedia (`112` live placeables, `317` live recipes, `275/275` live technologies including `32` tick-1 gameplay triggers and `25` repeatable/infinite modifier families capped at `+300%`, zero `UPCOMING` entries)**, full Factorio 1.1/2.0/2.1 Space Age Blueprint parity (`feature-capytorio-blueprints`) + factory-wide Upgrade Planner HUD presets (`CapytorioClipboardSubBar`), unified Compact `.txt` & single-planet merge save export/import, all `12` paintable surface tile overlays + procedural multi-planet cliffs (`feature-capytorio-mapgen`), unified Personal Armor + Vehicle Equipment Grids (`16/16` modules) + Land mines + all `8` handheld weapons + all `7` non-lethal throwable capsules (`feature-capytorio-dogs`), 100% **Living Bio-World** (`112/112` procedural organic models across `feature-capytorio-bio-*`, Mycelium Power, Beehive Beeports, Companion/Construction/Herding Bees, and Sausage Dog mining/workshop/belt shifts), interactive pan/zoom 275-node **Visual DAG Tech Tree & 7-Slot Research Queue** + `[P]` Power/Production Graphs (`feature-capytorio-dag-graphs`), numbered `#1`--`#18` sequential zero-duplication autopilot tutorials + 5 Capytorio mastery autopilots (`circuits_lab`, `defense_vehicles`, `quality_beacons`, `advanced_rail`, `blueprints_planning` in `feature-capytorio-tutorial-advanced`) + live goal-verified Universe/Forest/Organs/Capytorio guided tours (`TutorialCatalog`) unified on `CapytorioFactoryLibrary`, `CapytorioMiningArrayPlanner`, and `CapytorioFactorySupplyRegistry` with `CapytorioTutorialZonePlanner`, `TutorialBeltOrangeCleaner`, zero-alloc 3D Tutorial Architectural Zone Overlays, Pause -> Edit -> Resume automatic replanning, zero unintentional underground belt sideloading across routers/smart-drag/executors, 30-tile dual-sided Main Spine with 4-tile Spine-snapped Beeport setbacks + side-aware 1-tile-upstream Main Bus splitter alignment + strict same-side setback routing with 1-tile inline pre-step + interval-based upstream Spine slot ordering + deferred corridor-avoiding electric pole bridges + auto-expanding 4+4 Iron/Copper lanes + global Main Spine forward-path hard exclusions + 8-tile inter-bay spacing + 64-tile obstacle skipping, dedicated spacious Petrochemical District laterally clear of the Main Spine and behind-module runways with auto-upgrading zero-mixing Advanced Oil + Solid Fuel wings and shared powered inline booster pumps across Stage 3--6, unified full-belt Coal mining + 50/50 splitters, full-length outward behind-module expansion runways (respected across Science, Bio-World, Rail, Nuclear, Logistics, and Advanced Mastery planners), DAG-sized Stage 4--5 bays, UFO-excluding late-game power audits & auto-escalating Nuclear Power (with closed centrifuge-to-reactor fuel-cell loops), complete Rocket Fuel -> Rocket Silo logistics, circuit-capped orbital & transport sushi carousels, Lava Stone overflow recyclers, automated Penguin Solid Fuel tower delivery, idempotent save-safe Living Bio-World, modularized Science stamps & audits, Red/Green/Military/Chemical (Blue)/Production (Purple)/Utility (Yellow)/Space (White) Science + Oil + Rocket Silo & Orbital Space Platform + Coal Power + Beeport Logistics + Trains & Rail + Nuclear Power + Living Bio-World + all 4 outer Space Age planets + Interplanetary Space Platform Transport Ship (`feature-capytorio-tutorial-spaceship`) + Booped Planet Promethium Endgame Flagship (`feature-capytorio-tutorial-endgame`) + single-save 5-planet/3-platform/12-science-pack full-campaign integration test, Capypedia 2.0 self-bootstrapping encyclopedia, `CapytorioUniverseManager` + `CapytorioSurfaceState` multi-surface `CapytorioSaveEnvelope v2` save spine (`format: 'capytorio-save-envelope'`, `schemaVersion: 2`) with seeded deterministic sim RNG and two-phase IndexedDB overflow (`capy_game_factory_idb_v1`), `CapytorioUiStore` selector-sliced HUD + lazy `CapytorioMachineInspectorModal` + accessible modal focus trapping (`useDialogFocusTrap`), modular sim/controller/rail/render/UI architecture, Milestones 1--4 (Heat/Nuclear, 5-tier Quality/Recycler, Circuits/Combinators, Beeport Bees, 16-direction & elevated railways, drivable Car/Tank/Capytron, non-lethal Sausage Dogs, Rocket Silo & Space Platforms, Instant Remote View `[M]`, and all 4 lazy Space Age planet gameplay chunks `lava_world`/`zappy_world`/`swamp_world`/`penguin_world` + Booped Planet Promethium endgame), biomechanical 2-bone Capybara skeletal IK & 3D internal biology explorer, 5-planet Space Age WASM mapgen with interplanetary UFO orbital flight, privacy-first Cloudflare & cookieless GA4 analytics, and `capyboop.com` SEO metadata.

Every milestone below must preserve strict `<= 500 KB` per-chunk sizing for all non-vendor bundles (keep all new milestone orchestrators lazily split behind dynamic `import()`), zero cold-boot preloads, zero per-frame allocations in hot paths, and green CI (`lint`, `test:unit`, `build:vite`, `verify:playstore`, clean-room mirror dry-run).

### Locked Design Decisions

- **Space Age Progression with UFO Personal Synergy**: Space Platforms handle automated orbital science and bulk interplanetary freight; planets unlock for instant **Remote View (`M`)** once their planet-discovery technology is researched and first reached; the Capybara UFO can fly freely to any unlocked CapySol planet carrying personal pocket items while automated freight stays on Space Platforms.
- **Factorio-Mod-Portable Autonomous Capybara Builder**: Keep all tutorial planners, declarative stamps, DAG ratio solvers, spatial/belt/pipe/power routers, and zone-spacing planners pure (zero Three.js/DOM) and faithful to canonical Factorio `2.1.26` entity footprints, fluidboxes, recipes, and trigger-tech semantics so the autonomous Capybara factory builder (plus optional Meadow Sausage Dog biter replacement) can also be packaged as a mod for original Factorio in Milestone 8.

### Milestone 5 (`P1` | Next Up) -- Full Hardware-GPU E2E & PWA Verification

- **Full E2E & Living Doc Sync**:
  - Expand `scripts/test-capygame.mjs` (desktop + `390px` mobile E2E covering Quality, Circuits/Bots, Rails, Sausage Dogs, Remote View, DAG Tech Tree, and Graphs), run `npm run test:unit:tutorial:soak:fast` and `npm run test:pwa` on a hardware-GPU workstation, and synchronize all docs.

### Milestone 6 (`P1`) -- On-the-Fly Procedural Generation from Raw `wube/factorio-data`

**Target Lazy Chunk**: `feature-capytorio-lua-vm` (`<= 500 KB` JS wrapper; WASM loaded on demand).

- **Sandboxed Lua 5.2 WASM Prototype Compiler**:
  - Execute upstream `wube/factorio-data` (`core`, `base`, `elevated-rails`, `quality`, `space-age`) through Factorio's 3-stage prototype lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`) with shims for `data:extend`, `require`, `defines`, `mods`, `util`, `table.deepcopy`, and `.cfg` locale parsing, keeping offline `public/data/capytorio/*.lua` packs as a zero-network fallback.
  - Compile `data.raw` noise expressions dynamically for live multi-planet mapgen and derive procedural 3D machine silhouettes, fluid/heat ports, and SVG icons directly from prototype metadata.

### Milestone 7 (`P1`) -- Booped Planet Intelligent Tutorial & Factory-Optimizer Agent

**Target Lazy Chunks**: Modular lazy stage chunks `feature-capytorio-tutorial-*` (each `<= 500 KB`).

- **Intelligent End-to-End Tutorial & Factory-Optimizer Agent**:
  - Compose data-driven stage planners on `CapytorioRecipeDagSolver.ts`, `CapytorioTutorialStampEngine.ts`, `CapytorioTutorialZonePlanner.ts`, and `CapytorioTutorialRouters.ts` covering Interplanetary Transport Ships, Lava World, Zappy World, Swamp World, Penguin World, and the Promethium / Booped Planet endgame, plus a live **Optimize Factory** bottleneck advisor in `CapytorioTutorialDirectorBar.tsx` and automated factory upgrades.

### Milestone 8 (`P2`) -- Factorio Mod (Autonomous Capybara Player), `.zip` Save Bridge & Official-Server Co-op Bridge

- **Original Factorio Mod -- Autonomous Capybara Factory Builder & Optional Sausage Dog Biter Replacement**:
  - Package Capytorio's modular, Factorio-`2.1.26`-faithful tutorial planners and autonomous builder logic as a mod for original Factorio featuring an autonomous Capybara player capable of building full scalable factories inside Factorio, with an optional mod setting replacing Biters with non-lethal Meadow Sausage Dogs.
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
- **Home Landing Pad `(0, 0)` Overwrite Protection & Mode-Shortcut Manifest Polish**:
  - Guard the Home Landing Pad tile `(0, 0)` against accidental building or blueprint placement with a clear notice (auto-refunding any legacy `(0, 0)` building into pocket storage on load).
  - Recognize `?mode=zoom|forest|capytorio|factory` query shortcuts in `UrlHashRoute.ts` and align `twa-manifest.json` / `public/manifest.webmanifest` app-launcher shortcuts consistently with those routes.
