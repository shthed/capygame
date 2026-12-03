# CapyGame & Capytorio -- Working AI Studio Implementation Plan

**Current Verified Release Baseline**: `v1.55.0` (Tutorial Planner Core Refactor + 5-Planet WASM Mapgen & Interplanetary UFO Flight + Rolling Trees & Nauvis Meadow Sausage Dogs) | **Repo**: `shthed/capygame` (public mirror `capyboop/capygame` -- `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0`, `has_issues: true`) | **Live**: [capyboop.com](https://capyboop.com/) | **Beta / Previews**: [shthed.github.io/capygame/beta/](https://shthed.github.io/capygame/beta/)

> [!NOTE]
> All remaining milestones below are synchronized with [`TODO.md`](../../TODO.md). PRs prepared here use `gh workflow run open-pr.yml` as `github-actions[bot]` with version-free titles, a clickable top **Live Preview** link (`/capygame/pull/<N>/`), and explicit Owner merge approval.
> **Hard CI Guardrails**: Every non-vendor chunk strictly `<= 500 kB`, `PlayStyleManager < 340 kB`, zero cold-boot preloads of `vendor-three` / `feature-capytorio*`, zero per-frame allocations in hot paths, green `lint`, `test:unit`, `build:vite`, `verify:playstore`, and `rebrand-persona.mjs --dry-run`.

---

## Master Execution Plan: Faithful Space Age Tribute to Shattered Planet

This plan structures all remaining Capytorio work from `v1.55.0` through the **Shattered Planet endgame**, **on-the-fly procedural generation from `wube/factorio-data`**, **Factorio 2.0 Blueprint parity**, **Intelligent End-to-End Tutorial & Factory-Optimizer Agent**, and **Factorio Save / Official-Server Bridge**.

### Estimated Remaining Burn & Swarm Sizing (Recommended Complete Build)

- **Total Remaining Effort (Milestones 2--8 with Mod-Bridge Saves & Live Server Bridge)**:
  - **Tokens**: `~5.1B -- 11.4B` total tokens (realistic midpoint `~7.5B`, assuming ~80% agentic prompt caching).
  - **Swarm Calendar Effort**: `~6 -- 11 weeks` (equivalent to `~3 -- 5+` solo engineer-years by hand).
  - **API-Equivalent Cost (Gemini 4 Neon blended `~$2.50--$4.50 / 1M` cached+output tokens)**: `~$13k -- $45k` (midpoint `~$22k`).
  - **Google AI Ultra 20x (`$199.99/mo`) Cash Outlay**: `~$400 -- $1,200` over `2 -- 6` months paced within 5-hour/weekly caps (or `~$600 -- $1,600` with API burst overflow).
- **Swarm Cost-Reduction Rules**:
  - Build all new tutorial stages on [`CapytorioTutorialSpatialCore.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialSpatialCore.ts), [`CapytorioTutorialRouters.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialRouters.ts), [`CapytorioTutorialStampEngine.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialStampEngine.ts), and [`CapytorioRecipeDagSolver.ts`](../../src/capygame/engine/capytorio/CapytorioRecipeDagSolver.ts) instead of authoring monolithic multi-thousand-LOC imperative planners per stage.
  - Keep parallel swarm tasks partitioned by lazy chunk (`feature-capytorio-rails`, `feature-capytorio-space`, `feature-capytorio-planet-*`, `feature-capytorio-lua-vm`) instead of concurrently editing [`CapytorioFactoryEngine.ts`](../../src/capygame/engine/CapytorioFactoryEngine.ts) to preserve prompt cache hits and eliminate rebase loops.
  - Tier models intentionally: reserve Gemini 4 Carbon/Neon for the Lua 5.2 VM/compiler, spatial/DAG solvers, rail/space/spoilage simulation, and multi-seed soak debugging; use Flash/Hydrogen tiers for UI drawers, unit test expansion, doc sync, and read-only research subagents.

---

## Prioritized Execution Order

1. **Tutorial Planner Core Refactor (Phase 1 — Active)**: Extract shared spatial primitives, unified belt/pipe/heat-pipe/hero/pole routers, declarative parametric stamp engine, and data-driven Recipe DAG & Live Factory Bottleneck Auditor inside lazy `feature-capytorio-tutorial`.
2. **Milestone 2 (`P1` — PRs #60 / #63 in flight)**: 16-Direction & Elevated Railways, Smart Rail Planner, Trains/Interrupts, Drivable Vehicles (`Car`, `Tank`, `Spidertron`) & Full Non-Lethal Sausage Dog Raids/Turrets (`feature-capytorio-rails`, `feature-capytorio-dogs`).
3. **Milestone 3 (`P1`)**: `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Instant Remote View (`M`) (`feature-capytorio-space`).
4. **Milestone 4 (`P1`)**: Space Age Planets -- Wave 1 (Vulcanus, Fulgora) + Wave 2 (Gleba Spoilage/Stack Inserters/Biolab, Aquilo Freezing/Fusion & Deep-Space Promethium / Shattered Planet Endgame) (`feature-capytorio-planet-*`).
5. **Milestone 5 (`P1`)**: Interactive Visual DAG Tech Tree, 7-Slot Research Queue, `5s`--`1h` Power/Production Graphs & Full Desktop/Mobile E2E (`feature-capytorio-dag-graphs`).
6. **Milestone 6 (`P1` — Procedural `wube/factorio-data` Runtime)**: Embedded Lua 5.2 WASM VM executing upstream `wube/factorio-data` 3-stage lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`), dynamic noise-expression mapgen compilation, and prototype-driven procedural 3D mesh & icon synthesis (`feature-capytorio-lua-vm`).
7. **Milestone 7 (`P1` — Blueprint 2.0 Parity & Intelligent End-to-End Tutorial/Optimizer Agent)**: Full Factorio 2.0 blueprint string import/export (rails, elevated rails, space platforms, parameterized blueprints, 2.0 combinators, train schedules/interrupts, quality tags) + composable guided-tour & factory-optimizer autopilot covering Oil -> Science -> Bots -> Trains -> Nuclear -> Space Platforms -> Vulcanus/Fulgora/Gleba/Aquilo -> Shattered Planet (`feature-capytorio-tutorial-*`).
8. **Milestone 8 (`P2` — Factorio Save & Official-Server Interoperability Bridge)**: Thin companion Factorio Lua mod bridge for version-proof `.zip` save import/export + RCON/WebSocket live co-op bridge to official Factorio headless servers (avoiding brittle closed-source C++ `level.dat0` binary dumps and bit-for-bit lockstep UDP CRC desync walls).

---

## Remaining Milestone Execution Prompts

### Tutorial Planner Core Refactor -- Phase 2 (Declarative Stage Migration & Optimizer Director)

```text
Build on the shared tutorial planner core (`CapytorioTutorialSpatialCore.ts`, `CapytorioTutorialRouters.ts`, `CapytorioTutorialStampEngine.ts`, `CapytorioRecipeDagSolver.ts`) inside `feature-capytorio-tutorial`:

1. Extract reusable declarative `TutorialStampSpec` templates (Counter-Flow Electric Smelter Stack, Direct-Insertion Copper/Stone Outpost, Expandable 1:2:4 Coal Power Head & Column, Starter Mall Hub) and wire an optional "Optimize Factory" mode into `CapytorioTutorialDirectorBar.tsx` backed by `auditFactoryBottlenecks()`.
2. Add a unified stage runner base (`CapytorioTutorialStageRunner.ts`) sharing walking, belt/pipe/heat-pipe dragging, pole relays, pocket crafting, undo snapshots, and travel-zoom pacing across Starter, Coal Power, and all upcoming stage tutorials (Oil, Nuclear, Space Platform, Planets).
3. Verify zero regressions across `npm run test:unit:capytorio` and `npm run test:unit:tutorial:soak:fast` (100-seed parallel soak).
```

### Milestone 2 (`P1` | `~0.4B--0.8B` tokens) -- Railways, Elevated Rails, Vehicles & Non-Lethal Sausage Dogs

```text
Finish and merge Capytorio Milestone 2 (open PRs #60 / #63), splitting runtime code into lazy `feature-capytorio-rails` and `feature-capytorio-dogs` chunks (each <= 500 KB) and pinning `QuadrupedGaitSolver.ts` in `capy-shared-core`:

1. 16-Direction & Elevated Railways + Smart Rail Planner (`CapytorioRailNetwork.ts`, `CapytorioRailRenderer.ts`):
   - Support 16-direction ground and elevated rail graphs (`Rail`, `Rail ramp` 4x16, `Rail support` 4x4, `Train stop`, `Rail signal`, `Rail chain signal`) with automatic block partitioning and deadlock-safe chain-signal reservation.
   - Build Factorio 2.0 click-to-click / drag-to-path Smart Rail Planner with automatic ramp/support insertion over obstacles/water when Elevated Rails is unlocked, plus a quick Ground/Elevated layer toggle for desktop and 390px mobile.
   - Implement `Locomotive` (MJ/MW chemical fuel), `Cargo wagon`, `Fluid wagon` (50,000 fluid + station pump docking), and Factorio 2.0 Train Groups & Interrupts (fuel-low, wildcard station dispatch, circuit wait conditions).
   - Implement drivable `Car`, `Tank` (equipment grid + shell/flamethrower), and 8-leg IK `Spidertron` (steps over belts/buildings/pipes + remote control + personal roboport) with desktop + mobile virtual-stick controls.

2. Non-Lethal Sausage Dogs & Turret Counterplay (`CapytorioSausageDogSystem.ts`, `CapytorioTurretCombatMath.ts`, `CapytorioSausageDogRenderer.ts`):
   - Expand procedural Kennels outside a safe starter radius with activity/pollution-scaled waves and Small/Medium/Big/Behemoth tiers, belt jamming, underground tunnel & splitter suction, and `Gun`/`Laser`/`Flamethrower` turret counterplay popping 100% of stolen items onto dry ground (`isProtectedRecovery`) while respecting the live "Peaceful Sausage Dogs" toggle.

3. Verification: Add `CapytorioRailwaysAndVehicles.test.ts` and `CapytorioSausageDogs.test.ts`, pass `lint`, `test:unit`, `test:unit:tutorial:soak`, `build:vite`, `verify:playstore`, `test:game`, and `rebrand-persona.mjs --dry-run`.
```

### Milestone 3 (`P1` | `~0.3B--0.6B` tokens) -- `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Remote View

```text
Implement Capytorio Milestone 3 in lazy chunk `feature-capytorio-space` (<= 500 KB) and parameterized `capytorioTerrain.worker.ts`:

1. Upgrade `Rocket silo` to authentic Space Age 9x9 footprint (50 `Rocket part`s per launch, 1,000 kg payload weight from `items.lua`, automatic orbital request fulfillment), plus `Cargo landing pad` (8x8), `Cargo bay` (4x4), and `Landing pad unloading bay` (4x5 / 5x4).
2. Create `CapytorioSpacePlatformEngine.ts`: `Space platform starter pack` creating `space_platform_*` surfaces in `CapytorioUniverseManager.ts` (`gravity = 0`, foundation tiles, hub, `Asteroid collector`, `Crusher` crafting 5 `Space science pack`, `Thruster` burning fuel + oxidizer, interplanetary velocity & asteroid encounters).
3. Wire Factorio 2.1 `research_trigger` progression (`mine-entity`, `craft-item`, `build-entity`, `capture-spawner`, `create-space-platform`) into `CapytorioFactoryEngine.ts`, HUD research banner, and unlock toasts.
4. Add instant Remote View (`M`) via `CapytorioRemoteViewBar.tsx` (unlocking planets after discovery tech + first visit, keeping UFO shuttle personal pocket flights) and surface-scoped planetary worker caching.
5. Verification: Add `CapytorioSpaceAndRemoteView.test.ts` and pass full unit, `verify:playstore`, `test:game`, `test:pwa`, and mirror dry-run checks.
```

### Milestone 4 (`P1` | `~0.4B--0.9B` tokens) -- Space Age Planets (Vulcanus, Fulgora, Gleba, Aquilo) & Promethium Endgame

```text
Implement Capytorio Milestone 4 with dynamically imported per-planet chunks (`feature-capytorio-planet-vulcanus`, `feature-capytorio-planet-fulgora`, `feature-capytorio-planet-gleba`, `feature-capytorio-planet-aquilo`, each <= 500 KB):

1. Vulcanus: `Foundry` (5x5, +50% prod, molten iron/copper casting), `Big mining drill` (5x5, 50% drain), `Turbo` belts/underground(11)/splitters, `Artillery turret`/`wagon`, `Calcite`/`Tungsten ore`/`Sulfuric acid` geyser extraction, and 64-segment non-lethal Lava Mega-Sausage-Dogs.
2. Fulgora: Elevated plateaus over `Heavy oil` oceans (bridged by Elevated Rails), `Scrap` vaults + 12-output `scrap-recycling` (`shared_probability`), nocturnal lightning storms + `Lightning rod`/`collector`, `Electromagnetic plant` (4x4, +50% prod), `Tesla turret`, `Mech armor` hover-jetpack, and `enemyFaction: null`.
3. Gleba: `Yumako` & `Jellynut` harvesting via `Agricultural tower`, `Biochamber` (3x3, +50% prod, nutrient fuel), real-time Spoilage (`spoil_ticks` +30%/Quality level, rotting into `Spoilage` or hatching `biter_egg`s), `Captive kennel` fed `Bioflux`, `Stack inserter` (4-high belt stacking up to 240 items/s), `Biolab` (5x5, 2x speed, 50% pack drain), and non-lethal Marsh / Pentapod Hounds.
4. Aquilo & Shattered Planet Endgame: Ammonia oceans (`Ice platform` + `Concrete`/`Foundation`), `< 30 C` entity freezing & `Heat pipe`/`Heating tower` thaw grid (pinned `entities.lua` heating kW), `Cryogenic plant` (5x5, 8 module slots), `Fluoroketone` hot/cold loops, `Fusion reactor` (10 MW draw + direct-coupled `Fusion generator`), `Railgun turret`, and `Solar System Edge` -> `Shattered Planet` `Promethium science pack` endgame.
5. Verification: Add `CapytorioPlanetsWave1.test.ts` and `CapytorioPlanetsWave2.test.ts` covering all 4 planets and `v6` multi-surface save round-trips.
```

### Milestone 5 (`P1` | `~0.15B--0.3B` tokens) -- Visual DAG Tech Tree, 7-Slot Queue, Power/Production Graphs & Full E2E

```text
Implement Capytorio Milestone 5 in lazy chunk `feature-capytorio-dag-graphs` (<= 500 KB):

1. `CapytorioTechTreeDag.tsx`: interactive pan/zoom topological DAG tech tree across all Base + Space Age technologies with prerequisite edges, `research_trigger` badges, planet colors, search filter, and Factorio 2.0 7-slot Research Queue persisted in `v6` save.
2. `CapytorioStatsHistory.ts` & `CapytorioGraphsModal.tsx`: zero-allocation `Float32Array` ring buffers across 5s, 1m, 10m, and 1h windows rendering per-surface MW Production/Consumption and Items/min + Fluids/min graphs.
3. Expand `scripts/test-capygame.mjs` (desktop + 390px mobile E2E) and synchronize all repo docs.
```

### Milestone 6 (`P1` | `~0.8B--1.8B` tokens) -- On-the-Fly Procedural Generation from Raw `wube/factorio-data`

```text
Implement Capytorio Milestone 6 in lazy chunk `feature-capytorio-lua-vm` (<= 500 KB excluding WASM binary):

1. Embed a sandboxed Lua 5.2 WASM VM executing upstream `wube/factorio-data` (`core`, `base`, `elevated-rails`, `quality`, `space-age`) through Factorio's authentic 3-stage prototype lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`) with shims for `data:extend`, `require`, `defines`, `mods`, `util`, `table.deepcopy`, and `.cfg` locale parsing.
2. Compile normalized `data.raw` prototypes (items, fluids, recipes, entities, tiles, autoplace/noise-expressions, techs, planets, space-connections, asteroids, quality) directly into Capytorio's catalog registry and dynamic mapgen expression evaluator, retaining the 10 offline `public/data/capytorio/*.lua` packs as a fast zero-network fallback.
3. Build a prototype-driven Procedural 3D Mesh & Icon Synthesizer (`CapytorioProceduralAssetSynth.ts`) deriving machine silhouettes, fluidbox ports, heat ports, belt lanes, and SVG slot icons automatically from prototype metadata so any newly patched or modded prototype renders cleanly with zero hand-authored 3D overrides.
4. Verification: Add `CapytorioLuaVmCompiler.test.ts` validating live `data.raw` compilation, zero missing recipes/items, and deterministic procedural `THREE.Box3` footprint conformance.
```

### Milestone 7 (`P1` | `~2.3B--5.2B` tokens) -- Factorio 2.0 Blueprint Parity & Shattered Planet Tutorial / Optimizer Agent

```text
Implement Capytorio Milestone 7 across `FactorioBlueprintCodec.ts` and modular lazy stage tutorial chunks (`feature-capytorio-tutorial-*`, each <= 500 KB):

1. Full Factorio 2.0 Blueprint Import/Export Parity: support Blueprint Books, 16-dir & elevated rails, ramps/supports, Space Platform tiles/hubs, parameterized blueprints, 2.0 multi-condition decider/selector combinators, train schedules & interrupts, logistic request sections, modules, quality tags, and tile grids with lossless round-trip tests.
2. Intelligent End-to-End Tutorial & Factory-Optimizer Agent:
   - Compose modular stage planners on `CapytorioRecipeDagSolver.ts`, `CapytorioTutorialStampEngine.ts`, and `CapytorioTutorialRouters.ts` covering:
     (a) Oil Processing, Blue/Purple/Yellow Science & Construction Bots;
     (b) Rail Outposts & Nuclear Power (480 MW 2x2 Reactor + Heat Pipe routing via `routeHeatPipePath`);
     (c) First Rocket Silo & Space Platform orbital science;
     (d) Vulcanus Foundry & Big Drill bootstrap, Fulgora Scrap Recycling & Lightning Accumulators, Gleba Spoilage-Safe Biochamber Loops, Aquilo Heat-Wrapped Freezing Defense & Fusion, and Promethium / Shattered Planet ship.
   - Surface live factory bottleneck diagnosis (`auditFactoryBottlenecks`) in the Director Bar so the agent can inspect any player factory, explain bottlenecks in plain English, and automatically apply targeted upgrades on request.
3. Verification: Add `FactorioBlueprint20Parity.test.ts` and per-stage multi-seed soak tests (`100`--`1000` seeds).
```

### Milestone 8 (`P2` | `~0.8B--1.9B` tokens) -- Factorio `.zip` Save Bridge & Official-Server Co-op Bridge

```text
Implement Capytorio Milestone 8 using the version-proof Factorio Lua Companion Mod Bridge (avoiding undocumented C++ `level.dat0` binary reverse-engineering and bit-for-bit UDP lockstep CRC desync walls):

1. Factorio `.zip` Save Import/Export Bridge (`CapytorioFactorioSaveBridge.ts` + companion `capytorio-bridge` Factorio Lua mod):
   - Export/import surfaces, entities, tiles, inventories, train schedules, circuit connections, unlocked techs, and map exchange settings via a clean JSON manifest bundled inside Factorio `.zip` saves (version-proof across every Wube patch).
2. Live Official Factorio Server Co-op Client Bridge (`CapytorioMultiplayerBridge.ts` + Cloudflare/Node WebSocket <-> RCON/UDP relay + thin server-side Lua sync mod):
   - Stream live entity/player/chat deltas from an official Factorio headless server to Capytorio 3D browser clients over WebSockets and translate Capytorio player actions (walk, build, mine, rotate, craft, blueprint paste) into authoritative server commands so desktop Factorio players and Capytorio 3D web players play together in the same world with zero desyncs.
   - Also support pure Capytorio <-> Capytorio multiplayer rooms via Cloudflare Durable Objects.
3. Verification: Add `CapytorioSaveAndMultiplayerBridge.test.ts` testing round-trip save JSON translation and live delta-sync protocol framing.
```

> [!NOTE]
> **Why Milestone 8 uses a Lua Mod Bridge instead of raw binary `level.dat0` + zero-mod UDP lockstep**:
> Official Factorio `level.dat0` files are undocumented internal C++ memory dumps that change across minor Wube patches (~`4B--10B+` tokens to reverse-engineer for a single pinned version), and zero-mod Factorio UDP multiplayer requires bit-for-bit C++ lockstep determinism with whole-world CRC checks every tick (~`20B--100B+` tokens with high risk of permanent desyncs). The Lua Mod Bridge delivers real Factorio save round-trips and real co-op on live Factorio servers at ~3% of the token cost and survives every Factorio update.

---

## Shipped & Verified Release Log (Summary)

- **`v1.55.0` (Tutorial Planner Core Refactor — Phase 1)**: Extracted [`CapytorioTutorialSpatialCore.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialSpatialCore.ts) and [`CapytorioTutorialRouters.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialRouters.ts) (removing `1,300+` duplicated lines from Starter and Coal Power planners while adding a thermal `routeHeatPipePath` router), plus introduced declarative [`CapytorioTutorialStampEngine.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialStampEngine.ts) and data-driven [`CapytorioRecipeDagSolver.ts`](../../src/capygame/engine/capytorio/CapytorioRecipeDagSolver.ts) (exact multi-stage ratio solver + live factory bottleneck auditor) inside lazy `feature-capytorio-tutorial`.
- **`v1.52.0`--`v1.53.0` (PRs #59--#62)**: Physical rolling chopped trees dropping collectible oranges, playful non-lethal Nauvis Meadow Sausage Dogs & Kennels, clickable version/PR badges & in-game Docs viewer in Capypedia, and PR preview switcher integration.
- **`v1.50.0` (PR #53)**: 5-planet Space Age WASM mapgen (`Nauvis`, `Vulcanus`, `Gleba`, `Fulgora`, `Aquilo`), live orbiting 3D CapySol globes, and full interplanetary UFO flight, orbiting, and landing.
- **`v1.40.0`--`v1.49.2` (PRs #34--#56)**: Thermal Heat Network & Nuclear Power, 5-tier Quality/Modules/Beacons/Recycler, Circuits/Combinators, Roboport Bots & Planners, Free Build Mode, Biomechanical Capybara IK & Anatomy Explorer, expandable counter-flow Starter & self-powering Coal Power tutorials, smart underground pipe dragging, and pinned `wube/factorio-data` `2.1.26` Capypedia links.
- **`v1.33.0`--`v1.39.0` (PRs #26--#33)**: Connected Electric Network, Segment Fluids, 10 lazy `public/data/capytorio/*.lua` packs, Capypedia 2.0, multi-surface spine, `v6` IDB-overflow saves, WASM SIMD orbital terrain worker, and Coal Power / Starter autopilot tutorials.
