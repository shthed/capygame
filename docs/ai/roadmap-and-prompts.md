# CapyGame & Capytorio -- Working AI Studio Implementation Plan

**Current Verified Release Baseline**: `v1.88.0` (Factorio `2.1.26` 100% Parity Complete: Blueprint 2.0 parity in `feature-capytorio-blueprints`, all `12` Surface Tile Overlays & Procedural Cliffs, Unified Equipment Grids + Land mines + all `8` handheld weapons & `7` non-lethal throwable capsules, all `275/275` live technologies + `25` repeatable/infinite modifier families + tick-1 Nauvis triggers + interactive Visual DAG Tech Tree & 7-Slot Research Queue in `feature-capytorio-dag-graphs`, `112` live placeables, `317` live recipes, `CapytorioSaveEnvelope v1` multi-surface saves, `appVersionCode: 342`, `40` unit suites) | **Repo**: `shthed/capygame` (public mirror `capyboop/capygame` -- `CapyBoop Games Noncommercial Share-Alike v1.0` + `CC BY-NC-SA 4.0`, `has_issues: true`) | **Live**: [capyboop.com](https://capyboop.com/) | **Beta / Previews**: [shthed.github.io/capygame/beta/](https://shthed.github.io/capygame/beta/)

> [!NOTE]
> All remaining milestones below are synchronized with [`TODO.md`](../../TODO.md). PRs prepared here use `gh workflow run open-pr.yml` as `github-actions[bot]` with version-free titles, a clickable top **Live Preview** link (`/capygame/pull/<N>/`), a `## Human Testing` section, independent AI review (`pr-review-gate.yml`), and clickable links to all modified files hidden inside `<details><summary>Modified Files</summary>...</details>` at the end of the PR description.
> **Hard CI Guardrails**: Every non-vendor chunk strictly `<= 500 kB` (keep all new milestone orchestrators lazily split behind dynamic `import()`), zero cold-boot preloads of `vendor-three` / `feature-capytorio*`, zero per-frame allocations in hot paths, green `lint`, `test:unit`, `build:vite`, `verify:playstore`, and `rebrand-persona.mjs --dry-run`.

---

## Master Execution Plan: Faithful Space Age Tribute to Shattered Planet

This plan structures all remaining Capytorio work from `v1.85.0` through **Power/Production Graphs & Full E2E**, **on-the-fly procedural generation from `wube/factorio-data`**, **Intelligent End-to-End Tutorial & Factory-Optimizer Agent**, and **Factorio Save / Official-Server Bridge**.

### Estimated Remaining Burn & Swarm Sizing (Recommended Complete Build)

- **Total Remaining Effort (Milestones 5--8 with Mod-Bridge Saves & Live Server Bridge)**:
  - **Tokens**: `~4.1B -- 9.2B` total tokens (realistic midpoint `~6.0B`, assuming ~80% agentic prompt caching).
  - **Swarm Calendar Effort**: `~5 -- 9 weeks` (equivalent to `~3 -- 4+` solo engineer-years by hand).
  - **API-Equivalent Cost (Gemini 4 Neon blended `~$2.50--$4.50 / 1M` cached+output tokens)**: `~$10k -- $36k` (midpoint `~$18k`).
  - **Google AI Ultra 20x (`$199.99/mo`) Cash Outlay**: `~$400 -- $1,000` over `2 -- 5` months paced within 5-hour/weekly caps (or `~$600 -- $1,400` with API burst overflow).
- **Swarm Cost-Reduction Rules**:
  - Build all new tutorial stages on [`CapytorioTutorialSpatialCore.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialSpatialCore.ts), [`CapytorioTutorialRouters.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialRouters.ts), [`CapytorioTutorialStampEngine.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialStampEngine.ts), and [`CapytorioRecipeDagSolver.ts`](../../src/capygame/capytorio/tutorial/CapytorioRecipeDagSolver.ts) instead of authoring monolithic multi-thousand-LOC imperative planners per stage.
  - Keep parallel swarm tasks partitioned by lazy chunk (`feature-capytorio-dag-graphs`, `feature-capytorio-lua-vm`, `feature-capytorio-tutorial-*`) instead of concurrently editing [`CapytorioFactoryEngine.ts`](../../src/capygame/capytorio/sim/CapytorioFactoryEngine.ts) to preserve prompt cache hits and eliminate rebase loops.
  - Tier models intentionally: reserve Gemini 4 Carbon/Neon for the Lua 5.2 VM/compiler, spatial/DAG solvers, and multi-seed soak debugging; use Flash/Hydrogen tiers for UI drawers, unit test expansion, doc sync, and read-only research subagents.

---

## Prioritized Execution Order

1. **Tutorial Planner Core Refactor -- Phase 2 (`P1` | Phase 1 Shipped in PR #66)**: Migrate Starter, Coal Power, and upcoming stage tutorials onto reusable `TutorialStampSpec` templates, a unified stage runner base, and an optional **Optimize Factory** bottleneck advisor backed by `auditFactoryBottlenecks()` inside lazy `feature-capytorio-tutorial`.
2. **Milestone 5 Remaining (`P1` | Next Up)**: `5s`--`1h` Power/Production Graphs (`CapytorioStatsHistory.ts`, `CapytorioGraphsModal.tsx` in `feature-capytorio-dag-graphs`) & Full Desktop/Mobile E2E.
3. **Milestone 6 (`P1` -- Procedural `wube/factorio-data` Runtime)**: Embedded Lua 5.2 WASM VM executing upstream `wube/factorio-data` 3-stage lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`), dynamic noise-expression mapgen compilation, and prototype-driven procedural 3D mesh & icon synthesis (`feature-capytorio-lua-vm`).
4. **Milestone 7 (`P1` -- Intelligent End-to-End Tutorial/Optimizer Agent)**: Composable guided-tour & factory-optimizer autopilot covering Oil -> Science -> Bots -> Trains -> Nuclear -> Space Platforms -> Vulcanus/Fulgora/Gleba/Aquilo -> Shattered Planet (`feature-capytorio-tutorial-*`).
5. **Milestone 8 (`P2` -- Factorio Save & Official-Server Interoperability Bridge)**: Thin companion Factorio Lua mod bridge for version-proof `.zip` save import/export + RCON/WebSocket live co-op bridge to official Factorio headless servers (avoiding brittle closed-source C++ `level.dat0` binary dumps and bit-for-bit lockstep UDP CRC desync walls), plus P2 polish (Home Landing Pad `(0, 0)` overwrite protection & `CapySettingsModal` keyboard tab focus / `?mode=` shortcuts).

---

## Remaining Milestone Execution Prompts

### Tutorial Planner Core Refactor -- Phase 2 (Declarative Stage Migration & Optimizer Director)

```text
Build on the shared tutorial planner core (`CapytorioTutorialSpatialCore.ts`, `CapytorioTutorialRouters.ts`, `CapytorioTutorialStampEngine.ts`, `CapytorioRecipeDagSolver.ts`) inside `feature-capytorio-tutorial`:

1. Extract reusable declarative `TutorialStampSpec` templates (Counter-Flow Electric Smelter Stack, Direct-Insertion Copper/Stone Outpost, Expandable 1:2:4 Coal Power Head & Column, Starter Mall Hub) and wire an optional "Optimize Factory" mode into `CapytorioTutorialDirectorBar.tsx` backed by `auditFactoryBottlenecks()`.
2. Add a unified stage runner base (`CapytorioTutorialStageRunner.ts`) sharing walking, belt/pipe/heat-pipe dragging, pole relays, pocket crafting, undo snapshots, and travel-zoom pacing across Starter, Coal Power, and all upcoming stage tutorials (Oil, Nuclear, Space Platform, Planets).
3. Verify zero regressions across `npm run test:unit:capytorio` and `npm run test:unit:tutorial:soak:fast` (100-seed parallel soak).
```

### Milestone 5 Remaining (`P1` | Next Up | `~0.1B--0.2B` tokens) -- Power/Production Graphs & Full E2E

```text
Complete remaining Capytorio Milestone 5 deliverables inside lazy chunk `feature-capytorio-dag-graphs` (<= 500 KB; Visual 275-Node DAG Tech Tree & 7-Slot Research Queue shipped in v1.85.0):

1. `CapytorioStatsHistory.ts` & `CapytorioGraphsModal.tsx`: zero-allocation `Float32Array` ring buffers across 5s, 1m, 10m, and 1h windows rendering per-surface MW Production/Consumption and Items/min + Fluids/min graphs.
2. Expand `scripts/test-capygame.mjs` (desktop + 390px mobile E2E), run `npm run test:unit:tutorial:soak:fast` and `npm run test:pwa`, and synchronize all repo docs.
```

### Milestone 6 (`P1` | `~0.8B--1.8B` tokens) -- On-the-Fly Procedural Generation from Raw `wube/factorio-data`

```text
Implement Capytorio Milestone 6 in lazy chunk `feature-capytorio-lua-vm` (<= 500 KB excluding WASM binary):

1. Embed a sandboxed Lua 5.2 WASM VM executing upstream `wube/factorio-data` (`core`, `base`, `elevated-rails`, `quality`, `space-age`) through Factorio's authentic 3-stage prototype lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`) with shims for `data:extend`, `require`, `defines`, `mods`, `util`, `table.deepcopy`, and `.cfg` locale parsing.
2. Compile normalized `data.raw` prototypes (items, fluids, recipes, entities, tiles, autoplace/noise-expressions, techs, planets, space-connections, asteroids, quality) directly into Capytorio's catalog registry and dynamic mapgen expression evaluator, retaining the 10 offline `public/data/capytorio/*.lua` packs as a fast zero-network fallback.
3. Build a prototype-driven Procedural 3D Mesh & Icon Synthesizer (`CapytorioProceduralAssetSynth.ts`) deriving machine silhouettes, fluidbox ports, heat ports, belt lanes, and SVG slot icons automatically from prototype metadata so any newly patched or modded prototype renders cleanly with zero hand-authored 3D overrides.
4. Verification: Add `CapytorioLuaVmCompiler.test.ts` validating live `data.raw` compilation, zero missing recipes/items, and deterministic procedural `THREE.Box3` footprint conformance.
```

### Milestone 7 (`P1` | `~2.3B--5.2B` tokens) -- Shattered Planet Tutorial / Optimizer Agent (Factorio-Mod-Portable)

```text
Implement Capytorio Milestone 7 across modular lazy stage tutorial chunks (`feature-capytorio-tutorial-*`, each <= 500 KB), keeping all planners, stamps, DAG solvers, routers, and zone-spacing modules strictly pure (zero Three.js/DOM) and faithful to Factorio 2.1.26 entity/recipe/fluid/trigger semantics so every tutorial remains portable to an original Factorio mod:

1. Intelligent End-to-End Tutorial & Factory-Optimizer Agent:
   - Compose modular stage planners on `CapytorioRecipeDagSolver.ts`, `CapytorioTutorialStampEngine.ts`, `CapytorioTutorialZonePlanner.ts`, and `CapytorioTutorialRouters.ts` covering:
     (a) Purple/Yellow Science & Construction Bots (building on shipped Stage 3 Oil/Blue Science + in-place Lab/Wing scaling);
     (b) Rail Outposts & Nuclear Power (480 MW 2x2 Reactor + Heat Pipe routing via `routeHeatPipePath`);
     (c) First Rocket Silo & Space Platform orbital science;
     (d) Vulcanus Foundry & Big Drill bootstrap, Fulgora Scrap Recycling & Lightning Accumulators, Gleba Spoilage-Safe Biochamber Loops, Aquilo Heat-Wrapped Freezing Defense & Fusion, and Promethium / Shattered Planet ship.
   - Surface live factory bottleneck diagnosis (`auditFactoryBottlenecks`) in the Director Bar so the agent can inspect any player factory, explain bottlenecks in plain English, and automatically apply targeted upgrades on request.
2. Verification: Per-stage multi-seed coexistence soak tests (`100`--`1000` seeds) via `scripts/soak-capytorio-tutorials.mjs`.
```

### Milestone 8 (`P2` | `~0.8B--1.9B` tokens) -- Original Factorio Mod (Autonomous Capybara Player), `.zip` Save Bridge & Official-Server Co-op Bridge

```text
Implement Capytorio Milestone 8 using the version-proof Factorio Lua Companion Mod Bridge (avoiding undocumented C++ `level.dat0` binary reverse-engineering and bit-for-bit UDP lockstep CRC desync walls):

1. Original Factorio Mod (`capytorio-autonomous-capybara`):
   - Run Capytorio's modular, Factorio-2.1.26-faithful autonomous factory planners inside original Factorio as an autonomous Capybara player capable of designing, spacing (`>= 12` tiles), and building full expandable factories on any map, with an optional mod toggle enabling the non-lethal Meadow Sausage Dog biter replacement.
2. Factorio `.zip` Save Import/Export Bridge (`CapytorioFactorioSaveBridge.ts` + companion `capytorio-bridge` Factorio Lua mod):
   - Export/import surfaces, entities, tiles, inventories, train schedules, circuit connections, unlocked techs, and map exchange settings via a clean JSON manifest bundled inside Factorio `.zip` saves (version-proof across every Wube patch).
3. Live Official Factorio Server Co-op Client Bridge (`CapytorioMultiplayerBridge.ts` + Cloudflare/Node WebSocket <-> RCON/UDP relay + thin server-side Lua sync mod):
   - Stream live entity/player/chat deltas from an official Factorio headless server to Capytorio 3D browser clients over WebSockets and translate Capytorio player actions (walk, build, mine, rotate, craft, blueprint paste) into authoritative server commands so desktop Factorio players and Capytorio 3D web players play together in the same world with zero desyncs.
   - Also support pure Capytorio <-> Capytorio multiplayer rooms via Cloudflare Durable Objects.
4. Verification: Add `CapytorioSaveAndMultiplayerBridge.test.ts` testing round-trip save JSON translation and live delta-sync protocol framing.
```

> [!NOTE]
> **Why Milestone 8 uses a Lua Mod Bridge instead of raw binary `level.dat0` + zero-mod UDP lockstep**:
> Official Factorio `level.dat0` files are undocumented internal C++ memory dumps that change across minor Wube patches (~`4B--10B+` tokens to reverse-engineer for a single pinned version), and zero-mod Factorio UDP multiplayer requires bit-for-bit C++ lockstep determinism with whole-world CRC checks every tick (~`20B--100B+` tokens with high risk of permanent desyncs). The Lua Mod Bridge delivers real Factorio save round-trips and real co-op on live Factorio servers at ~3% of the token cost and survives every Factorio update.

---

## Shipped & Verified Release Log (Summary)

- **`v1.69.0`--`v1.73.0` (PRs #90--#94, Milestone 4 Complete)**: Shipped all 4 Space Age planets and the Promethium / Shattered Planet endgame in isolated lazy chunks (`feature-capytorio-planet-vulcanus`, `feature-capytorio-planet-fulgora`, `feature-capytorio-planet-gleba`, `feature-capytorio-planet-aquilo`), alongside dynamic zoom-out LOD & 6-tier FPS governor (`v1.72.0`, PR #94): **Vulcanus** (Lava pumping, `5x5` Foundry `+50%` prod, `5x5` Big mining drill `50%` drain, Turbo belts/11-tile undergrounds/splitters, Artillery turret & wagon, 64-segment non-lethal Lava Mega-Sausage-Dogs), **Fulgora** (Heavy oil oceans & elevated rail piers, 12-output `shared_probability` Scrap recycling, nocturnal lightning storms + Rod/Collector Accumulator harvesting, `4x4` Electromagnetic plant, Tesla turret, Mech armor jetpack hover), **Gleba** (`Agricultural tower` orchard planting & soil overlays, `Biochamber` nutrient burning, real-time Quality-scaled Spoilage & egg hatching, `Captive kennel`, 4-high `Stack inserter`, `Biolab`, `Rocket turret` & Marsh Hounds), and **Aquilo & Shattered Planet Endgame** (2-step Ammonia Ocean `Ice platform`+`Concrete` & 1-step `Foundation`, `< 30 C` freezing & orthogonal `Heat pipe`/`Heating tower` thaw grid, `5x5` `Cryogenic plant`, closed `Fluoroketone` cooling loops, `6x6` `Fusion reactor` + direct-coupled `3x5` `Fusion generator`, `3x5` `Railgun turret`, `Solar System Edge` -> `Shattered Planet` Promethium asteroid harvesting, Space Age Victory Banner, infinite Research Productivity, plus surface-switch power-wire reset, lazy Vulcanus orbital globe styling, and 102-tile worldgen inspection fixes), bringing the live catalog to `108` placeables, `244` recipes, `68` technologies, `81` `THREE.Box3`-verified 3D models, and `35` deterministic unit suites (`CapytorioPlanetsWave1.test.ts` + `CapytorioPlanetsWave2.test.ts`).
- **`v1.61.0` (Milestone 3 Complete)**: Lazy `feature-capytorio-space` (`31.49 kB`) + standalone `CapytorioRemoteViewBar.tsx` (`4.88 kB`) decoupled behind type-only `CapytorioSpaceContracts.ts`: authentic Space Age `9x9` Rocket silo (`50` Rocket parts, `1,000 kg` payload weight cap from `items.lua`, auto-fulfill requests, Space platform starter pack founding), `8x8` Cargo landing pad + orthogonally chained BFS `4x4` Cargo bays (`+20` slots, `+2` drop-pod hatches) & directional `4x5`/`5x4` Unloading bays + automated orbital drop-pods, zero-gravity Space Platforms with conductive `space_platform_foundation` decks, `8x8` Space platform hub, `3x3` Asteroid collectors harvesting zero-alloc SoA asteroid chunks, `2x3` Crushers, `surface_conditions` orbital white science, daisy-chainable dual-propellant `4x5` Thrusters (`Thruster fuel` + `Thruster oxidizer`) with continuous `60%`--`600%` solar scaling, pooled 3D CapySol orbital platform markers, all 6 Factorio 2.1 `research_trigger` tech types, Instant Remote View (`M`), `60` dedicated 3D models (`87` live placeables, `183` live recipes, `52` live techs), backward-compatible `v7` multi-surface universe saves, and `CapytorioSpaceAndRemoteView.test.ts` (`31` unit suites).
- **`v1.60.0`--`v1.60.1` (Milestone 2 Complete)**: Unified lazy `feature-capytorio-rails` (`145.98 kB`) and `feature-capytorio-dogs` (`67.10 kB`) with `QuadrupedGaitSolver.ts` pinned in `capy-shared-core`, `version: 7` factory save schema (persisting `rails`, `railGhosts`, `vehicles`, `fallenTrees`, `sausageDogs`), `CapytorioTrainInspectorModal` with Factorio 2.0 Train Groups/Interrupts & 1-tap Quick Presets, playful non-lethal train-hero boop-hop, explicit `Drive` / `[Enter]` boarding & dual auto-target/manual firing for Car/Tank/8-leg IK Spidertron, full non-lethal Sausage Dog factory raids (pollution-scaled `Small`--`Behemoth` waves, belt jamming, underground tunnel suction & `2x1` splitter squeeze-through, Walls/Gates/Gun/Laser/Flamethrower turret counterplay, on-foot Boop/Shoo, `isProtectedRecovery`, Free Build `Spawn Raid`), `53`-model `THREE.Box3` footprint guard (`80` live placeables), `30` deterministic unit suites (`16` Capytorio, adding `CapytorioSausageDogs.test.ts`), and full `390px` mobile Playwright 3D E2E Section 14H.
- **`v1.56.0`--`v1.59.0` (PRs #60, #63, #67, #69, #70)**: Shipped Milestone 2A 16-direction & elevated railways, Smart Rail Dragging with 3-sleeper translucent hover/drag/blueprint ghosts & world-origin alignment, strict 3D solid-body collisions across Capybara/Sausage Dogs/Kennels/trees, smooth C1 cubic Hermite continuous tubular Sausage Dog rendering, oil-only `2x3` Flamethrower turret rear passthrough pipes, Factorio Map Exchange `peaceful_mode` / `enemy-base` controls, and live Milestone 2 combat recipes (`29` unit suites).
- **`v1.55.0` (PR #66, Tutorial Planner Core Refactor -- Phase 1)**: Extracted [`CapytorioTutorialSpatialCore.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialSpatialCore.ts) and [`CapytorioTutorialRouters.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialRouters.ts) (removing `1,300+` duplicated lines from Starter and Coal Power planners while adding thermal `routeHeatPipePath`), introduced declarative [`CapytorioTutorialStampEngine.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialStampEngine.ts) and data-driven [`CapytorioRecipeDagSolver.ts`](../../src/capygame/capytorio/tutorial/CapytorioRecipeDagSolver.ts) (exact multi-stage ratio solver + live factory bottleneck auditor) inside lazy `feature-capytorio-tutorial`, and added `CapytorioTutorialPlannerCore.test.ts` (`28` unit suites).
- **`v1.51.0`--`v1.54.2` (PRs #55, #59, #61, #62, #64, #65)**: Made version (`vX.Y.Z`) and release-channel (`PR #N`/`BETA`) badges clickable across Capypedia with lazy-loaded Project Docs/Changelog (`CapypediaDocView.tsx`) and an in-game PR Preview & Human Testing guide (`CapypediaPrPreviewView.tsx`), turned chopped Capytorio trees into persistent rolling orange-dropping logs and launched Capybara-scaled non-lethal Nauvis Meadow Sausage Dogs + wild Kennels (`feature-capytorio-dogs`, `CapytorioFallenTreesAndDogs.test.ts`, live Peaceful toggle), and shipped privacy-first Cloudflare Workers Analytics Engine + default cookieless GA4 (Consent Mode v2) gameplay diagnostics with an **Anonymous Analytics** opt-out toggle and `npm run analytics:report` (`27` unit suites).
- **`v1.50.0`--`v1.50.2` (PRs #53, #56, #57)**: Expanded Capytorio WASM mapgen to all 5 Space Age planets (`nauvis`, `vulcanus`, `gleba`, `fulgora`, `aquilo`, isolating `spaceAgeNoiseData.js` in lazy `feature-capytorio-mapgen-data`) with live orbiting 3D worlds in CapySol, 3-phase interplanetary UFO transfers & pressure-scaled re-entry, **Planets (5)** World Gen tab & **Planet · Orbit** HUD shortcut, docked desktop top-left tutorial autopilot window with compact speed dropdown, and `capyboop.com` SEO metadata (`robots.txt`, `sitemap.xml`, Open Graph/Twitter cards, JSON-LD, canonical links, `verify:playstore` crawler checks) (`25` unit suites).
- **`v1.49.0`--`v1.49.2` (PRs #49, #52, #54)**: Redesigned Iron and Copper starter mining/smelting into expandable straight-line counter-flow columns with in-place re-run expansion & Stone/Hub adoption, continuous running-speed straight belt laying, autopilot belt-stall fix, and automated `CHANGELOG.md` commit-link remapping on clean-room mirror publish (`25` unit suites).
- **`v1.40.0`--`v1.48.2` (PRs #34--#48)**: Thermal Heat Network & Nuclear Power, 5-tier Quality/Modules/Beacons/Recycler, Circuits/Combinators, Roboport Bots & Planners, Free Build Mode, Biomechanical Capybara IK & 3D Anatomy Explorer (`feature-capy-anatomy`), multi-tier tutorial power routing + parallel Rule-of-Three soak (`1,000/1,000`), Move-to-Ghost, UI/Text Scale sliders, smart underground pipe dragging & fluid-network highlights, one-sided flippable `Burner mining drill` (`44` dedicated 3D models), scalable midpoint Coal Power tutorial, and pinned `wube/factorio-data` `2.1.26` Capypedia links.
- **`v1.31.1`--`v1.39.0`**: Connected Electric Network, Segment Fluids, 10 lazy `public/data/capytorio/*.lua` packs (`sw.js` `v3`), Capypedia 2.0, multi-surface spine, `v6` IDB-overflow saves, WASM SIMD orbital terrain worker, multi-tab save conflict guard (`capy_game_save_meta_v1`), PolyForm Noncommercial 1.0.0 + CC BY-NC-SA 4.0 licensing, anonymous Cloudflare Worker feedback relay, and Coal Power / Starter autopilot tutorials.
