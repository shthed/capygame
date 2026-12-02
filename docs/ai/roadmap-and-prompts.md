# CapyGame & Capytorio -- Working AI Studio Implementation Plan

**Current Verified Release Baseline**: `v1.40.0` (PR #34 ready for merge approval on `feat/capytorio-milestone-1-heat-quality-circuits-bots`) | **Repo**: `shthed/capygame` (public mirror `capyboop/capygame` -- `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0`, `has_issues: true`) | **Live**: [capyboop.com](https://capyboop.com/) | **Beta / Previews**: [shthed.github.io/capygame/beta/](https://shthed.github.io/capygame/beta/)

> [!NOTE]
> All remaining milestones below are synchronized with [`TODO.md`](../../TODO.md). PRs prepared here use `gh workflow run open-pr.yml` as `github-actions[bot]` with version-free titles, a clickable top **Live Preview** link (`/capygame/pull/<N>/`), and explicit Owner merge approval.
> **Chunk Headroom (`<= 500 kB` CI Gate at `v1.40.0`)**: `PlayStyleManager` = **`323.97 kB`**, `feature-capytorio-sim` = **`291.33 kB`**, `feature-capytorio-3d` = **`191.71 kB`**, `feature-capytorio-mapgen` = **`189.69 kB`**, `feature-capytorio-tutorial` = **`165.63 kB`**, `feature-capytorio-hud` = **`135.94 kB`**, `feature-capytorio-catalog` = **`81.82 kB`**, `feature-capytorio-controller` = **`78.63 kB`**, `feature-capytorio-pedia` = **`78.17 kB`**, `feature-capytorio-circuits-bots` = **`22.86 kB`**, `feature-capytorio-thermal-quality` = **`11.67 kB`**.

---

## Prioritized Execution Order (Post-PR #34 Merge)

1. **Milestone 2 (`v1.41.0` | Next Up)**: 16-Direction & Elevated Railways, Smart Rail Planner, Drivable Vehicles & Non-Lethal Sausage Dogs (`feature-capytorio-rails`, `feature-capytorio-dogs`).
2. **Milestone 3 (`v1.42.0`)**: `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Dual CapySol 3D Flight + Instant Remote View (`M`) (`feature-capytorio-space`).
3. **Milestone 4 (`v1.43.0`)**: Space Age Planets -- Wave 1 (Vulcanus, Fulgora) + Wave 2 (Gleba, Aquilo & Deep-Space Promethium Endgame) (`feature-capytorio-planet-*`).
4. **Milestone 5 (`v1.44.0`)**: Interactive Visual DAG Tech Tree, 7-Slot Research Queue, `5s`--`1h` Power/Production Graphs, Lazy Stage Tutorials (`Nuclear Power`, `First Rocket & Space Platform`) & Full E2E (`feature-capytorio-dag-graphs`, `feature-capytorio-tutorial-nuclear`, `feature-capytorio-tutorial-space`).
5. **P2 Polish**: Home Landing Pad `(0, 0)` overwrite protection, `CapySettingsModal` keyboard tab focus + manifest mode shortcuts, and Factorio `.zip` save bundle export/import.

---

## Remaining Milestone Execution Prompts

### Milestone 2 (`v1.41.0`) -- Railways, Elevated Rails, Vehicles & Non-Lethal Sausage Dogs

```text
Implement Capytorio Milestone 2 (v1.41.0) on top of main after PR #34 merges, splitting new runtime code into lazy `feature-capytorio-rails` and `feature-capytorio-dogs` chunks (each <= 500 KB) and pinning `QuadrupedGaitSolver.ts` in `capy-shared-core`:

1. 16-Direction & Elevated Railways + Smart Rail Planner (`CapytorioRailNetwork.ts`, `CapytorioRailRenderer.ts`):
   - Support 16-direction ground and elevated rail graphs (`Rail`, `Rail ramp` 4x16, `Rail support` 4x4, `Train stop`, `Rail signal`, `Rail chain signal`) with automatic block partitioning and deadlock-safe chain-signal reservation.
   - Build Factorio 2.0 click-to-click / drag-to-path Smart Rail Planner with automatic ramp/support insertion over obstacles/water when Elevated Rails is unlocked, plus a quick Ground/Elevated layer toggle for desktop and 390px mobile.
   - Implement `Locomotive` (MJ/MW chemical fuel), `Cargo wagon`, `Fluid wagon` (50,000 fluid + station pump docking), and Factorio 2.0 Train Groups & Interrupts (fuel-low, wildcard station dispatch, circuit wait conditions).
   - Implement drivable `Car`, `Tank` (equipment grid + shell/flamethrower), and 8-leg IK `Spidertron` (steps over belts/buildings/pipes + remote control + personal roboport) with desktop + mobile virtual-stick controls.

2. Non-Lethal Sausage Dogs & Turret Counterplay (`CapytorioSausageDogSystem.ts`, `CapytorioTurretCombatMath.ts`, `CapytorioSausageDogRenderer.ts`):
   - Spawn procedural Kennels outside a safe starter radius; scale raid waves and Small/Medium/Big/Behemoth tiers by factory activity/pollution; add a live "Peaceful Sausage Dogs" toggle in Settings and World Gen that pauses raids immediately without deleting Kennels.
   - Drive articulated PBD spines via `QuadrupedGaitSolver.ts`, carrying stolen belt/ground items visibly on their back, jamming belts, playfully getting sucked underground through `Underground belt` hoods and squeezing through `Splitter` chutes, and shrinking cleanly under `Gun`/`Laser`/`Flamethrower` turret fire while popping 100% of stolen items back onto dry ground (`isProtectedRecovery`) before fleeing to their Kennel at 1 segment.

3. Verification: Add `CapytorioRailwaysAndVehicles.test.ts` and `CapytorioSausageDogs.test.ts`, run `npm run lint`, `npm run test:unit`, `npm run test:unit:tutorial:soak`, `npm run build:vite`, `npm run verify:playstore`, `npm run test:game`, and `node scripts/rebrand-persona.mjs --dry-run`.
```

### Milestone 3 (`v1.42.0`) -- `9x9` Rocket Silo, Space Platforms, Orbital Logistics, Trigger Techs & Remote View

```text
Implement Capytorio Milestone 3 (v1.42.0) in lazy chunk `feature-capytorio-space` (<= 500 KB) and parameterized `capytorioTerrain.worker.ts`:

1. Upgrade `Rocket silo` to authentic Space Age 9x9 footprint (50 `Rocket part`s per launch, 1,000 kg payload weight from `items.lua`, automatic orbital request fulfillment), plus `Cargo landing pad` (8x8), `Cargo bay` (4x4), and `Landing pad unloading bay` (4x5 / 5x4).
2. Create `CapytorioSpacePlatformEngine.ts`: `Space platform starter pack` creating `space_platform_*` surfaces in `CapytorioUniverseManager.ts` (`gravity = 0`, foundation tiles, hub, `Asteroid collector`, `Crusher` crafting 5 `Space science pack`, `Thruster` burning fuel + oxidizer, interplanetary velocity & asteroid encounters).
3. Wire Factorio 2.1 `research_trigger` progression (`mine-entity`, `craft-item`, `build-entity`, `capture-spawner`, `create-space-platform`) into `CapytorioFactoryEngine.ts`, HUD research banner, and unlock toasts.
4. Bind Nauvis, Vulcanus, Fulgora, Gleba, Aquilo, and Space Platforms to real 3D orbits in `SeamlessUniverseSimulator.ts` + `PlayStyleManager.ts`, add instant Remote View (`M`) via `CapytorioRemoteViewBar.tsx` (unlocking planets after discovery tech + first visit, keeping UFO shuttle personal pocket flights), and parameterize `capytorioTerrain.worker.ts` with `surfaceId`.
5. Verification: Add `CapytorioSpaceAndRemoteView.test.ts` and pass full unit, `verify:playstore`, `test:game`, `test:pwa`, and mirror dry-run checks.
```

### Milestone 4 (`v1.43.0`) -- Space Age Planets (Vulcanus, Fulgora, Gleba, Aquilo) & Promethium Endgame

```text
Implement Capytorio Milestone 4 (v1.43.0) with dynamically imported per-planet chunks (`feature-capytorio-planet-vulcanus`, `feature-capytorio-planet-fulgora`, `feature-capytorio-planet-gleba`, `feature-capytorio-planet-aquilo`, each <= 500 KB):

1. Vulcanus: Lava/Ashlands/Basalt terrain, `Calcite`, `Tungsten ore`, `Sulfuric acid` geysers, `Foundry` (5x5, +50% prod, molten iron/copper casting), `Big mining drill` (5x5, 50% drain), `Turbo` belts/underground(11)/splitters, `Artillery turret`/`wagon`, and 64-segment non-lethal Lava Mega-Sausage-Dogs.
2. Fulgora: Elevated plateaus over `Heavy oil` oceans (bridged by Elevated Rails), `Scrap` vaults + 12-output `scrap-recycling` (`shared_probability`), nocturnal lightning storms + `Lightning rod`/`collector`, `Electromagnetic plant` (4x4, +50% prod), `Tesla turret`, `Mech armor` hover-jetpack, and `enemyFaction: null`.
3. Gleba: Marsh/Highland biomes (`Yumako` & `Jellynut` soil), `Agricultural tower`, `Biochamber` (3x3, +50% prod, nutrient fuel), real-time Spoilage (`spoil_ticks` +30%/Quality level, rotting into `Spoilage` or hatching `biter_egg`s), `Captive kennel` fed `Bioflux`, `Stack inserter` (4-high belt stacking up to 240 items/s), `Biolab` (5x5, 2x speed, 50% pack drain), and non-lethal Marsh / Pentapod Hounds.
4. Aquilo & Shattered Planet Endgame: Ammonia oceans (`Ice platform` + `Concrete`/`Foundation`), `< 30 C` entity freezing & `Heat pipe`/`Heating tower` thaw grid (pinned `entities.lua` heating kW), `Cryogenic plant` (5x5, 8 module slots), `Fluoroketone` hot/cold loops, `Fusion reactor` (10 MW draw + direct-coupled `Fusion generator`), `Railgun turret`, and `Solar System Edge` -> `Shattered Planet` `Promethium science pack` endgame.
5. Verification: Add `CapytorioPlanetsWave1.test.ts` and `CapytorioPlanetsWave2.test.ts` covering all 4 planets and `v6` multi-surface save round-trips.
```

### Milestone 5 (`v1.44.0`) -- Visual DAG Tech Tree, 7-Slot Queue, Graphs, Lazy Stage Tutorials & Full E2E

```text
Implement Capytorio Milestone 5 (v1.44.0) across lazy chunks `feature-capytorio-dag-graphs`, `feature-capytorio-tutorial-nuclear`, and `feature-capytorio-tutorial-space` (each <= 500 KB):

1. `CapytorioTechTreeDag.tsx`: interactive pan/zoom topological DAG tech tree across all Base + Space Age technologies with prerequisite edges, `research_trigger` badges, planet colors, search filter, and Factorio 2.0 7-slot Research Queue persisted in `v6` save.
2. `CapytorioStatsHistory.ts` & `CapytorioGraphsModal.tsx`: zero-allocation `Float32Array` ring buffers across 5s, 1m, 10m, and 1h windows rendering per-surface MW Production/Consumption and Items/min + Fluids/min graphs.
3. Generalize `CapytorioTutorialDirectorBar.tsx` and add lazy Nuclear Power and First Rocket & Space Platform autopilot tutorials in Capypedia.
4. Expand `scripts/test-capygame.mjs` (desktop + 390px mobile E2E), run `npm run test:unit:tutorial:soak` and `npm run test:pwa`, and synchronize all repo docs.
```

---

## Shipped & Verified Release Log (Summary)

- **`v1.40.0` (PR #34, Milestone 1)**: Thermal Heat Network & Nuclear Power (`5x5` Nuclear reactor with 12 ground-level corner & center copper ports, 3-port linked neighbor bridges, inserter fuel loading & spent-fuel extraction, 50-cell Fuel Input & Spent Fuel buffers, flat ground-level 4-way Heat pipes + smart drag, Heat exchanger, Heating tower, Uranium/Kovarex), 5-tier Quality + 12 T1--T3 modules + 2.0 Beacons + `2x4` Recycler, Circuit Network + 4 Combinators + Radar wireless bus + Lamp RGB, `4x4` Roboport + 5 Logistic Chests + SoA flying bots + Upgrade/Deconstruction Planners + Personal Equipment Grid, Free Build Mode cheat toggle, Quickbar item pinning, Storage Chest tap-to-select + explicit `× Limit Slots` mode + expandable Pocket Inventory + `manualDepositHold` auto-collect protection, and `43`-model `THREE.Box3` footprint guard (`23` unit suites).
- **`v1.39.0` (PR #33, Phase 0B)**: Lazy `feature-capytorio-controller` (`CapytorioPlayController.ts`), multi-surface spine (`CapytorioUniverseManager` / `CapytorioSurfaceState`), dedicated `'boiler'` archetype, `version: 6` saves with two-phase revision-keyed IndexedDB overflow (`capy_game_factory_idb_v1`), active-only burner fuel contracts, `steam_turbine` `/485` scaling, `5/7/9/11` underground belt weaving, `16/32/48` chest slots, and data-driven Lua tech modifiers (`21` unit suites).
- **`v1.38.0` (PR #32, Phase 0A)**: 10 lazy-fetched `public/data/capytorio/*.lua` packs (`sw.js` `v3`), dynamic barrel & recycler recipe synthesis, Capypedia 2.0 in lazy `feature-capytorio-pedia`, and `CapytorioCatalogSchema.test.ts` (`20` unit suites).
- **`v1.37.0`**: Full window-state persistence (`capy_game_window_state_v1`), infinite `-` Zoom Out to Multiverse + fast smooth `+` dive back to ground, and slow-motion `0.1x`/`0.5x` + Undoable autopilot tutorials.
- **`v1.36.0`**: WASM SIMD macro terrain worker (`capytorioTerrain.worker.ts`), 6-ring nested orbital clipmap, 1:1 4-tier Nauvis orbital pyramid, gravity-turn orbital insertion, and supersonic atmospheric re-entry heating + plasma bow-shock.
- **`v1.35.0`--`v1.35.1`**: Standalone Coal Power Plant Autopilot tutorial, UFO-docked Landing Pad power gating, walkable poles + pipe vaulting + underground belt hero transit + water swimming & wet-dog fur shake, Factorio per-item chest stack sizes, beta/PR preview SW bypass & redirect, and unified top pill menu bar (`19` unit suites).
- **`v1.34.0`**: Factorio 2.0/2.1 segment-based Fluid Mechanics (`CapytorioFluidNetwork.ts`, `CapytorioFluidPipeRenderer.ts`), 8 base fluids, Oil refinery & Chemical plant, and unified Smart Pipe/Belt obstacle-jumping drag (`18` unit suites).
- **`v1.33.0`**: Connected Factorio electrical pole networks (`CapytorioElectricNetwork.ts`, `CapytorioPowerWireRenderer.ts`), 3-tier `Solar > Steam/UFO > Accumulator` solver, smart pole drag auto-spacing, and `40 MW` Landing Pad substation hub (`17` unit suites).
- **`v1.31.1` and earlier**: Unified Capypedia, PolyForm Noncommercial 1.0.0 + CC BY-NC-SA 4.0 licensing, multi-tab save conflict protection (`capy_game_save_meta_v1`), Smart Starter-Factory Autopilot tutorial, anonymous feedback Cloudflare Worker relay, and WASM Nauvis mapgen (`16` unit suites).
