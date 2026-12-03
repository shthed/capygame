# CapyGame & Capytorio -- Working AI Studio Implementation Plan

**Current Verified Release Baseline**: `v1.55.0` (`f83a999`, PR #66 merged on `main`, `appVersionCode: 271`, `28` unit suites) | **Repo**: `shthed/capygame` (public mirror `capyboop/capygame` -- `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0`, `has_issues: true`) | **Live**: [capyboop.com](https://capyboop.com/) | **Beta / Previews**: [shthed.github.io/capygame/beta/](https://shthed.github.io/capygame/beta/)

> [!NOTE]
> All remaining milestones below are synchronized with [`TODO.md`](../../TODO.md). PRs prepared here use `gh workflow run open-pr.yml` as `github-actions[bot]` with version-free titles, a clickable top **Live Preview** link (`/capygame/pull/<N>/`), clickable links to all modified files, a `## Human Testing` section, and explicit Owner merge approval.
> **Hard CI Guardrails**: Every non-vendor chunk strictly `<= 500 kB` (keep all new milestone orchestrators lazily split behind dynamic `import()`), zero cold-boot preloads of `vendor-three` / `feature-capytorio*`, zero per-frame allocations in hot paths, green `lint`, `test:unit`, `build:vite`, `verify:playstore`, and `rebrand-persona.mjs --dry-run`.
> **Chunk Headroom (`<= 500 kB` CI Gate at `v1.55.0`)**: `PlayStyleManager` = **`349.74 kB`**, `capytorioTerrain.worker` = **`345.25 kB`**, `feature-capytorio-sim` = **`332.62 kB`**, `feature-capytorio-tutorial` = **`295.62 kB`**, `capy-shared-core` = **`235.28 kB`**, `capy-world-renderer` = **`228.08 kB`**, `feature-capytorio-3d` = **`214.71 kB`**, `feature-capytorio-mapgen-data` = **`200.00 kB`**, `feature-capytorio-pedia` = **`161.69 kB`**, `feature-universe` = **`158.19 kB`**, `feature-capytorio-hud` = **`143.79 kB`**, `feature-capytorio-mapgen` = **`131.35 kB`**, `feature-capytorio-controller` = **`87.30 kB`**, `feature-capytorio-catalog` = **`86.47 kB`**, `feature-capytorio-dogs` = **`28.22 kB`**, `feature-capy-anatomy` = **`27.10 kB`**, `feature-capytorio-circuits-bots` = **`23.09 kB`**, `feature-capytorio-thermal-quality` = **`11.68 kB`**.
> **Active In-Flight External PRs (Coordinate Before Overlapping)**: PR #60 (`feat/capytorio-milestone-2a-railways-and-vehicles`: Milestone 2A 16-direction & elevated railways, Smart Rail Planner, trains & drivable vehicles), PR #63 (`feat/capytorio-milestone-2-rails-vehicles-sausage-dogs`, Draft: combined Milestone 2 rails/vehicles/sausage dogs), and PR #67 (`feat/capytorio-strict-body-collisions`: strict 3D solid-body collisions for Sausage Dogs, Capybara, Kennels & trees).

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

1. **Tutorial Planner Core Refactor — Phase 2 (`P1` | Phase 1 Shipped in PR #66)**: Migrate Starter, Coal Power, and upcoming stage tutorials onto reusable `TutorialStampSpec` templates, a unified stage runner base, and an optional **Optimize Factory** bottleneck advisor backed by `auditFactoryBottlenecks()` inside lazy `feature-capytorio-tutorial`.
2. **Milestone 2A (`P1` | Active in PR #60 / Draft PR #63)**: 16-Direction & Elevated Railways, Smart Rail Planner, Signals, Trains/Interrupts & Drivable Vehicles (`Car`, `Tank`, `Spidertron`) (`feature-capytorio-rails`).
3. **Milestone 2B (`P1` | Core Meadow Dogs Shipped in PRs #62 & #65)**: Expand `feature-capytorio-dogs` with pollution-scaled waves/evolution, belt jamming, tunnel/splitter suction & full turret counterplay (coordinate with open PR #67 & Draft PR #63).
4. **Milestone 3 (`P1`)**: `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Instant Remote View (`M`) (`feature-capytorio-space`; builds directly on PR #53's shipped 5-planet orbits & interplanetary UFO flight).
5. **Milestone 4 (`P1`)**: Space Age Planets Gameplay -- Wave 1 (Vulcanus, Fulgora) + Wave 2 (Gleba Spoilage/Stack Inserters/Biolab, Aquilo Freezing/Fusion & Deep-Space Promethium / Shattered Planet Endgame) (`feature-capytorio-planet-*`; builds directly on PR #53's shipped 5-planet WASM terrain mapgen).
6. **Milestone 5 (`P1`)**: Interactive Visual DAG Tech Tree, 7-Slot Research Queue, `5s`--`1h` Power/Production Graphs & Full Desktop/Mobile E2E (`feature-capytorio-dag-graphs`).
7. **Milestone 6 (`P1` — Procedural `wube/factorio-data` Runtime)**: Embedded Lua 5.2 WASM VM executing upstream `wube/factorio-data` 3-stage lifecycle (`data.lua` -> `data-updates.lua` -> `data-final-fixes.lua`), dynamic noise-expression mapgen compilation, and prototype-driven procedural 3D mesh & icon synthesis (`feature-capytorio-lua-vm`).
8. **Milestone 7 (`P1` — Blueprint 2.0 Parity & Intelligent End-to-End Tutorial/Optimizer Agent)**: Full Factorio 2.0 blueprint string import/export (rails, elevated rails, space platforms, parameterized blueprints, 2.0 combinators, train schedules/interrupts, quality tags) + composable guided-tour & factory-optimizer autopilot covering Oil -> Science -> Bots -> Trains -> Nuclear -> Space Platforms -> Vulcanus/Fulgora/Gleba/Aquilo -> Shattered Planet (`feature-capytorio-tutorial-*`).
9. **Milestone 8 (`P2` — Factorio Save & Official-Server Interoperability Bridge)**: Thin companion Factorio Lua mod bridge for version-proof `.zip` save import/export + RCON/WebSocket live co-op bridge to official Factorio headless servers (avoiding brittle closed-source C++ `level.dat0` binary dumps and bit-for-bit lockstep UDP CRC desync walls), plus P2 polish (Home Landing Pad `(0, 0)` overwrite protection & `CapySettingsModal` keyboard tab focus / `?mode=` shortcuts).

---

## Remaining Milestone Execution Prompts

### Tutorial Planner Core Refactor -- Phase 2 (Declarative Stage Migration & Optimizer Director)

```text
Build on the shared tutorial planner core (`CapytorioTutorialSpatialCore.ts`, `CapytorioTutorialRouters.ts`, `CapytorioTutorialStampEngine.ts`, `CapytorioRecipeDagSolver.ts`) inside `feature-capytorio-tutorial`:

1. Extract reusable declarative `TutorialStampSpec` templates (Counter-Flow Electric Smelter Stack, Direct-Insertion Copper/Stone Outpost, Expandable 1:2:4 Coal Power Head & Column, Starter Mall Hub) and wire an optional "Optimize Factory" mode into `CapytorioTutorialDirectorBar.tsx` backed by `auditFactoryBottlenecks()`.
2. Add a unified stage runner base (`CapytorioTutorialStageRunner.ts`) sharing walking, belt/pipe/heat-pipe dragging, pole relays, pocket crafting, undo snapshots, and travel-zoom pacing across Starter, Coal Power, and all upcoming stage tutorials (Oil, Nuclear, Space Platform, Planets).
3. Verify zero regressions across `npm run test:unit:capytorio` and `npm run test:unit:tutorial:soak:fast` (100-seed parallel soak).
```

### Milestone 2A (`P1` | `~0.25B--0.5B` tokens) -- 16-Direction & Elevated Railways, Smart Rail Planner, Signals, Trains & Drivable Vehicles

```text
Finish and merge Capytorio Milestone 2A (open PR #60 / Draft PR #63), splitting runtime code into lazy chunk `feature-capytorio-rails` (<= 500 KB) while keeping `PlayStyleManager` and `feature-capytorio-sim` well below the 500 KB CI gate:

1. 16-Direction & Elevated Rail Graph + Smart Rail Planner (`CapytorioRailNetwork.ts`, `CapytorioRailRenderer.ts`):
   - Support 16-direction ground and elevated rail graphs (`Rail`, `Rail ramp` 4x16, `Rail support` 4x4, `Train stop`, `Rail signal`, `Rail chain signal`) with automatic block partitioning and deadlock-safe chain-signal reservation.
   - Build Factorio 2.0 click-to-click / drag-to-path Smart Rail Planner with automatic ramp/support insertion over obstacles/water when Elevated Rails is unlocked, plus a quick Ground/Elevated layer toggle for desktop and 390px mobile.
2. Locomotives, Wagons & Train Schedules:
   - Implement `Locomotive` (MJ/MW chemical fuel), `Cargo wagon`, `Fluid wagon` (50,000 fluid + station pump docking), and Factorio 2.0 Train Groups & Interrupts (fuel-low, wildcard station dispatch, circuit wait conditions).
3. Drivable Vehicles & 8-Leg Spidertron:
   - Implement drivable `Car`, `Tank` (equipment grid + shell/flamethrower), and 8-leg IK `Spidertron` (steps over belts/buildings/pipes + remote control + personal roboport) with smooth embark/disembark and desktop + mobile virtual-stick controls.
4. Verification: Add `CapytorioRailwaysAndVehicles.test.ts` (including v6 save round-trips), run `npm run lint`, `npm run test:unit`, `npm run test:unit:tutorial:soak:fast`, `npm run build:vite`, `npm run verify:playstore`, `npm run test:game`, and `node scripts/rebrand-persona.mjs --dry-run`.
```

### Milestone 2B (`P1` | `~0.15B--0.3B` tokens) -- Non-Lethal Sausage Dogs Expansion: Pollution Waves, Belt Jamming, Tunnel/Splitter Suction & Full Turret Counterplay

```text
Expand Capytorio Milestone 2B on top of main's shipped `feature-capytorio-dogs` Meadow Sausage Dogs foundation (PRs #62, #65, keeping `feature-capytorio-dogs` <= 500 KB and reusing `QuadrupedGaitSolver.ts` in `capy-shared-core`):

1. Pollution-Scaled Waves & Evolution (`CapytorioSausageDogSystem.ts`, `CapytorioTurretCombatMath.ts`):
   - Scale Kennel raid waves and Small/Medium/Big/Behemoth tiers by factory activity/pollution while preserving the starter safe radius and live "Peaceful Sausage Dogs" toggle.
2. Belt Jamming, Playful Tunnel/Splitter Suction & Full Turret Counterplay (`CapytorioSausageDogRenderer.ts`):
   - Extend articulated PBD Sausage Dogs to steal belt items visibly via shared `itemInstancedByShape`, physically jam belts (`beltJamTiles`), playfully travel underground through `Underground belt` hoods and squeeze through `Splitter` chutes, and shrink cleanly under `Gun`/`Laser`/`Flamethrower` turret fire (with `Wall`/`Gate`/`Radar` support) while popping 100% of stolen items back onto dry ground (`isProtectedRecovery`) before retreating to their Kennel at 1 segment.
3. Verification: Expand `CapytorioFallenTreesAndDogs.test.ts` (or companion `CapytorioSausageDogs.test.ts`), run `npm run lint`, `npm run test:unit`, `npm run test:unit:tutorial:soak:fast`, `npm run build:vite`, `npm run verify:playstore`, `npm run test:game`, and `node scripts/rebrand-persona.mjs --dry-run`.
```

### Milestone 3 (`P1` | `~0.3B--0.6B` tokens) -- `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Remote View

```text
Implement Capytorio Milestone 3 in lazy chunk `feature-capytorio-space` (<= 500 KB), building directly on PR #53's shipped 5-planet WASM terrain worker, CapySol 3D planetary orbits, and interplanetary UFO orbital flight without duplication:

1. Upgrade `Rocket silo` to authentic Space Age 9x9 footprint (50 `Rocket part`s per launch, 1,000 kg payload weight from `items.lua`, automatic orbital request fulfillment), plus `Cargo landing pad` (8x8), `Cargo bay` (4x4), and `Landing pad unloading bay` (4x5 / 5x4).
2. Create `CapytorioSpacePlatformEngine.ts`: `Space platform starter pack` creating `space_platform_*` surfaces in `CapytorioUniverseManager.ts` (`gravity = 0`, foundation tiles, hub, `Asteroid collector`, `Crusher` crafting 5 `Space science pack`, `Thruster` burning fuel + oxidizer, interplanetary velocity & asteroid encounters).
3. Wire Factorio 2.1 `research_trigger` progression (`mine-entity`, `craft-item`, `build-entity`, `capture-spawner`, `create-space-platform`) into `CapytorioFactoryEngine.ts`, HUD research banner, and unlock toasts.
4. Bind active Space Platforms alongside the live 5 CapySol planetary orbits in `SeamlessUniverseSimulator.ts` + `PlayStyleManager.ts`, add instant Remote View (`M`) via `CapytorioRemoteViewBar.tsx` (unlocking planets after discovery tech + first visit, keeping UFO shuttle personal pocket flights), and add surface-scoped planetary worker caching.
5. Verification: Add `CapytorioSpaceAndRemoteView.test.ts` and pass full unit, `verify:playstore`, `test:game`, `test:pwa`, and mirror dry-run checks.
```

### Milestone 4 (`P1` | `~0.4B--0.9B` tokens) -- Space Age Planets Gameplay (Vulcanus, Fulgora, Gleba, Aquilo) & Promethium Endgame

```text
Implement Capytorio Milestone 4 with dynamically imported per-planet chunks (`feature-capytorio-planet-vulcanus`, `feature-capytorio-planet-fulgora`, `feature-capytorio-planet-gleba`, `feature-capytorio-planet-aquilo`, each <= 500 KB), building directly on PR #53's shipped 5-planet WASM terrain/resource mapgen:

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
3. Expand `scripts/test-capygame.mjs` (desktop + 390px mobile E2E), run `npm run test:unit:tutorial:soak:fast` and `npm run test:pwa`, and synchronize all repo docs.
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

- **`v1.55.0` (PR #66, Tutorial Planner Core Refactor — Phase 1)**: Extracted [`CapytorioTutorialSpatialCore.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialSpatialCore.ts) and [`CapytorioTutorialRouters.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialRouters.ts) (removing `1,300+` duplicated lines from Starter and Coal Power planners while adding thermal `routeHeatPipePath`), introduced declarative [`CapytorioTutorialStampEngine.ts`](../../src/capygame/engine/capytorio/CapytorioTutorialStampEngine.ts) and data-driven [`CapytorioRecipeDagSolver.ts`](../../src/capygame/engine/capytorio/CapytorioRecipeDagSolver.ts) (exact multi-stage ratio solver + live factory bottleneck auditor) inside lazy `feature-capytorio-tutorial`, and added `CapytorioTutorialPlannerCore.test.ts` (`28` unit suites).
- **`v1.51.0`--`v1.54.2` (PRs #55, #59, #61, #62, #64, #65)**: Made version (`vX.Y.Z`) and release-channel (`PR #N`/`BETA`) badges clickable across Capypedia with lazy-loaded Project Docs/Changelog (`CapypediaDocView.tsx`) and an in-game PR Preview & Human Testing guide (`CapypediaPrPreviewView.tsx`), turned chopped Capytorio trees into persistent rolling orange-dropping logs and launched Capybara-scaled non-lethal Nauvis Meadow Sausage Dogs + wild Kennels (`feature-capytorio-dogs`, `CapytorioFallenTreesAndDogs.test.ts`, live Peaceful toggle), and shipped privacy-first Cloudflare Workers Analytics Engine + default cookieless GA4 (Consent Mode v2) gameplay diagnostics with an **Anonymous Analytics** opt-out toggle and `npm run analytics:report` (`27` unit suites).
- **`v1.50.0`--`v1.50.2` (PRs #53, #56, #57)**: Expanded Capytorio WASM mapgen to all 5 Space Age planets (`nauvis`, `vulcanus`, `gleba`, `fulgora`, `aquilo`, isolating `spaceAgeNoiseData.js` in lazy `feature-capytorio-mapgen-data`) with live orbiting 3D worlds in CapySol, 3-phase interplanetary UFO transfers & pressure-scaled re-entry, **Planets (5)** World Gen tab & **Planet · Orbit** HUD shortcut, docked desktop top-left tutorial autopilot window with compact speed dropdown, and `capyboop.com` SEO metadata (`robots.txt`, `sitemap.xml`, Open Graph/Twitter cards, JSON-LD, canonical links, `verify:playstore` crawler checks) (`25` unit suites).
- **`v1.49.0`--`v1.49.2` (PRs #49, #52, #54)**: Redesigned Iron and Copper starter mining/smelting into expandable straight-line counter-flow columns with in-place re-run expansion & Stone/Hub adoption, continuous running-speed straight belt laying, autopilot belt-stall fix, and automated `CHANGELOG.md` commit-link remapping on clean-room mirror publish (`25` unit suites).
- **`v1.40.0`--`v1.48.2` (PRs #34--#48)**: Thermal Heat Network & Nuclear Power, 5-tier Quality/Modules/Beacons/Recycler, Circuits/Combinators, Roboport Bots & Planners, Free Build Mode, Biomechanical Capybara IK & 3D Anatomy Explorer (`feature-capy-anatomy`), multi-tier tutorial power routing + parallel Rule-of-Three soak (`1,000/1,000`), Move-to-Ghost, UI/Text Scale sliders, smart underground pipe dragging & fluid-network highlights, one-sided flippable `Burner mining drill` (`44` dedicated 3D models), scalable midpoint Coal Power tutorial, and pinned `wube/factorio-data` `2.1.26` Capypedia links.
- **`v1.31.1`--`v1.39.0`**: Connected Electric Network, Segment Fluids, 10 lazy `public/data/capytorio/*.lua` packs (`sw.js` `v3`), Capypedia 2.0, multi-surface spine, `v6` IDB-overflow saves, WASM SIMD orbital terrain worker, multi-tab save conflict guard (`capy_game_save_meta_v1`), PolyForm Noncommercial 1.0.0 + CC BY-NC-SA 4.0 licensing, anonymous Cloudflare Worker feedback relay, and Coal Power / Starter autopilot tutorials.
