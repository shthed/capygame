# Changelog

All notable changes to CapyGame are documented in this file using Semantic Versioning. Each entry ends with an estimated effort comparison showing what an average solo full-stack developer would take by hand (`h` = hours, `d` = 8h workdays, `w` = 5-day workweeks) versus AI-assisted delivery time.

## [1.110.0] - 2026-12-09 ([#169](https://github.com/shthed/capygame/pull/169))

- Added the Capytorio **Intelligent Belt Planner** (`Alt+B`, contextual belt-tool floating pill, collapsed belt-card `Plan` shortcut), **Belt Network Inspector**, optional **Suggested Optimal Ghosts**, **Area Cleanup & Auto-Repair** tool, **Unselected / Move** navigation mode, and dedicated **Capypedia -> Guide -> Intelligent Belt Planner** help entry (`src/capygame/capytorio/belt/*`, `CapytorioBeltPlannerBar.tsx`, `CapytorioQuickbar.tsx`, `CapytorioPedia.ts`, isolated in `feature-capytorio-belt-planner`): inspecting any belt, underground belt, or splitter (or tapping **Belts** / **Trace Connected Belts** on any Producer/Intermediary/Consumer machine to light up both input and output belt networks simultaneously) highlights its full item network in 3D from Producers (green) through Intermediaries (amber) to Consumers (cyan) with glowing perimeter outlines, altitude-scaled flow chevrons, clickable `Broken` jump-to-camera badges, dual-lane item filter pills, and an **All Map** same-item toggle. Cycling the Quickbar Inspect button (`Inspect -> Pipette -> Unselected / Move`), re-tapping an active Quickbar slot, or tapping the 1-tap **Move** chip on Belt Network cards enters tool-free **Move** mode where dragging anywhere (including on belts) moves smoothly and quick-tapping walks your Capybara without inspecting a new tile or losing your active belt highlight. Start-to-End routing supports touch/mouse press-and-drag live previews, tap-to-adjust End with **Reset** & **Chain** mode, smart machine snapping, minimal-turn A* paths with tier-matched underground obstacle jumping (`5/7/9/11`), foreign-belt contamination guards, and atomic replacement with 100% refunds, belt-item rescue, single `Ctrl+Z` Undo, and visible 3D construction-ghost fallback; Optimize mode surfaces inline `Optimal · 0 issues` feedback plus 1-click **Upgrade Network Tier** (`Yellow -> Red/Blue/Turbo`). Cleanup / Fix supports Box/Lasso drag plus 1-tap **Screen** and **Surface** scans, optional dead-end **Spurs** pruning (`Keep w/ Items` on by default), and in-place repair of misoriented belts, broken corner turns, reversed chains, and unpaired underground hoods, with a `?` help button on the planner bar linking directly to Capypedia. *(Est. ~3d by hand / ~45m AI)*

## [1.109.13] - 2026-12-09 ([#171](https://github.com/shthed/capygame/pull/171))

- Fixed preview-scope URL fixtures in `ServiceWorkerAndPwa.test.ts` and `ProgressionAndPhysics.test.ts` to use neutral `example-owner.github.io` preview hosts (and added explicit `/beta/` scope bypass coverage), restoring green GitHub Pages CI builds on public release mirrors. *(Est. ~1h by hand / ~5m AI)*

## [1.109.12] - 2026-12-09 ([#170](https://github.com/shthed/capygame/pull/170))

- Surfaced all unlocked smelting and machine-only recipes (such as Steel plate, Iron plate, Copper plate, Stone brick, Plastic bar, and fluid recipes) in the Capytorio Character Crafting menu and search results (`CapytorioHud.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioInventoryLogic.ts`, `CapytorioSlotIcon.tsx`, `CapytorioTooltip.tsx`) so players searching for Steel plate or browsing Intermediates immediately see its recipe, solid/fluid ingredients, and required crafting station (for example, `Made in: Furnace` with `Smelt in a Stone, Steel, or Electric furnace · Cannot hand-craft` and a direct Capypedia shortcut), while keeping non-hand-craftable recipes visually dimmed and excluded from the `Craftable` filter. *(Est. ~2h by hand / ~8m AI)*

## [1.109.11] - 2026-12-09 ([#168](https://github.com/shthed/capygame/pull/168))

- Collapsed thousands of Capytorio composite machine WebGL draw calls (`~6,180 -> ~155`, ~40x fewer on a 1,776-machine base) and scene-graph transform nodes (`~9,266 -> ~540`, `updateMatrixWorld` ~22x faster) via a template-driven zero-allocation `CapytorioInstancedMachineBatcher` (`CapytorioInstancedMachineBatcher.ts`, `CapytorioMeshBuilder.ts`) covering all inserters (with full 2-bone IK, winding-safe mirrored jaws, and held items routed into shared item pools), static buildings (poles, substations, chests, walls, solar, accumulators), assemblers, electric drills, furnaces, splitters, and underground belts (with `#ifdef USE_INSTANCING` pit depth-punch). Cut instanced tree canopy and trunk geometry triangles by ~5.5x (`576 -> 96` canopy tris, `80 -> 48` trunk tris) to halve zoomed-out GPU triangle load, decoupled `cliffDirty` from drill ore-mining (`groundHeightRevision`) and belt placement (`topologyRevision`) bumps so mining no longer triggers `44ms+` cliff rebuild spikes, and added concentric-ring time-budgeted progressive chunk cliff scanning (`tryGetCachedCapytorioChunkCliffTileIndices` in `CapytorioTerrainGen.ts`) for hitch-free wide zoom-out. *(Est. ~1.5d by hand / ~25m AI)*

## [1.109.10] - 2026-12-09 ([#166](https://github.com/shthed/capygame/pull/166))

- Fixed phantom `+2.8 m` uneven hills and belt slowdowns on cliff-free Capytorio starting plains: gated 3D cliff plateau terraces to real Factorio cliff regions using a seamless, chunk-aligned 2-pass Euclidean distance envelope (`computeCliffTerraceSupportWeight`, `sampleCapytorioCliffTerraceWeightAt`) over Factorio's `cliffiness` noise lattice (`CapytorioTerrainGen.ts`, `CapytorioTerrainRelief.ts`, `CapytorioFactoryEngine.ts`, `capytorioTerrain.worker.ts`, `CapytorioTerrainWorkerBridge.ts`), keeping cliff-free meadows, starting sanctuaries, and `cliffRichness = 0` worlds level (and skipping unnecessary `cliff_elevation` evaluation on cliff-free chunks) while preserving full one-sided cliff escarpments and blasted-cliff ramps in real cliff regions. *(Est. ~4h by hand / ~10m AI)*

## [1.109.9] - 2026-12-09 ([#167](https://github.com/shthed/capygame/pull/167))

- Prevented accidental recipe changes and phantom hover tooltips when tapping to inspect an assembling machine on touch or pointer devices by adding a capture-phase tap-through guard (`InspectOpenTapGuard` in `CapytorioInventoryLogic.ts` wired into `CapytorioHud.tsx`) that swallows trailing synthetic clicks until a fresh `pointerdown` or `keydown` occurs inside the dialog. Redesigned the assembling machine inspector in `CapytorioHud.tsx` to place a Factorio-style recipe header and `Ingredients -> Craft Progress -> Products` crafting flow right at the top of the window, hiding the full available recipes grid and Recipe Quality selector behind an explicit **Change recipe** button (`Select Recipe` view) to prevent accidental recipe changes. *(Est. ~4h by hand / ~10m AI)*

## [1.109.8] - 2026-12-09 ([#165](https://github.com/shthed/capygame/pull/165))

- Offloaded fine Capytorio clipmap ring baking (`scale = 1..32`, Rings 0--3) into `capytorioTerrain.worker.ts` via transferable RGBA buffers (`bakeCapytorioClipmapChunkForWorker`), raised the worker chunk LRU cache to `768` so Ring 0 and Ring 1 stay resident without eviction, skipped synchronous inner-chunk main-thread fallback whenever the 3D `groundDeck` covers the camera center (`groundDeckAlpha >= 0.95`), and batched non-urgent `compositeFactoryIntoRing` + GPU texture uploads (`CapytorioPlanetarySurfaceLayer.ts`, `CapytorioTerrainWorkerBridge.ts`). Added chunk-level water and uniform-terrace summaries (`computeChunkUniformSummary`, `sampleCapytorioFastUniformTerraceAt`) in `CapytorioTerrainGen.ts` wired into `CapytorioFactoryEngine.getTileGroundHeightAt()` so cold dry, cliff-free terrain tiles skip the 7x7 (`49`-tile) cliff-terrace scan in O(1). *(Est. ~6h by hand / ~12m AI)*

## [1.109.7] - 2026-12-09 ([#164](https://github.com/shthed/capygame/pull/164))

- Eliminated Capytorio megabase frame drops, `85ms+` ore-mining cache-wipe spikes, and excessive per-frame 3D sync overhead: split `CapytorioFactoryEngine` terrain height caching into a persistent `baseTerrainHeightCache` (preserving 7x7 cliff-terrace relaxation across mining ticks) plus per-tile ore height invalidation and 4 cm quantized `groundHeightRevision` (excluding fluid pumpjack depletion), added `heightOnly` ground-deck and `orePropsOnly` terrain-prop fast patch paths with staggered throttles, added zero-allocation view-frustum culling, cached belt curve/slope/ground-Y lookups, direct typed-array belt-item matrix/color writes, static composite machine child matrix freezing, and inserter IK input memoization in `CapytorioMeshBuilder.ts`. Cached non-spoilable item durations and skipped empty-buffer/belt container work in `CapytorioSpoilageSystem.ts` (with dedicated `Spoilage & Freshness` profiler breakdown), cached fluid/heat machine lists per topology revision in `CapytorioFluidPipeRenderer.ts`, lowered planetary clipmap synchronous bake budgets in `CapytorioPlanetarySurfaceLayer.ts`, and accumulated multi-pass `renderer.info` draw calls and triangles across the main and crisp overlay passes in `HardwareGpuEngine.ts`. *(Est. ~1.5d by hand / ~20m AI)*

## [1.109.6] - 2026-12-09 ([#163](https://github.com/shthed/capygame/pull/163))

- Completed Phase 3 of the test suite rationalisation (`57` total / `54` fast suites): split the largest test monoliths into focused domain suites (`Capytorio3DRenderer.test.ts` extracted from `CapytorioFactoryEngine.test.ts`, and `HardwareGpuAndVfx.test.ts` extracted from `UniverseAndGpuMath.test.ts`), added a zero-dependency React 19 `renderToStaticMarkup` UI contract suite (`UiMarkupContracts.test.ts`) verifying live HTML, ARIA roles, `data-testid` hooks, and state branches across `TelemetryReadout`, `CapyOrgansMenu`, `CapytorioVehicleHudBar`, `CapytorioRemoteViewBar`, `CapytorioVictoryBanner`, and `SimLabDirectorBar`, replaced fragile comment/syntax `fs.readFileSync` greps in `CapytorioInventoryLogic.test.ts`, `UfoFlightSequence.test.ts`, and `CapyAnatomyExplorerMath.test.ts`, and eliminated all Node disk reads from Sim Lab 3D suites `CapytorioFactoryEngine.test.ts` and `CapytorioQolImprovements.test.ts` (relocating HUD layout and modal scroll-isolation source checks into `RepoContracts.test.ts`). *(Est. ~1.5d by hand / ~20m AI)*

## [1.109.5] - 2026-12-09 ([#161](https://github.com/shthed/capygame/pull/161))

- Fixed Capytorio 3D cliffs disappearing near viewport edges when zoomed out, panning on wide displays, or when adaptive FPS throttling trims foliage radius: decoupled cliff rendering from tree/ore tile budgets into a zero-allocation perspective frustum pass (`computeCapytorioCliffFrustumBounds` in `CapytorioAdaptiveLod.ts`) backed by per-chunk cliff tile indices (`getCapytorioChunkCliffTileIndices` and `MAX_CACHED_FULL_CHUNKS = 1024` in `CapytorioTerrainGen.ts`), dynamic cliff pool growth up to `16,384` instances, and flush Ring 0 clipmap skirt grounding outside `groundDeck` (`CapytorioMeshBuilder.ts`). *(Est. ~4h by hand / ~15m AI)*

## [1.109.4] - 2026-12-09 ([#162](https://github.com/shthed/capygame/pull/162))

- Expanded high-leverage runtime unit coverage across previously untested subsystems (`54` total / `51` fast suites) and fixed two real production bugs uncovered during testing: extracted zero-allocation pure gameplay/transition kernels into `ForestGamesLogic.ts` (all 4 Forest Games modes) and `UniverseTierTransitionMath.ts` (all `10^+30 m` to `10^-35 m` Infinite Zoom bands) wired directly into `PlayStyleManager.ts` and `SeamlessUniverseSimulator.ts`, added direct runtime tests for `public/sw.js` + `PwaService.ts`, all 4 off-thread Web Workers (`physics.worker.ts`, `factorySave.worker.ts`, `capytorioTerrain.worker.ts`, `pbrTextureBaker.worker.ts`), `CapytorioSerializer` / `CapytorioBlueprintService` / `CapytorioCraftingQueue`, `AudioService` (mocked Web Audio) + `NativeBridge`, plus CloudSync 403/429/503, dangling IDB pointer, and multi-chunk UTF-8 worker edge cases. Fixed `PwaService.ts` warming stale `capygame-cache-v2` instead of `capygame-cache-v4` matching `public/sw.js`, and added fail-open `try/catch` handling around `ANALYTICS_RATE_LIMITER.limit()` in `worker/index.ts`. *(Est. ~2d by hand / ~22m AI)*

## [1.109.3] - 2026-12-09 ([#157](https://github.com/shthed/capygame/pull/157))

- Rationalised and accelerated CapyGame's unit test runner and PR CI pipeline: extracted `2,286` lines of zero-Three.js repository, security header, manifest, CI workflow, and clean-room mirror contracts out of `ProgressionAndPhysics.test.ts` into a fast `RepoContracts.test.ts`, unlocked within-file sharding for slow fast-group suites (`> 4s`) alongside updated cold-CI timing weights in `scripts/run-unit-tests.mjs`, cut `CapytorioTilesAndCliffs.test.ts` cliff-scan overhead (`~10.4s -> ~7.6s`) and eliminated redundant raw-Lua re-parses in batched workers, closed `scripts/test-changed.mjs` blind spots (`CapytorioItemVisualAudit`, `CapytorioQolImprovements`, `CapytorioUpsAndOptimization`, and complete Capytorio catch-all), repaired `scripts/test-pwa-offline.mjs` to derive `CACHE_GENERATION` dynamically from `public/sw.js` with self-hosted `dist/` serving and offline `catalog-manifest.json` verification, and wired `npm run test:pwa` into PR `Build & Test` CI. *(Est. ~1d by hand / ~18m AI)*

## [1.109.2] - 2026-12-09 ([#158](https://github.com/shthed/capygame/pull/158))

- Fixed Capytorio mining drills appearing sunken or missing their dark cast-iron plinth and yellow-black discharge chute when sitting over uneven or center-first excavated ore patches: `getMachineGroundHeight` (`CapytorioFactoryEngine.ts`) now clamps solid drills cleanly against their supporting perimeter footprint tiles, exact front discharge tile (including asymmetric/flipped `2x2` Burner drills via `computeMachineFrontEjectTileInto`), and eject terrain seam while still sinking smoothly as the full footprint excavates, and tucked under-drill ore crystal clusters lower so they never clip through plinth corners (`CapytorioMeshBuilder.ts`). Added an **Ore Underneath** readout whenever inspecting a mining drill or pumpjack (`CapytorioFactoryEngine.ts`, `CapytorioHud.tsx`, `CapytorioEntityInfoPanel.tsx`), surfacing total expected resources across the full mining area (`2x2`, `5x5`, or `13x13`), per-ore remaining bars, the exact tapped sub-tile status, a compact visual under-drill ore footprint mini-map, and a compact ore total pill on mobile status cards. *(Est. ~6h by hand / ~12m AI)*

## [1.109.1] - 2026-12-09 ([#156](https://github.com/shthed/capygame/pull/156))

- Reworked Capytorio cliff generation and 3D escarpment rendering to match Factorio's rotated-OBB cliff tiles, `cliff_settings` frequency handling, per-chunk `cliff_elevation` one-sided terraces, and 20 `CliffOrientation` outward normals with clean front-only rock walls, sloped `Cliff explosives` passes, and terrain-grounded `(0, 0)` landing pads. *(Est. ~1.5d by hand / ~30m AI)*

## [1.109.0] - 2026-12-09 ([#155](https://github.com/shthed/capygame/pull/155))

- Completed Factorio 2.1.26 parity Wave 5 for Capytorio inserters, quality equipment grids, orbital cargo bays, Capytron logistics, and programmable speakers: implemented true inserter pickup hand-gathering (including belt-to-container multi-item pickup), wired `bulkInserterBonus` (`2..12` for Bulk, `4..16` for Stack) and `transport_belt_capacity_1/2` (`1/2/4` survival belt stack height), enforced strict `stack_inserter` `wait_for_full_hand` before swinging, scaled inserter speed by quality (`+30%/level`), and added lossless v7 `holdingItem`/`inserterHeldCount`/`inserterPhase` persistence (`CapytorioFactoryEngine.ts`, `CapytorioSerializer.ts`). Added quality-scaled orbital `cargo_bay` slot bonuses (`20 / 26 / 32 / 38 / 50` in `CapytorioOrbitalLogistics.ts`), `+1`/tier quality equipment grid expansion for personal armor and vehicles (`Capytron` `10x6 -> 14x10`, `Tank` `6x8 -> 10x12`) with quality Discharge Defense and Personal Beeport scaling (`CapytorioEquipmentGrid.ts`, `CapytorioVehicleSystem.ts`), `capytron` personal `logisticRequests` resupplied from nearby Beeport networks into trunk inventory, and `programmable_speaker` `signalValueIsPitch` dynamic MIDI pitch mapping plus `instrumentId` (`chime`/`piano`/`bass`/`lead`/`alarm`/`drumkit`) Web Audio playback, HUD controls, and Factorio 2.0 blueprint round-trip (`CapytorioCircuitNetwork.ts`, `AudioService.ts`, `CapytorioBlueprintCodec.ts`, `CapytorioHud.tsx`). *(Est. ~2d by hand / ~22m AI)*

## [1.108.1] - 2026-12-09 ([#154](https://github.com/shthed/capygame/pull/154))

- Made Capytorio belt and underground tunnel side-loading fully continuous so items glide smoothly at full belt speed across the tile seam from perpendicular feeders onto the main belt lane with smooth orientation turns and zero throughput loss (`CapytorioFactoryEngine.ts`, `CapytorioMeshBuilder.ts`). Enforced bumper-to-bumper feeder clearance behind gliding lead items so trailing belt trains follow smoothly without overlapping, tracked gliding item poses accurately for inserter claws and sloped terrain, cleared transient glide state cleanly on rotate/flip/undo, and added smooth lateral cross-over interpolation inside 2x1 splitter sorting hoods. *(Est. ~6h by hand / ~15m AI)*

## [1.108.0] - 2026-12-09 ([#152](https://github.com/shthed/capygame/pull/152))

- Saved live camera view height directly in URL hash routes (`#factory,gx,gz,zoom`, `#forest[,subMode],x,z,zoom`, and tight 2-decimal `#zoom,logMeters`) so page reloads always restore your exact zoom level, gave players full manual zoom freedom during autopilot tutorials alongside wider automatic framing of current and recent actions, and upgraded tutorial factory lines (Starter Iron/Copper smelters plus Red and Green Science wings) to teach and execute live Copy (`Ctrl+C`) and Paste (`Ctrl+V`) expansion from a 4-building power-tiled starter module (`4 -> 8 -> 12 -> 16+`). Also upgraded Capytorio hero pathfinding (`CapytorioHeroPathfinder.ts`, `CapytorioPlayController.ts`) with two-level hierarchical macro + fine A* multi-leg routing and cliff-tangent sliding so clicking Home or walking across cliffs and lakes never gets stuck, expanded clipmap Rings 0--4 to `512x512` with exact WASM terrain baking through Ring 3 so full-viewport zoomed-out terrain stays crisp without a dark center circle, and replaced the abrupt boxy factory LOD snap with textured stepped industrial silhouettes, per-archetype footprint insets, smooth radial outer-to-inner handoff, and belt-item scale tapering. *(Est. ~3d by hand / ~35m AI)*

## [1.107.1] - 2026-12-09 ([#153](https://github.com/shthed/capygame/pull/153))

- Fixed Capytorio belt side-loading item positions so perpendicular feeder lanes enter directly at their exact physical lane coordinates (`~0.696` downstream / `~0.304` upstream, bounded strictly inside the incoming lane footprint so items never jump sideways to `0.45` or teleport backwards to `0.125`, and side-loading onto underground belts lands cleanly on the exposed open half). Upgraded smart belt, underground belt, and intelligent splitter placement (`CapytorioLogisticsMath.ts`, `CapytorioFactoryEngine.ts`, `CapytorioPlayController.ts`): auto-orients single belts and underground exits to match inline feeders/receivers and unpaired upstream tunnels, protects smart belt drags from 1-tile backtrack reversals and adds cliff auto-jumping, fixes the underground belt drag `maxSpan` off-by-one and enables single-click underground-over-belt fast-replace, and adds intelligent splitter placement that auto-aligns to belts, straddles 2-lane buses from either belt, and shifts around adjacent obstacles. Upgraded 3D placement ghosts and orientation arrows (`CapytorioMeshBuilder.ts`) to render real transparent 3D hover models (with live curved belt and entrance/exit underground hood previews), high-contrast dark-outlined gold/red directional arrows (twin side-by-side lane arrows for splitters and glowing partner link bars for underground belts), permanent directional arrows atop placed splitters and enlarged tunnel hood arrows, and immediate high-contrast orientation arrows whenever inspecting or rotating existing items. *(Est. ~1.5d by hand / ~25m AI)*

## [1.107.0] - 2026-12-09 ([#151](https://github.com/shthed/capygame/pull/151))

- Upgraded Capytorio terrain and cliffs to full 3D relief: added continuous rolling ground height and depth (`CapytorioTerrainRelief.ts`, lowering clipmap ring elevation offsets below deepest quarry pits and ocean basins), replaced tiled cliff boulders with elevated biome-textured plateaus bordered by sculpted stratified 3D rock escarpments, weathered rim crags, and base talus scree (`CapytorioMeshBuilder.ts`), started solid ore patches as raised lumps that lower proportionally with remaining ore into excavated quarry dips as miners dig their own holes, fixed extended `+` mining-drill areas (`5x5` for Electric and `13x13` for Big mining drills with live emerald `+` ground overlays) to gather all ores even underneath adjacent buildings, and pitched belts smoothly over symmetric tile seams so uphill ramps climbing out of miner pits slow down realistically and sprout animated industrial conveyor scoop buckets to lift ore up. *(Est. ~2d by hand / ~25m AI)*

## [1.106.0] - 2026-12-09 ([#150](https://github.com/shthed/capygame/pull/150))

- Implemented Factorio 2.1.26 parity Wave 4 for Capytorio combat, turrets, weapon technologies, cross-surface artillery, land mines, and non-lethal Sausage Dog scaling: aligned Gun (`10/s`), Laser (`1.5/s` @ `20` base damage), Flamethrower (`120 deg` arc, `6-30` tiles), Tesla (`0.5/s`), Rocket (`1.0/s`, `15-36` tiles), Railgun (`0.5/s`, `40 deg` directional cone + piercing line with zero building damage), and Artillery (`224` auto / `560` manual remote) turret profiles with `rotation_speed` turn alignment (`entities.lua`, `CapytorioData.ts`, `CapytorioTurretCombatMath.ts`) and quality range scaling (`+0%` to `+50%`), wired `ammo-damage`/`gun-speed`/`turret-attack` tech multipliers across all turrets, hero guns, vehicles, escort bee capsules, discharge defense, and land mines, fixed the gun turret magazine durability off-by-1 with quality ammo recognition and additive v7 persistence (`turretMagShotsLeft`, `turretLoadedAmmoKey`), enabled cross-surface `artillery_targeting_remote` on any planet surface, added `2.0s` land mine arming and `2.0s` non-lethal dizzy stun, and scaled non-lethal Sausage Dog tier HP and resistances (`15 / 75 / 375 / 3000` HP/segment) to Factorio biter tiers while preserving zero Capybara/building damage and 100% stolen-item return. *(Est. ~2d by hand / ~20m AI)*

## [1.105.0] - 2026-12-09 ([#149](https://github.com/shthed/capygame/pull/149))

- Implemented Factorio 2.1.26 parity Wave 3 for cross-surface Spoilage and Freshness across all surfaces (`capys_world` including Biolabs, all 5 planets, and Space Platforms): introduced standalone zero-allocation `CapytorioSpoilageSystem.ts` with per-slot stack freshness sidecars (`Float32Array`) on chests, cargo wagons, rocket silos, and space platform hubs so `spoiled_first` / `freshest_first` inserters extract exact oldest/freshest stacks, plus weighted-average freshness buckets on machine buffers, player pockets, and in-flight logistic bots (`carryFreshness01` in `CapytorioBotNetwork.ts`), parsed `result_is_always_fresh` (`recipes-space-age.lua`, `CapytorioLuaParser.ts`) with crafting ingredient freshness propagation, preserved `spoilage01` across all container/wagon transfers, unified `CapytorioSwampWorldKernel.ts` delegation, and added machine-ID-remapped additive `spoilageState` v7 save/load persistence (`CapytorioSaveEnvelope.ts`, `CapytorioSerializer.ts`). *(Est. ~2d by hand / ~20m AI)*

## [1.104.0] - 2026-12-09 ([#148](https://github.com/shthed/capygame/pull/148))

- Implemented Factorio 2.1.26 parity Wave 2 for Capytorio fluid and fusion thermodynamics: parsed `fluids.lua` `heat_capacity` (`water` `2 kJ`, `steam` `0.2 kJ`, `fusion_plasma` `25 J`) and recipe fluid `minimum_temperature`/`maximum_temperature` bounds (`CapytorioLuaParser.ts`, `CapytorioData.ts`, `CapytorioFluidNetwork.ts`), removed the artificial `0.05` steam temperature floor so `15 C` steam outputs `0 MW` without wasting steam, scaled `Boiler` (with matching quality fuel burn for strict energy conservation), `Heat exchanger`, `Steam engine`, `Steam turbine`, and `Solar panel` output with entity quality (`1.0x` to `2.5x`) and incoming water enthalpy, widened v7 fluid temperature save/load clamping to `[-273 C, 10,000,000 C]` (`CapytorioSerializer.ts`), and routed real piped `fluoroketone_cold` -> `1,000,000 C`–`10,000,000 C` `fusion_plasma` -> `fluoroketone_hot` thermodynamics through Penguin World `Fusion reactor` and `Fusion generator` fluid segments (`CapytorioPenguinWorldKernel.ts`). *(Est. ~1.5d by hand / ~18m AI)*

## [1.103.0] - 2026-12-09 ([#146](https://github.com/shthed/capygame/pull/146))

- Added **Capytorio Sim Lab** inside Capypedia (`#simlab`, `#simlab,<suite>,<test>`), letting anyone run all `24` Capytorio 3D simulation unit-test suites (`~312+` live tests across factories, electric grids, fluids, nuclear heat, circuits, bots, 16-dir & elevated railways, Meadow Sausage Dogs, Space Age planets, Space Platforms, blueprints/mapgen, and autopilot tutorials) directly in an isolated unsaved 3D sandbox with zero cold-boot overhead (`0 KB` preloaded). Watch real `*.test.ts` suites build entities step by step with 3D target beacons, run live simulation ticks (`0.25x`–`16x`, play/pause/step), verify assertions with live 3D highlight rings, toggle **Tinker in Sandbox** for unsaved live editing, run fast **Verify Suite** pass/fail checks or **Play All 3D** playlists, and restore your personal factory save untouched in one click. *(Est. ~4d by hand / ~35m AI)*

## [1.102.1] - 2026-12-09 ([#147](https://github.com/shthed/capygame/pull/147))

- Always draw the entire player-built Capytorio factory with zero horizontal distance clipping: removed the square `maxVisibleMeters` / `beltVisibleMeters` cutoff on detailed machines, belts, belt items, and spilled items in `CapytorioMeshBuilder.ts` (eliminating camera-pan belt rebuilds as well), removed horizontal distance culling on fluid/heat pipes (`CapytorioFluidPipeRenderer.ts`) and rail signals, trains, and vehicles (`CapytorioRailRenderer.ts`), and added on-demand power-of-2 dynamic pool growth across straight/curved belts (`32,768` / `16,384`), proxy machines/belts (`32,768`), and inserter drop-lane arrows (`8,192`) alongside an expanded `2,048` lazy Alt-Mode sprite ceiling. *(Est. ~1d by hand / ~15m AI)*

## [1.102.0] - 2026-12-09 ([#144](https://github.com/shthed/capygame/pull/144))

- Implemented Factorio 2.1.26 parity Wave 1 across Capytorio's Quality, Lab, Rail, Electric, Fluid, and Space subsystems: wired `beacon_power_usage_multiplier` (`1.0x` down to `0.1667x`), quality `Accumulator` storage (`5 MJ` to `12.5 MJ`) and flow (`0.3 MW` to `0.75 MW`), quality `Pump`/`Offshore pump` catalog `pumping_speed` (`1,200/s` to `3,000/s`), exact rail quality multipliers (`cargo_wagon_inventory_size_multiplier` `40/50/60/70/100` slots, `locomotive_power_multiplier` `1.0x`–`2.0x` with matching fuel burn, `rolling_stock_max_speed_multiplier` `1.0x`–`1.15x`), catalog-backed Rocket silo `rocket_parts_required` / `payload_weight_kg` and `fluids.lua` `gas_temperature`, and full quality science pack consumption in Labs/Biolabs (`1x/2x/3x/4x/6x` durability * lab quality `science_pack_drain_multiplier` with additive v7 `scienceDrainByPack` persistence). *(Est. ~1.5d by hand / ~15m AI)*

## [1.101.5] - 2026-12-09 ([#145](https://github.com/shthed/capygame/pull/145))

- Hardened root `LICENSE` (**CapyBoop Games Noncommercial Share-Alike License v1.0**) for full license-text compliance and clarity: removed all mentions of `"PolyForm"` and `polyformproject.org` from `LICENSE` and current-state docs/UI (`README.md`, `ASSETS_LICENSE.md`, `THIRD_PARTY_LICENSES.md`, `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `public/terms.html`, Capypedia's `ProjectDocsCatalog.ts`, and `AGENTS.md`), closed the `Notices` external-URL loophole by requiring a complete copy of the license text, clarified direct-grant and `Changes` licensing between `No Other Rights` and `Section 7`, added an explicit `Third-Party Components` carve-out preserving third-party library and reference-data boundaries, and added automated guard assertions in `TutorialCatalog.test.ts`. *(Est. ~0.5d by hand / ~8m AI)*

## [1.101.4] - 2026-12-09 ([#143](https://github.com/shthed/capygame/pull/143))

- Fixed invisible belt items on dense Capytorio factories (such as newly placed copper plate belts disappearing once combined iron and copper plate belts exceeded the fixed `2,048`-slot `'plate'` pool): `Capytorio3DRenderer` now dynamically grows per-shape `InstancedMesh` item pools on demand in power-of-2 steps up to `32,768` instances while preserving compact mobile startup allocations, and emits near-camera belts before outer-ring belts with zero per-frame heap allocations. *(Est. ~0.5d by hand / ~12m AI)*

## [1.101.3] - 2026-12-08 ([#141](https://github.com/shthed/capygame/pull/141))

- Upgraded CapyGame's source code license in `LICENSE` to **CapyBoop Games Noncommercial Share-Alike License v1.0** (PolyForm Noncommercial License 1.0.0 plus Section 7 Mandatory Share-Alike & Network Disclosure and Commercial Licensing terms), updated `package.json` and `package-lock.json` to `"SEE LICENSE IN LICENSE"`, audited all `202` resolved dependencies (`0` GPL/AGPL/LGPL conflicts), and synchronized attribution to **CapyBoop Games** across `ASSETS_LICENSE.md`, `THIRD_PARTY_LICENSES.md`, `README.md`, `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `public/terms.html`, Capypedia's `ProjectDocsCatalog.ts`, and `TutorialCatalog.test.ts`. *(Est. ~0.5d by hand / ~10m AI)*

## [1.101.2] - 2026-12-08 ([#139](https://github.com/shthed/capygame/pull/139))

- Implemented the remaining Factorio 2.1.26 entity inventory and combat nuances across Capytorio's Lua catalog, simulation engine, and UI: split `Beeport` `14`-slot storage into `7` dedicated bee slots (`worker_bee`/`forager_bee`) + `7` repair-pack material slots (with dual-buffer Beeport bot checkout and HUD display), enforced `Agricultural tower` `3`-slot seed input (`input_inventory_size = 3`) and `3`-slot harvest output (`output_inventory_size = 3`), enforced `Recycler` `12`-slot output bounds (`result_inventory_size = 12`), wired catalog-backed `ammo_stack_limit` (`100` shells in `1` slot for `Artillery wagon`, `15` for `Artillery turret`), enforced `Lab`/`Biolab` 1-slot-per-science-pack exclusivity alongside catalog-backed `Biolab` `50%` science pack drain, and exposed `Flamethrower turret` `min_range = 6` (`6–30` tiles) and `100`-unit internal oil buffer readouts. *(Est. ~1d by hand / ~12m AI)*

## [1.101.1] - 2026-12-08 ([#140](https://github.com/shthed/capygame/pull/140))

- Fixed returning players seeing stale `'crate'` cubes for belts and inserters on belts because `public/sw.js` served unhashed `catalog-manifest.json` cache-first under `v3`: moved `catalog-manifest.json` to Network-first in `public/sw.js` (bumping `CACHE_GENERATION` to `v4`), bumped `catalog-manifest.json` `schemaVersion` to `2` with versioned `?v=<version>` cache-busting, added automatic stale-`'crate'` self-healing in `commitParsedCatalog()`, and boosted `belt_item` chevron/rail contrast and `inserter_item` hub/arm/claw proportions for crisp `1.0x` mobile walking readability. *(Est. ~0.5d by hand / ~10m AI)*

## [1.101.0] - 2026-12-08 ([#138](https://github.com/shthed/capygame/pull/138))

- Replaced plain-block belt and held item cubes across Capytorio with `65` sculpted multi-color 3D silhouettes (`CapytorioItemModelBuilder.ts`), including dedicated multi-tone miniatures for Transport belts, Underground belts, Splitters, Inserters, and all `318` catalog buildings and items using baked linear-RGB vertex colors with a custom per-vertex `aTintMask` shader (single draw call per shape, zero per-frame allocations) plus curated colors for all `112` placeable entities and tiered instanced pool capacities. *(Est. ~3d by hand / ~30m AI)*
- Unified 2D UI icons and 3D Alt-Mode medallions onto a single canonical SVG icon registry (`src/capygame/capytorio/icons/`) giving every one of the `318` Capytorio catalog entries (`112` buildings, `22` fluids, `184` solid items) a unique, zero-`<text>`, theme-coherent icon, fixed all bypassed `itemId`/`variantItemId` call sites across Inventory, Crafting, Quickbar, Chests, Tooltips, Entity Inspector, and Capypedia, added unlock and science-pack icons to the Technology list and 275-node DAG tree, and added automated visual audit tests (`CapytorioItemVisualAudit.test.ts`). *(Est. ~3d by hand / ~35m AI)*

## [1.100.1] - 2026-12-08 ([#137](https://github.com/shthed/capygame/pull/137))

- Added interactive 1-slot ammo inventory (`inventory_size = 1`) support and inspect UI across all four ammo turrets (`Gun turret`, `Rocket turret`, `Artillery turret`, `Railgun turret`), audited Factorio 2.1.26 entity inventory/stack parity (`Beeport` `inventory_size = 14`, `Biochamber` `burnt_inventory_size = 1`, `Captive kennel` `fuel_inventory_size = 1`, magazine & shotgun shell stack size `200`, flamethrower ammo `100`), and fixed chest/turret `+All` deposits so they only transfer what you actually have in pocket storage even in Free Build Mode. *(Est. ~1.5d by hand / ~20m AI)*
- Always show the on-foot `Boop` button whenever in range of nearby Sausage Dogs (including retreating and peaceful dogs), and moved the mobile selected tile/entity info window to a compact floating card in the top-right corner so it no longer blocks bottom controls. *(Est. ~0.5d by hand / ~8m AI)*
- Removed gratuitous underground belt chains on open straight tutorial runs so tutorials lay plain surface belts unless crossing obstacles, redesigned Green Science's Transport Belt and Inserter feeder into dedicated single-recipe East-expandable rows fed by a separate extendable Iron Gear line, and updated the Starter tutorial planner to decide off-patch smelting array placement before choosing mining drill belt output direction. *(Est. ~1.5d by hand / ~20m AI)*

## [1.100.0] - 2026-12-08 ([#136](https://github.com/shthed/capygame/pull/136))

- Added zero-allocation per-surface Power & Production Statistics ring buffers (`CapytorioStatsHistory.ts`, session-transient `Float32Array(60)` buffers across `5s`, `1m`, `10m`, and `1h` rolling windows) tracking Electric Network MW production/consumption, accumulator charge (`MJ`), per-building-type power breakdown (`Solar`, `Steam engines`, `Steam turbines`, `Fusion`, `UFO Landing Pad`, `Accumulators` vs `Drills`, `Crafting/Furnaces`, `Beacons`, `Beeports`, `Laser/Tesla turrets`, `Labs/Inserters/Other`), and Item/Fluid production and consumption rates (`items/min`, `fluids/min`). *(Est. ~2d by hand / ~18m AI)*
- Added the lazy-loaded `CapytorioGraphsModal.tsx` (`feature-capytorio-dag-graphs`) with surface selector tabs, `5s | 1m | 10m | 1h` window pills, `CapytorioExternalIdCodec` alias search, interactive SVG line charts with scrub tooltips, and `390px` portrait mobile layout; added a clickable top-HUD MW satisfaction bar (`capytorio-hud-power-bar`) and mapped `[P]` inside Capytorio to Power & Production Graphs (moving Capytorio interactive pause to `Shift+Space` while keeping `[P]` as Pause outside Capytorio). *(Est. ~2d by hand / ~20m AI)*

## [1.99.0] - 2026-12-08 ([#135](https://github.com/shthed/capygame/pull/135))

- Restored `>= 12`-tile inter-section buffers between the Capytorio Starter Mall, solid ore patches (`detectRawOrePatchZones`), mining drills, and smelters, enforced pure-ore drill footprints (`evaluateDrillOreMatch`), and expanded the Starter Mall into a dedicated base-expansion hub automating `Transport belt`, `Inserter`, `Assembling machine 1`, and `Electric mining drill` (plus `Iron gear wheel` and `Stone brick`). *(Est. ~1.5d by hand / ~25m AI)*
- Separated the Science & Labs tutorial completely from Starter Mall output chests by tapping Iron and Copper plate buses via splitters into dedicated extendable ingredient lines (Iron Gears, 3:2 Copper Cable-to-Electronic Circuits, and Belt/Inserter Logistics Feeders) feeding extendable `10`-Red and `12`-Green double-row science wings whose half-belts merge onto 1 combined belt feeding all Labs. *(Est. ~2d by hand / ~35m AI)*
- Upgraded Capybara hero pathfinding (`CapytorioHeroPathfinder.ts`, `CapytorioPlayController.ts`, and tutorial runners) with sub-tile diagonal-corner line-of-sight checks, squeezed-start exterior snapping, `topologyRevision` and stall replanning, and exterior non-trapping tutorial stand positioning (`findSafeTutorialStandTile`) so the Capybara immediately routes around buildings and stands out of the way of current and upcoming placements. *(Est. ~1.5d by hand / ~25m AI)*

## [1.98.0] - 2026-12-08 ([#134](https://github.com/shthed/capygame/pull/134))

- Upgraded Meadow Sausage Dog intelligence with a zero-allocation cached 8-directional A* pathfinder (`CapytorioDogPathfinder.ts`) that routes cleanly around factory buildings, stone walls, gates, water, kennels, and trees while blacklisting walled-off targets and reserving tight building seams strictly as a fallback, and fixed the off-thread worker-physics `'snacking'` exclusion bug so a dog's head and first body segment never stretch away from the body while eating items. *(Est. ~2d by hand / ~25m AI)*
- Added refreshed `0.65 s` hit-stun on every turret shot, handheld gun/laser hit, and on-foot player boop (freezing movement and eating without triggering caboose reverse, paired with a subtle dizzy head-wobble visual cue), calibrated moderate `12 shots/s` gun/laser turrets and calmer `0.75 s` dog eating so turrets reliably shrink eating dogs until they drop their final item and immediately retreat home, and introduced a Factorio-authentic `32x32`-tile chunk pollution grid (`CapytorioPollutionGrid.ts`) with grass/tree absorption, down-gradient diffusion, and per-kennel pollution absorption so starter burner setups stay safe and raids begin on a Factorio-like timeline. *(Est. ~2d by hand / ~25m AI)*

## [1.97.0] - 2026-12-08 ([#133](https://github.com/shthed/capygame/pull/133))

- Added axis-locked footprint-spaced linear building drag placement and continuous freehand surface-tile painting (`Landfill`, `Concrete`, `Stone brick`, `Hazard concrete`, `Refined concrete`) on desktop left-drag and via a mobile `[Build Drag]` / `[Paint Drag]` toggle pill, with `WASD` movement support while dragging. *(Est. ~1.5d by hand / ~18m AI)*
- Added contextual mobile/tablet touch action pills (`[Rotate]`, `[Flip H]`, `[Flip V]`, live FFF-442 `"Far Lane"`/`"Near Lane"` and `"Left Lane"`/`"Right Lane"` inserter drop-lane badges, and `[Copy Config]`/`[Paste Config]` tap-to-paste mode covering assemblers with modules, splitters, inserters, requester/logistic chests, pumps, and combinators) in both `CapytorioHud.tsx` and `CapytorioEntityInfoPanel.tsx`'s header, plus a collapsible `< 640px` bottom-sheet entity inspector (`max-h-[44dvh]`) that smoothly pans the 3D camera upward while configuring buildings. *(Est. ~2d by hand / ~22m AI)*
- Hardened `CapytorioLongPress.ts` and canvas touch hold-to-mine/demolish with multi-pointer pinch-zoom/two-finger pan immediate abort, `6 px` movement cancellation, and `140 ms` visual hold-ring suppression, and isolated wheel zoom and touch overscroll (`onWheel` stopPropagation + `overscroll-contain touch-pan-y`) across all scrollable Capytorio drawers and modals. *(Est. ~1d by hand / ~12m AI)*

## [1.96.0] - 2026-12-08 ([#132](https://github.com/shthed/capygame/pull/132))

- Completed Factorio 2.0 Capytorio circuit control modes across belts (`Pulse`, `Hold`, and cached O(1) `Whole belt` spanning linked underground spans while stopping at splitters and side-loads, plus belt & tunnel `Enable/disable` halt), crafting machines (`Set recipe` with zero-stall incompatible input transfer to `outputBuffer`, `Read ingredients`, `Read contents` including multi-box fluids, `Read working`, and 1-tick `Read recipe finished` pulse), 50-tile Union-Find partitioned `Beeport` readouts (`Read logistic network contents` vs `Read bee statistics` on configurable `X`/`Y`/`Z`/`T`), `Nuclear reactor` / `Heating tower` (`Read temperature` in `°C` and `Read fuel` including active burning fuel), and `Mining drill` / `Pumpjack` (`Read resources` for `This drill` vs cached flood-fill `Entire patch`, plus pumpjack `Enable/disable`). *(Est. ~2.5d by hand / ~22m AI)*
- Upgraded `Decider combinator` 2.0 with per-clause and per-output `R`/`G` wire source masks, `AND`-over-`OR` DNF precedence, custom output constants, and `SIGNAL_EACH` iteration, refined `Selector combinator` (`indexSignal` candidate exclusion, quality filter comparator, and target count preservation), preserved all fields across `CapytorioSerializer` and `CapytorioBlueprintCodec`, and added full interactive circuit configuration controls and combinator editors inside `CapytorioEntityInfoPanel.tsx` (`CapytorioCircuitConfigSection.tsx`). *(Est. ~2d by hand / ~18m AI)*

## [1.95.0] - 2026-12-08 ([#131](https://github.com/shthed/capygame/pull/131))

- Upgraded all Capytorio autopilot tutorials (`Starter Factory`, `Coal Power Plant`, and `Science & Labs`) to build in scoped Tutorial Free Build Mode (`withTutorialFreeBuild`), eliminating pocket-crafting stalls, hand-mining, and UFO/starter-item dependencies while preserving the player's own `Free Build Mode` setting untouched. *(Est. ~1.5d by hand / ~20m AI)*
- Scaled the Starter Factory tutorial's on-patch Iron and Copper mines across multi-column opposing drill arrays up to a full yellow belt (`24` drills at `13.2` ore/s, or patch saturation) paired with matched off-patch counter-flow Electric Furnace columns oriented radially outward away from the Landing Pad (`24`-tile protected outward expansion runways) so smelting lines can expand infinitely outward. *(Est. ~2d by hand / ~25m AI)*
- Accelerated Science & Labs and Starter tutorial planning by `15x`--`20x` (`planRedGreenScienceForEngine` `p50 = 363 ms`, down from `5.8 s`) via 2D `Int32Array` prefix-sum stamp search with deferred top-K instantiation, `O(1)` tech-gate and `O(4)` Lab verification ticks, `6`-tile intra-wing sibling clustering (preserving `>= 12`-tile foreign-district clearance), isolated underground belt compaction on long straight supply runs, and fast-fail Starter A* corridor routing (`Seed 10` cut `6.9x`). *(Est. ~2d by hand / ~25m AI)*

## [1.94.0] - 2026-12-08 ([#130](https://github.com/shthed/capygame/pull/130))

- Upgraded Capytorio Railways 2.0/2.1 signaling with 2D geometric crossing block merging on ground tracks and ramp ground-foots (while keeping elevated overpasses in independent blocks), 4-state `rail_chain_signal` (`green`/`yellow`/`red`/`blue` with blue circuit output and dynamic open-platform re-pathing), strict right-hand stop/signal binding with paired bidirectional one-way barriers, and sloped `rail_ramp` signal/stop exclusion. *(Est. ~2d by hand / ~25m AI)*
- Added straight-rail docking guards for `Cargo wagon`, `Locomotive`, `Artillery wagon`, and perpendicular `Fluid wagon` pumps, fixed multi-stack `Bulk inserter` / `Stack inserter` handoffs across wagons and `Captive kennel` feeders, and added 3D translucent 7-tile rolling-stock alignment guides (5 car slots) when hovering stops, signals, or rolling stock. *(Est. ~1.5d by hand / ~20m AI)*
- Added Train Stops 2.0 Priority (`0–255`), en-route-aware Train Limits (`L`), direct Red/Green circuit wiring (`Enable/disable`, `Set priority`, `Set train limit`, `Read train contents`, `Read stopped train T`, `Read train count C`), Named Train Groups, expanded Schedule Interrupts with `Ctrl+Click` / mobile `Go Here` 5-second temporary navigation, FFF-442 quality-scaled locomotives and wagons (up to 100 Cargo slots, 125,000 Fluid capacity, and +50% Artillery range), and Upgrade Planner in-place Worker Bee rolling-stock swaps that hold trains at stops without losing cargo or schedules. *(Est. ~3d by hand / ~35m AI)*

## [1.93.1] - 2026-12-08 ([#129](https://github.com/shthed/capygame/pull/129))

- Accelerated the unit-test runner (`scripts/run-unit-tests.mjs`) with V8 bytecode compilation caching (`NODE_COMPILE_CACHE`), auto-calibrated EMA per-suite LPT timing weights (`node_modules/.cache/capygame-unit-timings.json`), workload-aware multi-core worker scaling (up to 10 workers), transparent virtual within-file sharding for heavy Capytorio tutorial suites, accurate leaf-test counting, `--bail`/`-b` fail-fast worker termination, strict CLI flag validation, and slowest-suites telemetry. *(Est. ~1d by hand / ~18m AI)*
- Added an mtime-checked Node disk fast-path in `CapytorioData.ts` that hydrates from `public/data/capytorio/catalog-manifest.json` with automatic raw `.lua` fallback and explicit raw-Lua parser parity verification in `CapytorioCatalogSchema.test.ts`, and added memoized serialized checkpoints plus parallelizable per-seed tests in `CapytorioTutorialScience.test.ts` to cut redundant simulation preambles with zero coverage loss. *(Est. ~6h by hand / ~12m AI)*

## [1.93.0] - 2026-12-08 ([#128](https://github.com/shthed/capygame/pull/128))

- Added FFF-442 universal horizontal (`[H]`) and vertical (`[V]`) entity flipping across all inserters, `Pumpjack` corner nozzles, `Burner mining drill`, asymmetric multi-port fluid machines (`Oil refinery`, `Chemical plant`, `Biochamber`, `Electromagnetic plant`, `Cryogenic plant`, `Foundry`, `Thruster`, `Fusion reactor`, `Fusion generator`), fluid-active `Assembling machine 2`/`3`, and blueprints (while keeping train stops and rail signals non-flippable), moving Survey Beacon return to `Home` and Camera Mode toggle to `Shift+V`. *(Est. ~2d by hand / ~18m AI)*
- Implemented canonical FFF-442 inserter drop-lane selection (far vs near on perpendicular belts, right vs left on parallel belts without opposite-lane spill), `±0.22`-tile yellow drop-lane chevron indicators in Alt-mode and cursor placement previews, 100% pre-midpoint splitter input-half routing for inserter drops, `Spoiled first`/`Freshest first` inserter priority with spoilage preservation, and 8-way diagonal `Flamethrower turret` orientation with rear-corner L-junction passthrough ports. *(Est. ~2d by hand / ~20m AI)*
- Upgraded the Capytorio fluid and circuit networks with single-buffer filtered passthroughs, FFF-442 non-merging bidirectional mixing locks with pulsing Alt-mode warnings and one-click `Flush Conflicting Fluid` auto-merge, legal unidirectional smoothie pipes, buffer-volume-derived max flow and speed/productivity-scaled crafting output buffers (`> 12,000/s` on Legendary beaconed Foundries), `Pump` fluid filter pickers and leak-free circuit/unpowered check valves, direct Red/Green circuit wire fluid readouts on `Pipe` and `Pipe to ground`, and real-time animated pipe/tank segment gauges. *(Est. ~2.5d by hand / ~25m AI)*

## [1.92.0] - 2026-12-08 ([#127](https://github.com/shthed/capygame/pull/127))

- Guarded Capytorio hand-mining against pressurized fluid patches (`Crude oil`, `Sulfuric acid`, `Lithium brine`, `Fluorine`), `Uranium ore`, and `Tungsten ore` with throttled tool hints, fluid-well minimum-yield decay floors, resource-aware `[Q]` pipette selection, and finite persisted Swamp World marsh foraging spots. *(Est. ~1d by hand / ~10m AI)*
- Activated the full live fluid-to-barrel pipeline across all 9 barrelable fluids (18 `Fill`/`Empty` barrel recipes unlocked by `Fluid handling`), adding dynamic `Assembling machine 2`/`3` fluid output ports, zero-loss output-full backpressure holds, Factorio 1.1 and 2.0 blueprint fill-barrel import support, and full Inventory/filter picker visibility. *(Est. ~1.5d by hand / ~12m AI)*
- Enforced FFF-442 `Quality module` bans on asteroid reprocessing recipes, strict intermediate-only `Productivity module` rules across base/Space Age recipes and Recyclers (plus socketed Lab/Biolab productivity), automatic incompatible module ejection on recipe switches (to `Space platform hub` or protected deck spill in orbit), and full quality-tier preservation for socketed modules across modifiers, blueprints, saves, and refunds. *(Est. ~1.5d by hand / ~15m AI)*
- Upgraded Beeport construction ghosts and `Upgrade planner` swaps to preserve flipped orientation, quality tiers, combinator/splitter/train-stop settings, quality modules, and deferred circuit wires across Surface, Personal, and Vehicle Beeports, with layer-aware footprint AABB deduplication and same-variant quality upgrades. *(Est. ~1.5d by hand / ~15m AI)*

## [1.91.3] - 2026-12-08 ([#126](https://github.com/shthed/capygame/pull/126))

- Eliminated all 7 remaining Rollup circular chunk warnings across the main Capytorio bundle and background simulation workers by extracting stateless simulation constants and placeable/tile/module helpers into a pure `CapytorioSimConstants.ts` catalog leaf, moving `CapytorioSurfaceState.ts` into the catalog leaf, isolating `CapytorioBlueprintParamModal.tsx` as a standalone lazy UI modal, and routing shared worker collision/grid helpers into `worker-capytorio-shared`. *(Est. ~4h by hand / ~12m AI)*
- Hardened `scripts/verify-playstore-readiness.mjs` with a full-bundle static circular-chunk DAG detector across all `dist/assets/*.js` files, expanded isolated V8 ESM evaluation probes to cover all 49 core, feature, and worker entry chunks, and added fail-fast `exit` handling to the probe worker pool so circular-chunk TDZ regressions cannot slip past CI. *(Est. ~3h by hand / ~10m AI)*

## [1.91.2] - 2026-12-08 ([#125](https://github.com/shthed/capygame/pull/125))

- Fixed Capytorio underground belt lanes so a backed-up lane never blocks the opposite lane from flowing smoothly through entrance and exit hoods, with chain-parity entrance/exit pairing and open-half side-loading support. *(Est. ~4h by hand / ~10m AI)*
- Rebuilt the 3D Underground Belt model into distinct Factorio-shaped entrance and exit sloped armored hoods with an open side-loadable belt half, recessed depth-punched subterranean pit, and sloped animated conveyor ramp so items visibly descend underground and emerge rising out of the exit. *(Est. ~1d by hand / ~15m AI)*
- Fixed Capytorio splitter belt entry and 3D sorting mouths so items glide continuously off incoming belts into the splitter entrance and emerge smoothly from the exit mouths without popping or disappearing at the tile boundary. *(Est. ~4h by hand / ~10m AI)*

## [1.91.1] - 2026-12-07 ([#124](https://github.com/shthed/capygame/pull/124))

- Fixed Capytorio copy/cut/paste/deconstruct tool ergonomics so activating any clipboard or deconstruction tool clears the held item in hand (hiding stray power-pole wire/supply, fluid-port, and rail-signal previews), drag selection boxes and lassos stay anchored to their world-space starting corner while moving with WASD, and equipping/pipetting/placing items clears the current Inspect target so pressing Rotate (`R`) rotates only the ghost in hand rather than a previously selected building or belt. *(Est. ~4h by hand / ~12m AI)*

## [1.91.0] - 2026-12-07 ([#123](https://github.com/shthed/capygame/pull/123))

- Improved desktop and mobile controls: hid the mobile touch joystick circle when dragging with a desktop mouse, added right-click A* path-and-run movement around obstacles when right-click is not otherwise occupied, enabled WASD smart belt dragging and automatic underground belt tunneling when dragging across perpendicular belts, made desktop blueprint clicks build immediately with Factorio-style smart-drag tiling while preserving touch ghost positioning on mobile, allowed `[Q]` or inspecting to immediately clear copy/paste mode without pressing Escape, and added a mobile-friendly Inspect / Pipette toggle on the Quickbar Inspect button. *(Est. ~2d by hand / ~25m AI)*
- Streamlined the Capytorio and main HUD: reorganized the Menu with Settings first at top-left, uniform button sizing for World Generator and Alt-Mode, and removed the mode switcher and Organs & 3D Biology buttons; removed the top-left `Capys · Orbit` button, the Quickbar shortcut info bar, redundant Remote View header/Find controls (showing Return only while actively remotely viewing and Space Platforms only once built), and hid the weapons bar so Boop appears only when an attacking Sausage Dog is in range. *(Est. ~1d by hand / ~12m AI)*

## [1.90.0] - 2026-12-07 ([#122](https://github.com/shthed/capygame/pull/122))

- Added original Factorio name search aliases across every searchable Capytorio surface — Inventory, Crafting Workbench, Assembler recipe picker, Chest pocket filter, Technology List & 275-node DAG Tree, Capypedia catalog & Markdown documentation filter, Map Search (resources, placed buildings, active recipes, chest contents, and custom train stops), Blueprint Library search, and Blueprint Parameterization — so veteran Factorio players searching familiar terms (e.g. Roboport, Spidertron, Construction/Logistic robot, Kovarex, Vulcanus, Gleba, Fulgora, Aquilo, Nauvis, Yumako, Jellynut, Bioflux, Biter egg, Pentapod, Demolisher) immediately discover their renamed Capytorio replacements while keeping all UI copy, Lua data packs, and `catalog-manifest.json` 100% clean-room Capy-native via quarantined `CapytorioExternalIdCodec.ts`. *(Est. ~1d by hand / ~12m AI)*

## [1.89.0] - 2026-12-07 ([#121](https://github.com/shthed/capygame/pull/121))

- Completed Capytorio's clean-room lore and trademark rename across all 10 Lua data packs, precompiled catalog manifest, CapySol 3D orbits, multi-surface `CapytorioSaveEnvelope v1` state, and lazy planet chunks (`planets/{lava,swamp,zappy,penguin}/`, `mapgen/noiseWasm/`), introducing **Capys World**, **Lava World**, **Swamp World**, **Zappy World**, **Penguin World**, **Booped Planet**, **Cascade enrichment process**, **Beeport** / **Worker bee** / **Forager bee** / **Escort bees**, **Capytron**, **Yuzu melon**, **Lotus nut**, **Bio-nectar**, **Sausage pup**, **Swamp pup**, and **Swamp Dog** while preserving `Capytorio` branding and all external Wube Software / Factorio Wiki / Factoriopedia Online / `wube/factorio-data` reference links. *(Est. ~3d by hand / ~35m AI)*
- Quarantined 100% of external upstream prototype and planet ID translation into the zero-dependency pure leaf module `CapytorioExternalIdCodec.ts` (`feature-capytorio-catalog` / `worker-capytorio-catalog`) for full Factorio 2.0/2.1 Blueprint round-trip parity, Map Exchange strings, pasted Lua mod hydration, WASM noise evaluation, and Capypedia outbound links, enforced strict clean-room `CapytorioSaveEnvelope v1` validation, and added an automated lore-cleanliness CI guard (`scripts/verify-lore-cleanliness.mjs`) wired into `npm run verify:playstore`. *(Est. ~1.5d by hand / ~18m AI)*
- Upgraded 3D procedural silhouettes and 2D SVG icons for the golden hexagonal **Beeport**, striped flapping **Worker/Forager/Escort Bees**, Capybara-eared **Capytron** mech walker, and a new zero-allocation instanced colony of 3D tuxedo **Penguins** waddling along **Penguin World** ammonia ice shorelines and hopping excitedly as the Capybara approaches. *(Est. ~1.5d by hand / ~15m AI)*

## [1.88.0] - 2026-12-07 ([#119](https://github.com/shthed/capygame/pull/119))

- Introduced the greenfield **`CapytorioSaveEnvelope v1`** (`format: 'capytorio-save-envelope'`, `schemaVersion: 1`) persistence schema (`CapytorioSaveEnvelope.ts`, `CapytorioSerializer.ts`, `CapytorioStateGuard.ts`, `CapytorioFactoryEngine.ts`, `CapytorioUniverseManager.ts`), structurally separating precomputed `meta` (`totalMachineCount`, `surfaceIds`, `requiredTiers`), `universe` navigation pointers, shared `player` state, pure per-surface `surfaces[surfaceId]` snapshots, and optional `spacePlatforms` while cleanly dropping legacy `v1`--`v7` factory payloads and preserving outer `capy_game_save_v3` profile data (coins, DNA, Sanctuary buildings, cosmetics, and settings). *(Est. ~2.5d by hand / ~28m AI)*
- Eliminated cold-boot `structuredClone` overhead in `CapytorioStateGuard.ts`, unified lazy tier detection via O(1) `extractCapytorioRequiredTiers()` across `PlayStyleManager.ts`, switched background simulation worker checkpoints (`capytorioBackgroundSim.worker.ts`, `CapytorioBackgroundSimBridge.ts`) to pure `CapytorioSurfaceSnapshot` payloads with zero player-global duplication or recall hacks, and fixed multi-surface machine counting, single-stringify `importSaveBundleJson`, single-revision non-worker IndexedDB overflow commits, and UTF-8 compaction byte accounting across `ProgressionService.ts`, `SaveSyncMath.ts`, and `SaveStorageAnalyzer.ts`. *(Est. ~2d by hand / ~22m AI)*

## [1.87.4] - 2026-12-07 ([#120](https://github.com/shthed/capygame/pull/120))

- Fixed a production Rollup circular-chunk TDZ crash (`ReferenceError: Cannot access 'cr' before initialization` in `feature-capytorio-3d`) that prevented Capytorio (`#factory,0,0`) from loading after `v1.87.2` by keeping pure-math `CapytorioAdaptiveLod.ts` inside `feature-capytorio-mapgen` and `worker-capytorio-mapgen` so `feature-capytorio-mapgen` stays a strict DAG leaf with zero static imports from `feature-capytorio-3d`. *(Est. ~2h by hand / ~8m AI)*
- Added a permanent static `feature-capytorio-mapgen` leaf check plus an isolated V8 ESM evaluation probe across all 29 lazy feature and worker chunk entry points inside `scripts/verify-playstore-readiness.mjs` so every local build and CI run catches Rollup circular-chunk TDZ crashes automatically before deployment. *(Est. ~3h by hand / ~10m AI)*

## [1.87.3] - 2026-12-07 ([#118](https://github.com/shthed/capygame/pull/118))

- Organized the **Infinite Zoom** (`7` files) and **Forest Mini-Games** (`4` files) subsystems into dedicated sibling folders `src/capygame/universe/` (`SeamlessUniverseSimulator.ts`, `UniverseShaders.ts`, `CosmicUniverseBuilder.ts`, `ForestMicroDioramaBuilder.ts`, `forestMicroSpecimens.ts`, `ui/CapyScaleAtlasAndOptics.tsx`) and `src/capygame/forest/` (`ForestDistrictBuilders.ts`, `ForestPlacementMath.ts`, `ui/CapyForestMenuDrawer.tsx`) via `git mv`, symmetrical with `src/capygame/capytorio/`. *(Est. ~3h by hand / ~8m AI)*
- Added `@universe/*` and `@forest/*` path aliases (`tsconfig.json`, `vite.config.ts`) and strictly types-only `index.ts` barrels while preserving exact cold-boot `capy-shared-core` and lazy chunk splits, updating `scripts/test-changed.mjs`, `scripts/run-unit-tests.mjs`, and living docs (`GAME.md`, `AGENTS.md`). *(Est. ~2h by hand / ~5m AI)*

## [1.87.2] - 2026-12-07 ([#117](https://github.com/shthed/capygame/pull/117))

- Organized all 148 **Capytorio** source, test, worker, and UI files into clean domain folders under `src/capygame/capytorio/` (`core/`, `sim/`, `networks/`, `rail/`, `dogs/`, `space/`, `planets/`, `mapgen/`, `render/`, `tutorial/`, `ui/`, `workers/`) with `git mv` history preservation while keeping unique `Capytorio*`/`Factorio*` filenames intact. *(Est. ~1d by hand / ~12m AI)*
- Added the `@capytorio/*` path alias (`tsconfig.json`, `vite.config.ts`) and a strictly types-only `src/capygame/capytorio/index.ts` barrel so `src/capygame/` consumers import Capytorio exclusively through `@capytorio/index`, `@capytorio/CapytorioStateGuard`, `@capytorio/CapytorioModuleLoader`, `@capytorio/CapytorioHostBridge`, or lazy UI shims, while updating Vite main/worker `manualChunks`, `scripts/test-changed.mjs`, and living docs (`CAPYTORIO.md`, `GAME.md`, `THIRD_PARTY_LICENSES.md`, `AGENTS.md`). *(Est. ~4h by hand / ~8m AI)*

## [1.87.1] - 2026-12-07 ([#116](https://github.com/shthed/capygame/pull/116))

- Fixed **Capytorio** off-thread background simulation (`capytorioBackgroundSim.worker.ts`, `CapytorioBackgroundSimBridge.ts`, `CapytorioUniverseManager.ts`) so inactive offloaded planets asynchronously load and step their Nauvis Sausage Dog, Vulcanus/Fulgora/Gleba/Aquilo planet kernel, and Rail/Vehicle extensions through an async FIFO queue, guard recalls with a monotonic `offloadGeneration` token, and dispose the idle worker once the last offloaded surface is extracted. *(Est. ~1.5d by hand / ~18m AI)*
- Fixed multi-planet shared player state persistence (`CapytorioFactoryEngine.ts`, `CapytorioUniverseManager.ts`) so `heroWeaponLoadout`, `equipmentGrid.shieldHp`, and deeply cloned `blueprintLibrary` sub-arrays (`wires`, `tiles`, `rails`, `schedules`, `parameters`, `bookPath`, and entry configs) survive `switchActiveSurface()` and `serializeUniverse()` without aliasing or child duplication; standardized IndexedDB overflow byte checks on UTF-8 `TextEncoder` (`FactoryIdbConstants.ts`, `FactoryIndexedDbStore.ts`, `factorySave.worker.ts`, `ProgressionService.ts`) with cached `IDBDatabase` handles and `onversionchange` cleanup; and removed legacy `wx >= 500` Earth continental-shelf remnants (`ContiguousWorldTopology.ts`, `scripts/test-capygame.mjs`). *(Est. ~1.5d by hand / ~18m AI)*
- Rebalanced Vite main and worker chunks (`vite.config.ts`) by extracting `feature-capytorio-networks`, `feature-capytorio-save`, `worker-capytorio-{mapgen-data,networks,save,dogs,rails,planet-*}`, and standalone lazy HUD shims (`CapytorioRemoteViewBar`, `CapytorioMapSearchPanel`, `CapytorioVictoryBanner`) well below the `500 KB` budget, and added the zero-runtime `CapytorioHostBridge` interface replacing `host: any` in `CapytorioPlayController.ts` (also fixing latent `universe.listSurfaces()` tier-attachment calls). *(Est. ~1d by hand / ~14m AI)*

## [1.87.0] - 2026-12-07 ([#115](https://github.com/shthed/capygame/pull/115))

- Expanded **Capytorio**'s **Science & Labs (Autopilot)** tutorial through full **Stage 3 Oil Processing & Chemical (Blue) Science** (`CapytorioTutorialScienceStage3Planner.ts`, `CapytorioTutorialScienceRunner.ts`, `CapytorioTutorialDirectorBar.tsx`): Stage 3A places and powers a `3x3` `Pumpjack` on Crude Oil to naturally unlock Factorio `2.1`'s `oil_processing` trigger technology, and Stage 3B builds an `Oil refinery` + `Sulfur`/`Plastic` chemical complex (with underground Crude Oil and Water pipelines), `Advanced circuit` (Red Circuit) cell, self-contained 50/25/25 Iron-balanced `Engine unit` cell, and `Chemical science pack` assemblers feeding a 4-color `12x9` Lab array (`Red`, `Green`, `Military`, `Blue`) with live Director Bar `Blue` telemetry and generalized tech-gate controls. *(Est. ~3d by hand / ~35m AI)*
- Added **infinite in-place Lab & Science Wing scaling** (`planScienceInPlaceExpansionForEngine`, repeatable `6x9` `+2` Lab and 2-assembler Red/Green/Military/Blue wing extension slices spliced cleanly along protected runways on tutorial re-run), **smart Coal Power headroom auditing** (`evaluateSciencePowerHeadroom`, lazily invoking `CapytorioCoalPowerTutorialRunner` when planned science load exceeds `78%` grid capacity), and `--mode=science` / `--mode=all` multi-seed coexistence support in `scripts/soak-capytorio-tutorials.mjs`. *(Est. ~2d by hand / ~20m AI)*
- Fixed two authentic Factorio `2.1.26` engine parity bugs and hardened tutorial belt/fluid routing: powered `Pumpjack`s now emit `mine-entity` trigger events in `CapytorioFactoryEngine.ts` (unlocking `oil_processing` and Aquilo geyser trigger techs naturally), `Electric mining drill` / `Big mining drill` only expose `sulfuric_acid` fluid connectors when covering `uranium_ore` (unblocking adjacent Water/Oil pipes beside Coal/Iron/Copper drills), `routePipeWithUndergrounds` + `checkFluidMixingForPlacement` accept `expectedFluidId` while `findExistingWaterPipeTaps` uses canonical rotated entity ports, and `routeBeltWithTunnels` avoids dead-end foreign belt/exit/splitter/inserter discharge tiles to eliminate cross-contamination. *(Est. ~1.5d by hand / ~18m AI)*

## [1.86.4] - 2026-12-07 ([#114](https://github.com/shthed/capygame/pull/114))

- Froze static child matrices across **Forest Games** (`ProceduralFruitTree` trunks/branches/foliage, `DachshundCaboose` rigid parts, `CapyHomePool` masonry/lantern, `SanctuaryChronoPad`, and non-trampoline Sanctuary buildings), paced `prewarmOccluderShaderPrograms()` to 120 ms idle slices, and guarded `syncUfoDomDataset()` writes to cut per-frame matrix CPU and style churn. *(Est. ~1.5d by hand / ~15m AI)*
- Added zero-count `InstancedMesh` auto-culling in `CapytorioMeshBuilder.ts` (hiding empty belt/bot/proxy/blueprint/search/fallen-tree pools until populated) and widened Capytorio terrain-deck snap hysteresis from `4` to `8` tiles to halve rebuilds during active panning. *(Est. ~1d by hand / ~10m AI)*
- Eliminated cold-boot Equirectangular-to-PMREM shader double-compilation on `chronoVessel.root`, deferred Hero Capybara synthesis out of deep-space Infinite Zoom boot until surface entry or scale `<= 2.5`, and moved initial `AudioService` `AudioContext` setup to `requestIdleCallback` so Windows WASAPI enumeration never blocks mode-switch mounts. *(Est. ~1d by hand / ~10m AI)*

## [1.86.3] - 2026-12-07 ([#113](https://github.com/shthed/capygame/pull/113))

- Eliminated governor-induced mid-session WebGL2 shader recompile storms by replacing adaptive Tier 5/6 `shadowQuality` mutations (`pcf_soft` -> `pcf` -> `off`) in `FramePerformanceGovernor.ts` and `HardwareGpuEngine.ts` with zero-recompile `shadowThrottleMode` (`half_res` 1024px every 2nd frame at Tier 5 and `paused` `shadowMap.autoUpdate = false` at Tier 6) while keeping `shadowMap.type` and `USE_SHADOWMAP` constant across adaptive scaling. *(Est. ~1.5d by hand / ~15m AI)*
- Reduced cold-entry shader variant compilation in **Capytorio** and **Forest Games** by culling zero-count combat/dog `InstancedMesh` pools in `CapytorioSausageDogRenderer.ts` until populated and unifying PBR `map` texture slots across brass/copper/belt materials (`CapytorioMeshBuilder.ts`) and Capybara muzzle/underbelly materials (`CapyModelGenerator.ts`) via shared `1x1` neutral white `DataTexture`s. *(Est. ~1d by hand / ~12m AI)*

## [1.86.2] - 2026-12-07 ([#112](https://github.com/shthed/capygame/pull/112))

- Removed the 4 player-following sky god-ray cones (`CrepuscularGodRays`) and their shader from `AaaWorldVfxEngine.ts`, eliminating distracting floating light streaks across Capytorio and Forest Games while saving 4 additive draw calls and a shader program. *(Est. ~1h by hand / ~3m AI)*

## [1.86.1] - 2026-12-07 ([#111](https://github.com/shthed/capygame/pull/111))

- Eliminated WebGL2 shader recompile storms across mode switches by replacing the two Forest `THREE.PointLight` instances (`ChronoVesselRig` beacon and Home Pool lantern) with zero-light-cost additive glow meshes, keeping `DirectionalLight.castShadow` consistent while disabling `renderer.shadowMap.autoUpdate` in Infinite Zoom, exempting one-time shader-compile frames from 60 FPS governor shadow downgrades, deferring `AudioService` `AudioContext` initialization off the click handler, and rate-limiting idle Infinite Zoom warmup to 1 shader compile per 120 ms idle slice. *(Est. ~2d by hand / ~20m AI)*
- Accelerated **Capytorio** cold entry with tiered lazy module loading in `CapytorioModuleLoader` (loading Starter Nauvis Core first while deferring Rails/Vehicles, Space Platforms, 4 alien planets, and the 180 KB Capypedia chunk until needed or required by a save), a build-time precompiled `catalog-manifest.json` with live `.lua` fallback and Mod tab reload, and worker-first coarse terrain deck initialization. *(Est. ~2.5d by hand / ~25m AI)*
- Overhauled **Forest Games** frame pacing by instancing clouds, pool boulders, Spore lily pads, and corals, freezing static Capybara child matrices, culling the duplicate Infinite Zoom woodland grove during ground play, hydrating non-active Forest districts lazily by proximity or mode switch, and adding shallow-equality telemetry guards plus GPU `scaleX` combo bars to stop background React HUD churn. *(Est. ~2d by hand / ~20m AI)*

## [1.86.0] - 2026-12-06 ([#110](https://github.com/shthed/capygame/pull/110))

- Modularized **Capytorio**'s autopilot tutorials around a shared zero-Three.js runtime core (`CapytorioTutorialRunnerCore.ts`: contracts, pacing, `TutorialHeroNavigator`, `TutorialUndoJournal`, `TutorialSmartBeltExecutor`, `TutorialSmartPipeExecutor`, `syncTutorialAutopilotEngineState`, and `TutorialBeltOrangeCleaner` that automatically scoops fallen tree oranges off conveyor belts into the player's pocket to prevent jams) and split tutorial code into 4 lazy Vite chunks (`feature-capytorio-tutorial-core`, `feature-capytorio-tutorial-starter`, `feature-capytorio-tutorial-coal`, and `feature-capytorio-tutorial-science`), severing cross-tutorial static imports. *(Est. ~2d by hand / ~20m AI)*
- Added the live cross-tutorial Factory Zone, Runway & Module Spacing Planner (`CapytorioTutorialZonePlanner.ts`) so Starter, Coal Power, Science, and future stage tutorials detect each other's districts and expansion runways directly from the live engine, maintain a default `>= 12`-tile breathing room between modules (expanding search radius outward before stepping down gracefully on cramped seeds), softly steer belts/pipes around foreign expansion runways, and preserve Coal Power's `3x15` expansion lane even after Science completes. *(Est. ~2d by hand / ~20m AI)*
- Hardened shared tutorial spatial/routing reliability across all seeds: added full `canFootprintFit` cliff/landfill/kennel parity beyond `r >= 42` in `SpatialCore`/`Routers`/`PowerRouter`, prevented collinear same-direction underground belt interleaving (`reserveBeltTunnelSpans`), fixed shared pole-budget accounting and `military_science_pack` tech-tree gating in Science, and added orientation-agnostic rotated Lab detection for Stage 2 re-runs. *(Est. ~1.5d by hand / ~15m AI)*

## [1.85.0] - 2026-12-06 ([#109](https://github.com/shthed/capygame/pull/109))

- Expanded **Capytorio**'s technology tree to all **275** canonical Factorio `2.1.26` Base + Quality + Elevated Rails + Space Age technologies (`199` in `technologies-base.lua`, `76` in `technologies-space-age.lua`, `0` upcoming, `0` cycles, `32` gameplay trigger techs, `25` repeatable/infinite upgrade families, and 100% pinned `wube/factorio-data` `2.1.26` Capypedia links) while relocating `CapytorioTriggerTechs.ts` into `feature-capytorio-catalog` so Nauvis triggers (`steam_power`, `electronics`, `oil_processing`) work from tick 1 without loading Space Age chunks. *(Est. ~2.5d by hand / ~25m AI)*
- Added the unified 25-family technology modifier engine (`CapytorioTechModifiers.ts`) enforcing Factorio `2.1`'s strict `+300%` per-recipe productivity cap across all repeatable productivity technologies (`steel_plate_productivity`, `rocket_part_productivity`, `research_productivity`, `mining_productivity_4`, etc.), additive `v7` save migration (`modules_2`, `power_armor_equipment`, transitive ancestor auto-grant, `repeatableTechLevels`, and 7-slot `researchQueue`), and cross-planet research state sync. *(Est. ~2d by hand / ~20m AI)*
- Added an interactive pan/zoom **Visual Technology Tree DAG** (`CapytorioTechTreeDag.tsx` + `CapytorioTechDagLayout.ts`, isolated in lazy `12 kB` chunk `feature-capytorio-dag-graphs`) accessible via the **List / DAG Tree** toggle in the Technology drawer, featuring 7 planet filter tabs (`All (275)`, `Nauvis`, `Space`, `Vulcanus`, `Fulgora`, `Gleba`, `Aquilo`), status color coding, `Trig` / `Lv N` badges, bottom node inspector, and a `v7`-persisted **7-Slot Research Queue** with automatic ancestor queueing and dependent pruning. *(Est. ~2d by hand / ~20m AI)*

## [1.84.0] - 2026-12-06 ([#108](https://github.com/shthed/capygame/pull/108))

- Completed **Capytorio**'s full Factorio `2.1.26` handheld arsenal and throwable capsule catalog (`12` new items & recipes bringing live recipes to `317`): all `8` handheld weapons (`Pistol`, `Submachine gun`, `Shotgun`, `Combat shotgun`, `Flamethrower`, `Rocket launcher`, `Tesla gun`, `Railgun`) and all `7` non-lethal throwable capsules (`Grenade`, `Cluster grenade` with `7` radial sub-bursts, `Citrus repellent capsule` [`poison-capsule`], `Slowdown capsule`, and `Defender`/`Distractor`/`Destroyer` escort drone capsules), backed by dedicated SVG icons and verified Factorio `2.1.26` Capypedia source links. *(Est. ~2d by hand / ~20m AI)*
- Added a zero-allocation SoA combat projectile, lingering cloud, and escort drone engine (`CapytorioCombatProjectilePool.ts` in `feature-capytorio-dogs`) with pooled 3D instanced rendering in `CapytorioSausageDogRenderer.ts`: `Slowdown capsule` clouds apply `30 s` `25%`-speed stickers across Nauvis Sausage Dogs, Vulcanus Lava Dogs, and Gleba Marsh Hounds; `Citrus repellent capsule` clouds gently steer raiding dogs into retreat with zero building damage; and `Defender` (`1` orbiter), `Distractor` (`3` stationary laser turrets), and `Destroyer` (`5` electric-beam orbiters) drones honor the `followerRobotCap` (`15`). *(Est. ~2.5d by hand / ~25m AI)*
- Added a `version: 7`-persisted **3-Slot Hero Weapon + Ammo Bar** to the on-foot combat HUD (`[Tab]` to cycle slots, `[Space]` or holdable **Fire / Boop** button to shoot compatible pocket ammo with seamless fallback to melee Boop when unarmed/out of ammo, plus tap-to-throw ground targeting for all `7` capsules and ballistic `Atomic bomb` rocket launches). *(Est. ~1.5d by hand / ~15m AI)*

## [1.83.0] - 2026-12-06 ([#107](https://github.com/shthed/capygame/pull/107))

- Unified **Capytorio**'s Personal Armor (`Modular` 5x5, `Power` 7x7, `Power MK2` 10x10, `Mech` 10x12) and Vehicle (`Tank` 6x8, `Spidertron` 10x6) Equipment Grids across all `16` Factorio `2.1.26` modules (adding `Personal battery MK3`, `Toolbelt equipment`, `Energy shield MK2`, `Personal laser defense`, and `Discharge defense`, plus an interactive 2D CSS Grid equipment editor in the Inventory drawer and Vehicle Inspector with keyboard spatial navigation and one-tap auto-fit). *(Est. ~2d by hand / ~22m AI)*
- Wired live runtime behaviors for all equipment modules and targeting remotes: **Personal Roboports** build nearby ghosts, repair damaged buildings, and clear marked cliffs around the hero; **Energy Shields MK1/MK2** recharge from grid batteries, persist in `version: 7` saves, and absorb Fulgora lightning hero shock hops; **Nightvision** lifts nocturnal ambient lighting; **Personal Laser Defense** (`15 m`) and **Discharge Defense** (`8 m` pulse + `Discharge defense remote`) non-lethally shoo raiding Sausage Dogs across Nauvis, Vulcanus, and Gleba; and **Artillery targeting remote** calls non-lethal artillery strikes onto any tile. *(Est. ~2d by hand / ~20m AI)*
- Added `1x1` non-lethal **Land mine** cushioned boop-pad traps (custom 3D octagon mesh, walkable non-solid collision, `5 m` AoE non-lethal boop + dry-land item pop, and automatic construction ghost rebuild, bringing live placeables to `112` and live recipes to `305`), all `7` remaining Factorio `2.1.26` ammo variants (`Shotgun`/`Piercing shotgun` shells, `Explosive`/`Uranium`/`Explosive uranium` cannon shells, `Explosive rocket`, and non-lethal 35-tile `Atomic bomb` mega-boop), a 3-weapon Tank HUD toggle (`Cannon` / `Flamer` / `SMG`), Gleba `Rocket turret` `Explosive rocket` support, and multi-planet vehicle targeting. *(Est. ~1.5d by hand / ~18m AI)*

## [1.82.0] - 2026-12-06 ([#106](https://github.com/shthed/capygame/pull/106))

- Expanded **Capytorio**'s Factorio `2.1.26` Space Age industrial catalog with `13` newly added live items (`Refined hazard concrete`, Gleba `Artificial`/`Overgrowth` soils, `Blueprint`/`Blueprint book`/`Deconstruction`/`Upgrade` planners, `Red`/`Green`/`Copper` wires, and `Cliff explosives`) and `43` new live industrial recipes (`292` total live recipes covering Vulcanus Foundry casting and `500 C` `Acid neutralisation`, Gleba Biochamber nutrient/bacteria/soil/husbandry chains including `Biter egg` in `Captive kennel`, orbital asteroid reprocessing and advanced crushing/thrusters, and Aquilo `Ammonia rocket fuel`), backed by multi-category crafting resolution, `independent_probability` parsing, dedicated SVG slot icons, and verified Factorio `2.1.26` Capypedia source links. *(Est. ~2d by hand / ~20m AI)*
- Added a unified per-surface **Surface Tile Overlay Layer** across all `12` paintable tile kinds (`Landfill`, `Stone brick`, `Concrete`, `Hazard concrete`, `Refined concrete`, `Refined hazard concrete`, `Ice platform`, `Foundation`, and Gleba `Artificial`/`Overgrowth` soils) with 3D instanced decals, orbital clipmap painting, authentic `130%/140%/150%` on-foot and Car/Tank speed bonuses, water-buildability rules, Gleba Agricultural tower overgrowth orchard support, blueprint tile import/export, and `version: 7` persistence. *(Est. ~2d by hand / ~20m AI)*
- Enabled authentic **Procedural Cliffs** across Nauvis, Vulcanus, Gleba, and Fulgora via `factorio-mapgen` (`cliffFrequency`/`cliffRichness` Map Exchange String round-trips, zero cliffs on Aquilo, guaranteed starting-sanctuary clearance with zero ore/water overlap, planet-themed 3D instanced rock walls, hero/vehicle/building collision with `Rail ramp`/`Rail support` allowance, `Cliff explosives` + Construction robot clearing, and `version: 7` `clearedCliffs` persistence). *(Est. ~2.5d by hand / ~25m AI)*

## [1.81.0] - 2026-12-06 ([#105](https://github.com/shthed/capygame/pull/105))

- Upgraded **Capytorio** blueprint import and export to full **Factorio 2.0/2.1 Space Age parity** inside a new lazy `feature-capytorio-blueprints` chunk: registered all `43` previously unmapped live Capytorio buildings (`111/111` bidirectional entity parity) plus the `captive-biter-spawner` <-> `captive-sausage-dog-kennel` alias, bumped export strings to Factorio `2.0/2.1` headers with `16`-direction and elevated rail geometry (`straight`, `half-diagonal`, `curved-a/b`, `elevated-*`, ramps, supports), fixed per-tier underground belt pairing (`5/7/9/11` tiles with explicit `input`/`output` preservation), and added lossless round-trips for entity/recipe/filter `quality`, Factorio 2.0 `items` module insert plans, top-level `wires` (`1..6`), combinator/lamp/speaker/display/logistic-chest `control_behavior`, train `schedules`/`group`/`interrupts`, `tiles`, `snap-to-grid`, nested `blueprint_book` hierarchies, and `parameter-0..9` substitution with an interactive parameter modal on paste. *(Est. ~3d by hand / ~25m AI)*
- Upgraded Capytorio's circuit and electric networks to honor Factorio 2.0 combinator input/output wire terminals (`1/2` input vs. `3/4` output, enabling 1-tick self-feedback combinator clocks) and explicit copper pole/power-switch links (`5/6`), persisted cleanly in `version: 7` saves. *(Est. ~1d by hand / ~10m AI)*

## [1.80.0] - 2026-12-06 ([#104](https://github.com/shthed/capygame/pull/104))

- Made **Capytorio** fully playable on desktop with just the mouse (matching mobile touch ergonomics so you never need to touch the keyboard): left-dragging in Hand/Inspect, regular building tools, vehicles, trains, UFO flight, or Remote View activates the smooth floating virtual joystick, middle-dragging moves anywhere with any tool, right-dragging on empty ground moves while keeping linear smart-drag tools equipped, quick right-click on empty ground (or clicking an already-selected Quickbar slot) clears back to Hand/Inspect, and 3D Chase camera splits left-drag to walk and right-drag to orbit. *(Est. ~1d by hand / ~12m AI)*
- Added keyboardless mouse/touch hold controls across Capytorio HUD surfaces: press-and-hold continuous firing on the vehicle **Fire** button, a holdable **Boost** button during UFO air flight, and right-click counter-clockwise 90-degree rotation on Quickbar and Blueprint rotate buttons. *(Est. ~3h by hand / ~5m AI)*

## [1.79.0] - 2026-12-06 ([#102](https://github.com/shthed/capygame/pull/102))

- Upgraded Capytorio turret defense so Laser turrets emit continuous, rapid-fire 3D beams that pop all stolen items off Sausage Dogs and immediately extinguish when a dog retreats, while Gun, Laser, Flamethrower, Tesla, Rocket, and Railgun turrets intelligently split targets across separate enemies in range and never fire on retreating dogs. *(Est. ~1d by hand / ~12m AI)*
- Added a **Deconstruct** mode (`[Alt+D]`) to the Copy/Cut/Paste toolbar with independent **Buildings**, **Trees** (mass chopping), and **Ground Items** (collecting fallen items without touching belt items) toggles, and enabled dropped items and fruit falling from chopped trees to land directly onto transport belts and ride downstream like inserter-placed items. *(Est. ~1.5d by hand / ~18m AI)*
- Refined Capybara underground belt suction so players only enter an underground belt when sitting idle and dragged in by a moving belt, and attempting to move while inside immediately exits from the exit belt; added an FFF-426-inspired **Map Search** tool (`[Ctrl+F]` or Remote View **Find**) to search ore patches, oil fields, buildings, assemblers by active recipe, train stops, and chests with 3D highlight beacons and live-updating pinned resource counts. *(Est. ~2d by hand / ~25m AI)*

## [1.78.0] - 2026-12-06 ([#103](https://github.com/shthed/capygame/pull/103))

- Cleanly split **Earth** (`1.00 AU`, Forest Games home world with Moon and procedural blue-marble globe) and **Nauvis** (`1.24 AU`, Capytorio starting planet rendered 100% with Factorio mapgen and zero Forest hemisphere), replacing the legacy opposite-hemisphere toggle with a 6-planet CapySol orbital navigation bar (`Vulcanus`, `Earth`, `Nauvis`, `Gleba`, `Fulgora`, `Aquilo`) and full 3-phase interplanetary UFO transfers between Nauvis (or any Space Age world) and Earth. *(Est. ~1.5d by hand / ~25m AI)*
- Strictly isolated Capytorio Factory mode from Earth's Forest Games so booting or playing Capytorio never shows or loads `ForestDistrictBuilders`, the `4.24 MB` Rapier3D physics worker, Earth PBR textures, Alpine mountains, Woodland grove, or the legacy Forest ocean (`camera.position.x < 680`) unless the player explicitly flies their UFO to Earth and lands. *(Est. ~1d by hand / ~15m AI)*

## [1.77.1] - 2026-12-06 ([#101](https://github.com/shthed/capygame/pull/101))

- Fixed WebGL2 `GL_INVALID_VALUE` errors during async PBR texture upgrades by disposing `2x2` placeholder storage before resizing `DataTexture`s, eliminated multi-second D3D11 shader recompile stalls by restricting `RectAreaLight` to the `ultra` preset and deduplicating shader warmup by program signature, froze static archipelago matrices and hidden Forest NPC matrix updates, and switched scale-band thumbnails to non-blocking async `toBlob`. *(Est. ~1.5d by hand / ~20m AI)*
- Plugged confirmed WebGL, worker, and memory leaks across Sanctuary placement ghosts, Capytorio per-instance machine materials and inactive machine pools, fallback terrain preview workers, `SeamlessUniverseSimulator` diorama disposal, `AudioService` lifecycle listeners, and derived item metadata caches; optimized Capytorio empty bot/circuit ticks, revision-gated static rail rendering, conditional fluid pipe uploads, lazy terrain kernel compilation, and `CapyGameView`/`CapytorioHud` memoization and pointermove layout caching. *(Est. ~1d by hand / ~15m AI)*

## [1.77.0] - 2026-12-05 ([#100](https://github.com/shthed/capygame/pull/100))

- Brought **Capypedia** to **100% live (`379/379` entries, zero `UPCOMING` badges remaining)** by implementing the final four missing Factorio 2.1.26 items with full gameplay, `v7` persistence, HUD inspector controls, and `THREE.Box3`-verified 3D silhouettes (`84` total): `Portable fusion reactor` (`4x4` personal & Tank/Spidertron equipment grid, `2.5 MW` continuous day/night power, unlocked by `Fusion reactor` tech), `2x2` `Power switch` (manual and circuit-controlled copper breaker bridging/isolating adjacent electric pole networks within `9m` with red/green status LED), `1x1` `Programmable speaker` (`2 kW` draw, rising-edge circuit alert events, Web Audio musical pitch synth, and HUD `Test Chime` / `Cycle Pitch` controls), and `1x1` `Display panel` (conditional circuit icon/label rules, strongest-signal fallback, Alt-Mode icon rendering, and HUD icon presets), while promoting all `7` already-implemented stale-metadata entries (`Nuclear fuel`, `Circuit network`, `Quality module`, `Nuclear power`, `Kovarex enrichment process`, `Module tier 2 & 3`, and `Logistic system`) to live (`111` live placeables, `249` live recipes, `74/74` live technologies). *(Est. ~3d by hand / ~25m AI)*

## [1.76.0] - 2026-12-05 ([#98](https://github.com/shthed/capygame/pull/98))

- Added a **Max Sausage Dog Length** gameplay slider (`2`–`63` segments, default `24`) in **Settings -> Capytorio** so players can configure how long Meadow Sausage Dogs grow before heading home, with live runtime cap enforcement, full `64`-node PBD spine support, and `version: 7` save persistence. *(Est. ~4h by hand / ~8m AI)*
- Upgraded wild **Sausage Dog Kennels** into interactive chests: returning full dogs now walk into the south Kennel doorway and disappear inside segment-by-segment while depositing all carried items into the Kennel chest (collectible via the Kennel Inspector UI, walking nearby, pressing `[E]`, or adjacent Inserters, and preserved on Gleba wild kennel capture). Kennels grow visually in proportion to fullness, warm toward treasure gold, and spawn progressively more dogs as they fill until reaching their `200`-item soft limit—at which point spawning pauses and a pulsing golden ground halo, floating `!` 3D beacon, and clickable HUD alert prompt the player to collect their items, while returning dogs still enter and overfill freely with no hard cap. *(Est. ~2d by hand / ~25m AI)*

## [1.75.0] - 2026-12-05 ([#99](https://github.com/shthed/capygame/pull/99))

- Added a **Capytorio Performance** Capypedia guide (`capytorio_performance`) documenting all Graphics settings, Capytorio dynamic zoom-out Level of Detail presets/sliders/6-tier FPS shedding, Auto Opt & Simulation UPS, and how per-alert CPU/GPU diagnostic reports work and what every section means. *(Est. ~6h by hand / ~10m AI)*
- Removed the redundant "Select any specific line / Select All" helper bar from the Alert Diagnostic & Debug Log modal and added a direct **Capytorio Performance Guide** button linking straight into Capypedia. *(Est. ~2h by hand / ~5m AI)*

## [1.74.1] - 2026-12-05 ([#97](https://github.com/shthed/capygame/pull/97))

- Upgraded Capytorio pause (`[P]` or **Menu -> Pause**) to a non-blocking interactive simulation freeze: instead of displaying the full-screen blurred **Simulation Paused** modal, Capytorio now shows only a small amber paused icon button in the top-right corner (tap or press `[P]` to resume) and freezes belts, inserters, production, power/fluid/heat/day-night ticks, trains/vehicles, bots, Sausage Dogs, fallen trees, and machine animations while keeping camera orbit/pan/zoom, walking, Remote View, inspection, building, rotating, demolishing, blueprints, and Undo/Redo fully usable. *(Est. ~6h by hand / ~12m AI)*

## [1.74.0] - 2026-12-05 ([#96](https://github.com/shthed/capygame/pull/96))

- Added full per-alert CPU/GPU diagnostic report capture for every frame-drop performance alert (zero allocation on healthy frames; automatically upgrades grouped alerts when a worse spike occurs), recording the exact spike-frame CPU phase & nested Capytorio sub-phase breakdown, rebuild counters fired on that frame, bottleneck classification, primary CPU/GPU culprit summary, rolling 60-frame profiler analysis, scene/Capytorio context, and GPU draw/VRAM snapshot. *(Est. ~1d by hand / ~15m AI)*
- Made every performance alert row in the Performance & FPS Governor popover tappable to open its full diagnostic report in the scrollable debug viewer (with text selection and one-tap Copy), displayed the primary CPU/GPU culprit directly on each alert card, and updated the per-row copy button to copy the alert's full diagnostic report. *(Est. ~4h by hand / ~10m AI)*

## [1.73.1] - 2026-12-05 ([#95](https://github.com/shthed/capygame/pull/95))

- Fixed zoomed-out belt and thin-geometry aliasing by keeping real WebGL2 hardware MSAA active (`4x` on High/Ultra, `2x` on Balanced) even when SSAO depth capture is enabled (via WebGL2 `resolveDepthBuffer` on `sceneCaptureTarget`), suppressing CAS sharpening amplification on harsh 1px high-contrast edges before FXAA, and enabling full trilinear mipmapping with `16x` anisotropic filtering on both Capytorio belt albedo and ribbed bump textures. *(Est. ~4h by hand / ~10m AI)*

## [1.73.0] - 2026-12-05 ([#93](https://github.com/shthed/capygame/pull/93))

- Completed Capytorio Milestone 4 with full **Aquilo & Shattered Planet Endgame** gameplay in a new lazy `feature-capytorio-planet-aquilo` chunk: 2-step Ammonia Ocean layering (`Ice platform` + `Concrete`/`Refined concrete`) and 1-step `Foundation`, `< 30 C` entity freezing and orthogonal 1-tile `>= 30 C` `Heat pipe` / `Heating tower` thermal thaw grids drawing pinned Factorio heating kW, `5x5` `Cryogenic plant` (`8` module slots, `2.0x` speed, `Fluoroketone` hot/cold closed cooling loops, Aquilo-locked `Cryogenic science pack`), direct-coupled `6x6` `Fusion reactor` (`10 MW` startup draw, proportional `40 GJ` `Fusion power cell` burn, `+100%` neighbor bonus) -> `3x5` `Fusion generator` (`50 MW` + `Fluoroketone (hot)` exhaust), `3x5` `Railgun turret` (`40`-tile range, `1,000` piercing damage), `Solar System Edge` (`100,000 km`, `1%` solar, non-blocking Space Age Victory Banner) -> `Shattered Planet` (`4,000,000 km`, `Promethium asteroid chunk` shattering & zero-gravity `Promethium science pack`, reversible `25%`-floor wear restored by Repair packs/bots, and infinite `Research productivity`), plus `4` new dedicated `THREE.Box3`-verified 3D silhouettes (`81` total) and `v7` persistence. *(Est. ~2.5w by hand / ~35m AI)*
- Fixed cross-planet rendering and world-generation tile inspection bugs reported on mobile: invalidated `CapytorioPowerWireRenderer`, `CapytorioRailRenderer`, and `CapytorioMeshBuilder` surface caches on engine switches (stopping Nauvis power wires from lingering on fresh Vulcanus landings), fixed lazy `SeamlessUniverseSimulator` globe styling, immediate `setFocusedCapytorioPlanet()` handoff, instant `128x64` sync WASM globe fallback, and planet-specific fallback shader palettes so zooming out on Vulcanus never shows Earth, audited all `102` Space Age worldgen tiles (classifying `wetland-yumako`/`wetland-jellynut` and `empty-space` accurately, showing authentic `Lava` / `Oil Ocean` / `Ammoniacal Ocean` / `Marsh` / `Water` titles, badges, fluid icons, Capypedia links, and fiery emissive Vulcanus lava rendering), and tightened `routePipeWithUndergrounds` underground pipe port alignment. *(Est. ~1.5d by hand / ~20m AI)*

## [1.72.0] - 2026-12-05 ([#94](https://github.com/shthed/capygame/pull/94))

- Upgraded Capytorio zoom-out Level of Detail to keep full 3D factory models, curved belts, belt and spilled items, Sausage Dogs, rails/trains, wires/pipes, and 3D terrain detail rendered until they become visually sub-pixel on screen (adapting automatically to viewport resolution and camera FOV) instead of cutting off early at `260-420 m`, with expanded horizontal draw distances and belt/item/tree/ore instance budgets. *(Est. ~1.5d by hand / ~20m AI)*
- Added a 6-tier progressive FPS governor (60 FPS default, plus `30/45/60/90/120/144 Hz` and `requestAnimationFrame` display refresh-rate auto-detection) that steps down least-noticeable details first only when sustained FPS dips below target and restores full detail when headroom returns, configurable in **Settings -> Capytorio** with Detail Distance presets (`Auto (Full)`, `High`, `Balanced`, `Classic`), Dynamic FPS toggle, Target FPS selector, Advanced per-category max LOD height sliders, and a live LOD status badge. *(Est. ~1d by hand / ~15m AI)*

## [1.71.0] - 2026-12-05 ([#92](https://github.com/shthed/capygame/pull/92))

- Launched full **Gleba** Space Age planet gameplay in a new lazy `feature-capytorio-planet-gleba` chunk: `3x3` Agricultural towers tending `7x7` Yumako, Jellynut, and timber orchard grids with soil overlays, nutrient-fueled `3x3` Biochambers (`2.0x` speed, `+50%` built-in productivity, `4` module slots, non-circular starter Nutrient & Burnt spoilage progression, and authentic Gleba-locked Agricultural science packs), and real-time Factorio 2.0 Spoilage across belts, machine buffers, chests, and player pockets with Quality `+30%/tier` scaling, freshness-scaled Lab research, and non-lethal egg hatching (suppressed to harmless spoilage in Peaceful Mode). *(Est. ~2w by hand / ~30m AI)*
- Added the `5x5` Captive kennel (`capture-spawner` trigger via Capture bot rockets + Bioflux-fed Biter egg production), `Stack inserter` 4-high vertical belt stacking (`240 items/s` on Turbo belts with zero-extra-draw-call vertical instancing), Nauvis-only `5x5` Biolab (`2.0x` speed, `50%` science pack drain, `4` module slots), `3x3` Rocket turret (`36`-tile explosive splash), non-lethal **Gleba Marsh Hounds** (countered by Rocket & chain-slowing Tesla turrets), `6` new dedicated `THREE.Box3`-verified 3D silhouettes, and compact `v7` `planetExtensions.gleba` persistence. *(Est. ~1.5w by hand / ~25m AI)*

## [1.70.0] - 2026-12-05 ([#91](https://github.com/shthed/capygame/pull/91))

- Launched full **Fulgora** Space Age planet gameplay in a new lazy `feature-capytorio-planet-fulgora` chunk: elevated plateaus surrounded by Heavy oil oceans bridged by `3x3` elevated Rail supports, authentic 12-output `shared_probability` Scrap recycling in the `2x4` Recycler, nocturnal `180s` lightning storms harvested into Accumulator banks by `1x1` Lightning rods (`15`-tile radius, `20%`) and `2x2` Lightning collectors (`25`-tile radius, `40%`), and non-destructive `2.5s` machine overload stuns plus playful Capybara static-fur hops outside storm cover. *(Est. ~1.5w by hand / ~25m AI)*
- Added the `4x4` Electromagnetic plant (`+50%` built-in productivity, `5` module slots, Fulgora-locked Electromagnetic science pack & upgraded electronics circuit crafting), `4x4` chain-lightning Tesla turret, Mech armor jetpack hover over liquids and buildings (`10x12` grid), enemy-free Fulgora suppression, compact `v7` `planetExtensions.fulgora` persistence, and `4` new dedicated `THREE.Box3`-verified 3D silhouettes. *(Est. ~1w by hand / ~20m AI)*

## [1.69.0] - 2026-12-05 ([#90](https://github.com/shthed/capygame/pull/90))

- Launched full **Vulcanus** Space Age planet gameplay in a new lazy `feature-capytorio-planet-vulcanus` chunk: Offshore pumps draw `1,500 C` Lava from volcanic shorelines, Pumpjacks extract Sulfuric acid geysers, `5x5` Big mining drills mine hard Tungsten ore with `50%` resource drain, `5x5` Foundries cast Molten iron, Molten copper, Steel, Tungsten plates, and authentic Vulcanus-locked Metallurgic science packs with `+50%` built-in productivity, and `60 items/s` Turbo transport belts, `11`-tile Turbo underground belts, and Turbo splitters accelerate megabase logistics. *(Est. ~1.5w by hand / ~25m AI)*
- Added `3x3` Artillery turrets (`224`-tile siege range) and coupled `2x6` Artillery wagons alongside Demolisher-style outer Vulcanus territories patrolled by `64`-segment non-lethal **Lava Mega-Sausage-Dogs** that glide across lava, hoard Tungsten and Calcite, pop their entire stash onto dry rock when shrunk to 3 segments, and permanently retire so players can claim outer territories safely (persisted in compact `v7` saves with `7` new dedicated `THREE.Box3`-verified 3D silhouettes). *(Est. ~1w by hand / ~20m AI)*

## [1.68.3] - 2026-12-05 ([#89](https://github.com/shthed/capygame/pull/89))

- Fixed Capytorio orbital navigation, Remote View, and UFO flight controls: stopped parent re-renders from canceling Hold-Home fast dives or sticking button highlights, kept Space Platforms in deep-space void and remote planets on their own sky/globe in Remote View, prevented Forest hemisphere orbit zooms from triggering forced landing too early, aligned mouse-look pitch limits across Solar System and orbital views, cleared stale flight-assist flags on mode/orbit transitions, fixed world-space near-surface daylight shading, and eliminated inner-4 macro terrain double-baking and overview cache wipes on planet switches. *(Est. ~1.5d by hand / ~25m AI)*
- Fixed WebGL2 GPU timer query ring-buffer desync and no-timer render-submit backpressure classification in the Auto GPU Optimizer, allowed manual trains on parallel twin tracks to pass without bumper dead-stops while blocking disconnected cross-track coupling and rotating reversed locomotives 180 degrees, and hardened the Science & Labs autopilot tutorial (respecting manual player research switches, fixing cross-stage Undo and re-run Lab anchors, and adding bounded raw-resource stall guards). *(Est. ~1.5d by hand / ~25m AI)*

## [1.68.2] - 2026-12-05 ([#88](https://github.com/shthed/capygame/pull/88))

- Hardened Capytorio multi-planet saves and Settings storage compaction: fixed circuit-wire machine ID preservation during compaction, preserved blueprints, equipment grids, active research progress, and quickbar pins across planet switches and background-worker recalls, persisted turning Alt Mode off across reloads, added inline confirmation plus IndexedDB megabase compaction and multi-tab revision synchronization to the Storage Space Analysis panel, and guarded async saves against overwriting newer resets or imports. *(Est. ~1.5d by hand / ~25m AI)*
- Fixed pre-load planet switching on fresh saves, added synchronous texture fallback on PBR worker errors, cleaned up background/dog physics worker lifecycles, split Space Platform modules into the lazy `feature-capytorio-space` chunk, and updated privacy policy storage disclosures and unit test counts. *(Est. ~6h by hand / ~15m AI)*

## [1.68.1] - 2026-12-05

- Added a maintainer workflow for replying to public community feedback issues, with an automatic privacy scan on every reply before it is posted. *(Est. ~2h by hand / ~10m AI)*

## [1.68.0] - 2026-12-05

- Closed the Capytorio multi-planet background worker save gap and orbit/landing persistence bugs: offloaded planets now isolate per-planet terrain kernels and stream periodic checkpoints so synchronous and unload saves always include background worker progress, returning to an offloaded planet preserves player pocket inventory and unlocked research, non-Nauvis and cleared-kennel machines survive hydration intact, and non-factory stats saves can no longer clobber active factories or newer IndexedDB overflow pointers. *(Est. ~2d by hand / ~35m AI)*
- Compacted Capytorio v7 saves (omitting empty buffers/belts, default variants/tiers/lanes, and duplicated secondary-surface shared research/blueprints/pockets) and minified procedural world config storage to significantly shrink browser storage usage while keeping 100% backward compatibility with existing v7 saves. *(Est. ~1d by hand / ~20m AI)*
- Added a **Storage Space Analysis** panel to **Settings -> Saves & App** showing exact total save storage across `localStorage`, `IndexedDB`, and `sessionStorage`, itemized per-category and per-planet Capytorio breakdowns, and a one-click safe **Compact** button to reclaim legacy keys, stale IndexedDB revisions, and verbose defaults. *(Est. ~1.5d by hand / ~25m AI)*

## [1.67.5] - 2026-12-05

- Updated the **Land in Capytorio** (and **Land on <Planet>**) button to use the new cloud-free low-orbit zoom-in landing sequence: orbital descent smoothly aligns overhead at ~11,180 km, hands off seamlessly into high-altitude `air_flight` over the Landing Pad, zooms smoothly down through the unified globe and clipmap renderer to ground level, and completes physical UFO touchdown and disembark automatically. *(Est. ~4h by hand / ~10m AI)*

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
- Upgraded zooming out from planet orbit into a top-down **Solar System Map** with labelled planets and orbital rings (tap any planet to fly straight to its orbit, or keep zooming out smoothly to Galaxy and Multiverse space), paired with the orbital space flight menu (`Solar`, `Vulcanus`, `Nauvis`, `Gleba`, `Fulgora`, `Aquilo`) for instant solar-map or planet selection. *(Est. ~1.5d by hand / ~35m AI)*

## [1.66.0] - 2026-12-05 ([#81](https://github.com/shthed/capygame/pull/81))

- Upgraded Capytorio's Rocket Silo to an authentic Space Age `9x9` orbital launch complex (`50` Rocket parts per launch, `1,000 kg` payload weight enforcement from `items.lua`, auto-fulfill requests, and Space platform starter pack deployment) paired with `8x8` Cargo landing pads, orthogonally chained `4x4` Cargo bays (`+20` slots, `+2` drop-pod hatches), directional `4x5` / `5x4` Landing pad unloading bays for direct inserter-to-belt extraction, and automated orbital drop-pod deliveries. *(Est. ~1w by hand / ~20m AI)*
- Added buildable zero-gravity Space Platforms (`feature-capytorio-space`, `31.49 kB`) with conductive `space_platform_foundation` decks, `8x8` Space platform hubs, `3x3` Asteroid collectors harvesting drifting SoA asteroid chunks, `2x3` Crushers, zero-gravity orbital Space science pack synthesis (`surface_conditions`), daisy-chainable dual-propellant `4x5` Thrusters (`Thruster fuel` + `Thruster oxidizer`) with continuous solar scaling (`600%` Vulcanus / `300%` Nauvis / `200%` Gleba / `120%` Fulgora / `60%` Aquilo), and pooled 3D orbital markers across CapySol. *(Est. ~1.5w by hand / ~25m AI)*
- Added Factorio 2.1 Trigger Technologies (`craft-item`, `build-entity`, `mine-entity`, `craft-fluid`, `capture-spawner`, `send-item-to-orbit`), Instant Remote View (`M`) via lazy `CapytorioRemoteViewBar.tsx` separating physical Capybara presence from remote multi-surface viewing, `7` new dedicated 3D space building models (`60` total verified against `THREE.Box3` footprints), backward-compatible `v7` multi-surface universe persistence, and `CapytorioSpaceAndRemoteView.test.ts` (`31` total unit suites). *(Est. ~1w by hand / ~20m AI)*

## [1.65.0] - 2026-12-05

- Added full manual train driving in Capytorio: press `Enter` (or click **Board Train** / **Board & Drive**) to board and exit locomotives onto dry ground, use `W`/`S` to accelerate, brake, and reverse, and steer upcoming rail Y-junctions with `A`/`D` (with a live 3D switch chevron and HUD driving bar). *(Est. ~2d by hand / ~40m AI)*
- Added directional head-and-tail wagon auto-coupling when placing rolling stock on connected tracks plus explicit **Couple (`G`)** and **Decouple (`V` or Train Inspector car-split dividers)** controls with visible 3D steel coupler drawbars between cars. *(Est. ~1.5d by hand / ~30m AI)*
- Upgraded the Rail Planner to a blueprint-style lock-and-confirm workflow so clicking or dragging locks a translucent ghost rail in place where you can reposition it, rotate all 16 headings (`R`/`Shift+R`), or toggle Ground/Elevated layers (`G`) before confirming via the **Build Rail** toolbar button (`Enter`). *(Est. ~1.5d by hand / ~25m AI)*

## [1.64.0] - 2026-12-05

- Added the **Science & Labs Autopilot Tutorial** in Capytorio, which adopts an existing Starter Factory (or auto-bootstraps Starter first on a fresh map) to build a powered 4-Lab dual-corridor array and automate Red, Green, and Military science packs across any Nauvis seed. *(Est. ~3d by hand / ~1h AI)*
- Kept player research choice completely intact with an inline Military Tech unlock gate (`stone_wall`, `military`, `steel_processing`, `military_2`) offering direct **Open Tech (T)** and optional **Queue Prereqs** controls before automatically expanding into Steel smelting, Piercing Rounds, Grenades, Stone Walls, and Military Science. *(Est. ~1d by hand / ~20m AI)*

## [1.63.2] - 2026-12-04

- Fixed Capytorio player pathfinding and dense-forest weaving with neighbor-aware trunk squeezing, tangential trunk gliding, and tree-aware A* routing so the capybara never gets stuck in thick groves. *(Est. ~4h by hand / ~15m AI)*
- Upgraded Meadow Sausage Dog navigation and collision squeezing so dogs smoothly steer around and slip through adjacent building seams and diagonal corners like the player while keeping stone walls, gates, and water impassable. *(Est. ~4h by hand / ~15m AI)*
- Renamed the `Boop / Shoo` action button to `Boop` and enabled press-and-hold (button or `Space`) rapid booping to sweep through all nearby Sausage Dogs. *(Est. ~1.5h by hand / ~10m AI)*
- Updated OpenGraph, Twitter, and structured metadata in `index.html` so shared links on Discord and social apps display as **Capytorio** without the AI-generated banner image. *(Est. ~30m by hand / ~5m AI)*

## [1.63.1] - 2026-12-04

- Repositioned Capytorio action toasts (such as `"Undid: ..."`) directly beneath the top-left Undo/Redo bar so they never obscure Undo, Redo, or Planet controls on narrow mobile screens. *(Est. ~1h by hand / ~5m AI)*
- Improved Capytorio tutorial interactivity by keeping the Inspect tool active throughout running tutorials, letting players walk around and inspect machines near the active step without interrupting autopilot, auto-pausing if the player walks too far away (`> 35 m`), and auto-resuming once they return near the target beacon and settle idle. *(Est. ~4h by hand / ~15m AI)*

## [1.63.0] - 2026-12-04

- Decoupled Capytorio factory simulation (fixed 60 UPS with an adaptive frame-yield scheduler and off-thread background planet worker) from 60 FPS rendering so megabases stay visually smooth while reporting live FPS, UPS, tick time, sleeping entity share, and belt transport lines in the HUD and Performance Log. *(Est. ~3d by hand / ~50m AI)*
- Accelerated factory and physics simulation with Factorio-style entity sleep/wake activation, contiguous zero-splice belt transport lines, packed numeric tile occupancy lookups, `SpatialHashGrid2D` broadphases for spilled items, Sausage Dogs, Kennels, and Forest static circle/OBB colliders, and early-exit hero collision passes. *(Est. ~2.5d by hand / ~45m AI)*
- Updated Meadow Sausage Dog Kennels to spawn strictly at authentic Factorio Nauvis `enemy-base` (`biter-spawner` / `spitter-spawner`) nest locations outside the starting area and gated raids behind an expanding active-factory pollution cloud so passive early layouts stay peaceful until real industrial emissions reach a Kennel. *(Est. ~1d by hand / ~20m AI)*

## [1.62.0] - 2026-12-04

- Offloaded four major CPU-heavy main-thread workloads to Web Workers with zero-copy transferable buffers and automatic synchronous fallbacks: Capytorio gameplay `32x32` chunk prefetch and WorldGen Drawer previews on the existing WASM SIMD terrain worker, procedural PBR normal/ORM/albedo baking with instant placeholder textures and in-place GPU uploads, periodic factory autosave JSON serialization and IndexedDB staging (`capy_game_factory_idb_v1`) while preserving multi-tab ownership and synchronous unload durability, and double-buffered Sausage Dog PBD spine and dog-vs-dog collision physics during busy raids. *(Est. ~3d by hand / ~45m AI)*

## [1.61.0] - 2026-12-04

- Implemented authentic Factorio 2.1 (FFF-377) Radius-13 curved rails (`curved-rail-a`, `curved-rail-b`, and `half-diagonal-rail` across all 16 headings on both ground and elevated layers) with smooth multi-slice curved track/viaduct rendering, full 2D diamond and curved crossing signal-block merging (keeping elevated overpasses independent), curve-attached regular and chain signals, and authentic rail item costs (`1` straight/diagonal, `2` half-diagonal, `3` per curve) across building, ghost materialization, demolition, and undo/redo. *(Est. ~3d by hand / ~1h AI)*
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

- Dramatically sped up Capytorio Starter Factory planning (up to 4--7x faster via local 2D prefix-sum terrain caching and deferred smelter template builds) so launching interactive tutorials stays snappy in-game and cuts local test run times in half. *(Est. ~1d by hand / ~15m AI)*
- Simplified unit test orchestration into a single parallel in-process batched runner (`scripts/run-unit-tests.mjs`) and switched GitHub Actions pull-request and deploy checks to fast targeted CI testing (`npm run test:ci`) while keeping the full 30-suite verification available locally for development work. *(Est. ~1d by hand / ~20m AI)*

## [1.60.1] - 2026-12-03 ([#79](https://github.com/shthed/capygame/pull/79))

- Hardened Capytorio Meadow Sausage Dog belt jamming so upstream belts, drills, splitters, tunnels, and inserters wait cleanly behind jammed tiles without stuffing extra items, while Peaceful mode and active Autopilot tutorials immediately clear belt jams as dogs retreat home. *(Est. ~1d by hand / ~15m AI)*
- Refined underground belt tunnel suction, splitter lane routing, and open-gate navigation so dogs never get re-sucked from exit hoods across consecutive tunnel chains, avoid blocked splitter exits while honoring splitter output priority, keep smooth wall clearance while emerging underground, let Smart-Drag walk effortlessly through hero-opened Gates, and always resume cleanly whenever a tutorial pauses, undoes, or resets. *(Est. ~1.5d by hand / ~18m AI)*

## [1.60.0] - 2026-12-03 ([#75](https://github.com/shthed/capygame/pull/75))

- Completed Capytorio Milestone 2 railways and vehicle controls with a dedicated Train Inspector modal featuring Factorio 2.0 Train Groups, dynamic Fuel-Low, Wildcard, and Circuit Interrupts, and 1-tap Quick Presets alongside effortless 3-sleeper smart rail dragging, playful non-lethal train boop-hops, explicit `Drive` / `[Enter]` boarding, dual auto-target plus manual weapon firing, and detailed multi-part 3D models for Locomotives, Cargo and Fluid Wagons, Cars, tracked Tanks with rotating cannon turrets, and 8-legged IK Spidertrons. *(Est. ~1.5w by hand / ~30m AI)*
- Completed non-lethal Meadow Sausage Dog factory raids with sculpted rounded dachshund heads, floppy ears, noses, collars, wagging tails, and articulated walking millipede legs alongside activity- and pollution-scaled evolution waves (`Small` through `Behemoth`), belt snacking and physical belt jamming, playful underground belt tunnel suction and `2x1` splitter squeeze-through, Wall channeling and automatic Gate logic, Gun, Laser, and Flamethrower turret counterplay, on-foot Capybara Boop/Shoo, a Free Build Mode `Spawn Raid` test button, and 100% protected dry-land recovery for popped stolen items. *(Est. ~1.5w by hand / ~30m AI)*
- Upgraded Capytorio factory saves to schema `v7` (persisting railways, blueprint rail ghosts, articulated trains, vehicles, felled rolling trees, wild Kennels, and Sausage Dogs while keeping outer profile, Forest Games, and Infinite Zoom saves intact) and expanded automated verification to 30 deterministic unit suites plus full `390px` mobile Playwright 3D E2E coverage. *(Est. ~2d by hand / ~15m AI)*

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

- Fixed Google Analytics 4 reporting by switching Consent Mode v2 to region-aware defaults that stay cookieless in the EEA, UK, and Switzerland while enabling first-party analytics elsewhere so live and standard dashboards populate without ad tracking or cookie banners. Added app-level event tagging, `?ga_debug=1` DebugView support, and updated the Privacy Policy and Settings disclosures. *(Est. ~4h by hand / ~10m AI)*

## [1.59.0] - 2026-12-03 ([#63](https://github.com/shthed/capygame/pull/63))

- Added live 2x3 Flamethrower turrets with oil-only rear passthrough pipe connections (accepting Crude, Heavy, and Light oil while blocking water or steam in any placement order), swiveling projector nozzles, and directional fire-cone counterplay that pops stolen oranges off Meadow Sausage Dogs without hurting factory buildings. *(Est. ~3d by hand / ~20m AI)*
- Added Factorio Map Exchange String round-trip support and World Gen controls for Peaceful Sausage Dogs (`peaceful_mode`) and Sausage Dog Kennel Frequency (`enemy-base` / `no_enemies_mode`), letting players tune wild Kennel density or import peaceful worlds seamlessly. *(Est. ~1.5d by hand / ~12m AI)*
- Promoted remaining Milestone 2 combat and defense recipes (`Flamethrower`, `Flamethrower ammo`, `Cannon shell`, `Rocket launcher`, `Spidertron remote`, `Uranium rounds magazine`, `Nightvision`, `Energy shield`, and `Coal liquefaction`) to live status and made `Spidertron` 100% craftable on Nauvis. *(Est. ~1d by hand / ~10m AI)*

## [1.58.1] - 2026-12-03 ([#70](https://github.com/shthed/capygame/pull/70))

- Replaced segmented Sausage Dog torso capsules with a smooth, continuous curved dachshund body that flows seamlessly from chest to rump around tight turns with zero seams, gaps, or zig-zag offsets while keeping carried oranges aligned cleanly along the spine. *(Est. ~1d by hand / ~12m AI)*

## [1.58.0] - 2026-12-03 ([#69](https://github.com/shthed/capygame/pull/69))

- Fixed `CapytorioRailRenderer` world-origin alignment (`CAPYTORIO_WORLD_ORIGIN_X/Z`) and camera culling so 3D railways, elevated viaducts, signals, trains, and drivable vehicles render directly on Capytorio Island right where you build them. *(Est. ~1d by hand / ~10m AI)*
- Added effortless Factorio-style Smart Rail Dragging drawn live as translucent 3-sleeper ghost tracks: hover with the Rail tool to see a live ghost rail under your cursor, hold-drag to route smooth 16-direction curves and elevated overpasses with auto-inferred headings, existing-rail tangent snapping, `[R]` mid-drag heading rotation, `[G]` Ground/Elevated toggle, and `Shift`-drag (or low-stock fallback) for persistent blueprint rail ghosts saved in `v6` saves with zero HUD clutter. *(Est. ~4d by hand / ~25m AI)*

## [1.57.0] - 2026-12-03 ([#67](https://github.com/shthed/capygame/pull/67))

- Enforced strict 3D solid-body collision physics across Capytorio so the Capybara player and Meadow Sausage Dogs can no longer pass through each other, their own elongated dachshund bodies, wild Kennels, standing grove trees, felled rolling logs, solid buildings, water shorelines, or the parked UFO. *(Est. ~1.5d by hand / ~20m AI)*

## [1.56.0] - 2026-12-03 ([#60](https://github.com/shthed/capygame/pull/60))

- Added 16-direction ground and elevated railways with a Factorio 2.0 Smart Rail Planner that auto-routes smooth curved tracks and inserts concrete ramps and viaduct piers over buildings and water once Elevated Rails is researched. Includes a quick Ground/Elevated layer toggle (`[G]` or HUD button) designed for both desktop and narrow mobile screens. *(Est. ~1.5w by hand / ~25m AI)*
- Added automated rail block partitioning and deadlock-safe regular and chain signals (`Green`, `Yellow`, `Red`, and `Blue` states), plus articulated multi-car trains with Locomotives, Cargo wagons, and 50,000-unit Fluid wagons that dock with station pumps and support Train Groups and dynamic Fuel-Low, Wildcard, and Circuit Interrupts. *(Est. ~1.5w by hand / ~25m AI)*
- Added drivable Cars, armored Tanks with pivot steering and tree-clearing treads, and 8-legged IK Spidertrons that step smoothly over factory buildings, belts, pipes, and shallow water and follow autonomous remote waypoints. Press `[Enter]` or tap the vehicle button to hop in and drive with WASD or the mobile touch joystick. *(Est. ~1w by hand / ~20m AI)*

## [1.55.1] - 2026-12-03 ([#68](https://github.com/shthed/capygame/pull/68))

- Fixed assembling machines so crafted items stay in their internal output buffer instead of auto-ejecting directly into adjacent storage chests or belts, matching authentic Factorio logistics where inserters must extract finished goods into provider chests, storage chests, belts, or downstream machines. *(Est. ~1d by hand / ~15m AI)*
- Updated the Smart Starter Factory tutorial Mall with dedicated output inserters feeding the Transport belt and Inserter pickup chests so every assembling machine in the tutorial uses authentic inserter extraction. *(Est. ~1d by hand / ~15m AI)*

## [1.55.0] - 2026-12-03 ([#66](https://github.com/shthed/capygame/pull/66))

- Refactored Capytorio's autopilot tutorial planners onto a shared modular spatial core and unified belt, fluid pipe, heat pipe, power pole, and walking pathfinder so all future Space Age stage tutorials build on one tested foundation. *(Est. ~3d by hand / ~25m AI)*
- Added a declarative parametric blueprint stamp engine and a data-driven production ratio solver with live factory bottleneck auditing, laying the groundwork for an intelligent guided-tour and factory-optimizer agent all the way to the Shattered Planet endgame. *(Est. ~4d by hand / ~25m AI)*

## [1.54.2] - 2026-12-03 ([#65](https://github.com/shthed/capygame/pull/65))

- Scaled Capytorio Meadow Sausage Dogs, their articulated dachshund spines, and wild Kennels up to match the Capybara player's world-space height and bulk so pups feel eye-to-eye on the meadow while keeping carried oranges authentic fruit size perched snugly on their backs. *(Est. ~2h by hand / ~8m AI)*

## [1.54.1] - 2026-12-03 ([#64](https://github.com/shthed/capygame/pull/64))

- Configured the default cookieless Google Analytics 4 tag for production builds on `capyboop.com`, keeping zero `_ga` cookies via Consent Mode v2 while honoring the in-game **Anonymous Analytics** opt-out toggle, browser privacy signals, and custom environment overrides. *(Est. ~1h by hand / ~5m AI)*

## [1.54.0] - 2026-12-03 ([#55](https://github.com/shthed/capygame/pull/55))

- Added privacy-first, cookie-less gameplay and performance analytics powered by Cloudflare Workers Analytics Engine and optional cookieless Google Analytics 4 (Consent Mode v2), measuring mode popularity, Capytorio tutorial completion, batched building placement and demolition counts, menu and drawer navigation, frame-rate health, and startup errors without storing personal data or setting analytics cookies. *(Est. ~2d by hand / ~35m AI)*
- Added an **Anonymous Analytics** toggle under *Settings -> Saves & App* (visible in both Basic and Advanced modes) and updated the Privacy Policy so players can opt out of all gameplay analytics at any time, alongside automatic suppression when Do Not Track or Global Privacy Control is enabled. *(Est. ~4h by hand / ~10m AI)*

## [1.53.0] - 2026-12-03 ([#61](https://github.com/shthed/capygame/pull/61))

- Added a dedicated pull request preview entry inside Capypedia when playing a PR preview build, opening directly from the `PR #N` badge or top testing banner in About CapyGame. Testers can read the PR summary, follow a clickable `GitHub PR #N` link, jump to the full in-game Changelog, and check off Human Testing steps right inside the game with a Refresh button for live updates. *(Est. ~1d by hand / ~20m AI)*

## [1.52.0] - 2026-12-03 ([#62](https://github.com/shthed/capygame/pull/62))

- Chopped trees in Capytorio now stay in the world as physical rolling logs instead of vanishing on harvest. Felled trees topple away from you, bounce across the meadow, roll when nudged or carried by belts, and shake loose collectible Fresh oranges onto the grass as they tumble. *(Est. ~1.5d by hand / ~20m AI)*
- Added playful non-lethal Meadow Sausage Dogs and wild Kennels across Nauvis that are irresistibly attracted to fallen oranges and rolling orange-laden trees. Sausage Dogs sprint straight toward fallen oranges, carry each collected orange visibly along their elongating dachshund spine, and cleanly pop carried oranges back onto dry land when booped by the Capybara or shooed by Gun and Laser turrets (with a live Peaceful Sausage Dogs toggle in Settings). *(Est. ~2.5d by hand / ~25m AI)*

## [1.51.0] - 2026-12-03 ([#59](https://github.com/shthed/capygame/pull/59))

- Made the version badge (`vX.Y.Z`) and release-channel badge (`PR #N` / `BETA`) clickable across Capypedia and diagnostic recovery screens. Clicking the version badge jumps straight to the in-game Changelog, while clicking a PR or beta badge opens the matching pull request or branch on GitHub. *(Est. ~3h by hand / ~10m AI)*
- Added all public project documentation (`README.md`, `CHANGELOG.md`, `GAME.md`, `CAPYTORIO.md`, `TESTING.md`, contributing/support/security guides, and licenses) into Capypedia under a new **Docs** category with lazy on-demand loading, in-document filtering, section jump links, and clickable cross-document navigation. *(Est. ~1.5d by hand / ~20m AI)*

## [1.50.2] - 2026-12-03 ([#57](https://github.com/shthed/capygame/pull/57))

- Optimized search discovery and social sharing previews for `capyboop.com` by adding real `robots.txt` and `sitemap.xml` crawler files, plain-English page titles and descriptions, Open Graph and Twitter preview cards, structured `schema.org` game metadata, and canonical links on the home, Privacy Policy, and Terms of Service pages. *(Est. ~3h by hand / ~10m AI)*

## [1.50.1] - 2026-12-02 ([#56](https://github.com/shthed/capygame/pull/56))

- Moved the Capytorio tutorial autopilot window to a compact top-left dock on desktop screens and collapsed the playback speed buttons into a single speed dropdown so controls stay on one crisp row and leave the center viewport unobstructed while the tutorial builds. *(Est. ~3h by hand / ~10m AI)*

## [1.50.0] - 2026-12-02 ([#53](https://github.com/shthed/capygame/pull/53))

- Expanded Capytorio's WebAssembly map generator from Nauvis alone to all five Space Age planets: Nauvis, Vulcanus, Gleba, Fulgora, and Aquilo. Each world renders its authentic biomes, planetary liquids (water, volcanic lava, wetlands, heavy oil oceans, and ammoniacal seas), native resource patches, and a clear landing pad around spawn. *(Est. ~4d by hand / ~25m AI)*
- Added all five planets as live orbiting 3D worlds in the CapySol solar system with real WASM-generated surface globes, custom atmospheric lighting, cloud layers, and volcanic lava glow. *(Est. ~3d by hand / ~20m AI)*
- Enabled full interplanetary UFO flight, orbiting, and landing across every planet. Launch into orbit from the surface, pick any world from the orbital Planet Flight Bar, tap a planet in the 3D solar system, or preview and fly directly from the new Planets tab in the World Generator drawer. *(Est. ~3.5d by hand / ~25m AI)*

## [1.49.2] - 2026-12-02 ([#54](https://github.com/shthed/capygame/pull/54))

- Fixed a bug where Capytorio tutorial autopilot could get stuck walking in place on a moving transport belt while pausing to place nearby buildings or poles at 1x speed. Autopilot now ignores passive conveyor push until you pause or take over, and arrival aim pauses only trigger once per build site so tutorials complete smoothly across every speed and belt layout. *(Est. ~4h by hand / ~10m AI)*

## [1.49.1] - 2026-12-02 ([#52](https://github.com/shthed/capygame/pull/52))

- Preserved clickable commit links across `CHANGELOG.md` when publishing to `capyboop/capygame`, automatically remapping every merged pull request and historical commit link to its matching commit on the public repository so readers can browse changed files for every release directly.

## [1.49.0] - 2026-12-02 ([#49](https://github.com/shthed/capygame/pull/49))

- Redesigned Iron and Copper mining and smelting in the Smart Starter Factory tutorial into easily expandable, straight-line aligned counter-flow columns. Opposing on-patch drills feed a left-aligned off-patch Splitter and counter-flow center plate belt with an inline buffer chest and underground exit, keeping the far end completely open for adding more drills or furnaces and preventing raw-ore side-loading. *(Est. ~2.5d by hand / ~40m AI)*
- Upgraded Smart Starter Factory tutorial re-runs so existing Stone mining and Stone brick setups are always adopted and never recreated, and re-running on an existing factory expands existing Iron and Copper mining and smelting lines in place instead of duplicating Stone or the Starter Hub. *(Est. ~2.5d by hand / ~40m AI)*
- Sped up tutorial belt laying across both the Smart Starter Factory and Coal Power tutorials so the Capybara runs continuously along long straight belt lines without stop-and-aim pauses, placing straight belts as fast as you can run while keeping corners crisp and readable. *(Est. ~2d by hand / ~40m AI)*
- Hardened tutorial autopilot belt dragging and emergency pole wiring so autopilot corners never retroactively weave unplanned underground belts across unrelated nearby belts or drain starter underground belt stock, and borrowing an unpowered furnace never collides with planned tiles. *(Est. ~2.5d by hand / ~45m AI)*

## [1.48.2] - 2026-12-02 ([#48](https://github.com/shthed/capygame/pull/48))

- Added clickable links to all merged pull requests and historical commit hashes in `CHANGELOG.md`, making it easy to jump straight from any release note to its full PR or commit on GitHub. *(Est. ~2h by hand / ~5m AI)*
- Shortened changelog entries into concise 1--3 sentence plain-English summaries describing what changed and why it helps, leaving detailed implementation notes for pull request descriptions. *(Est. ~2h by hand / ~5m AI)*
- Updated clean-room mirror export tooling so private commit URLs strip cleanly alongside PR links without creating broken links on the public mirror. *(Est. ~2h by hand / ~5m AI)*

## [1.48.1] - 2026-12-02 ([#47](https://github.com/shthed/capygame/pull/47))

- Fixed Google Drive Sign-In hanging on retries after offline or flaky connections, and preloaded sign-in when opening Save & Cloud Sync so first-click sign-in works reliably on Safari and mobile browsers. *(Est. ~4h by hand / ~10m AI)*
- Hardened canvas pointer cancellation so interrupted drags and lost touch captures reset cleanly without triggering accidental builds, demolishes, inspections, or jumps. *(Est. ~6h by hand / ~10m AI)*
- Fixed the return links inside the in-game Privacy Policy and Terms of Service modals so they navigate cleanly instead of loading a nested copy of CapyGame inside the modal. *(Est. ~2h by hand / ~5m AI)*

## [1.48.0] - 2026-12-02 ([#46](https://github.com/shthed/capygame/pull/46))

- Updated the Burner mining drill with a dedicated 3D model and one-sided ore output matching Factorio 2.1, plus a new Flip action (`[H]` or HUD buttons) to switch between left and right output. This makes compact opposing drill layouts easy to build and preserves flipped designs across undo, copy/paste, saves, and blueprints. *(Est. ~1.5d by hand / ~25m AI)*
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
- Matched tutorial autopilot walking speed to normal on-foot speed while slowing building placement to a calm, easy-to-follow pace at `1x`. Players can study each placement step comfortably without waiting through sluggish walks, while `4x` remains available for quick runs. *(Est. ~2.5d by hand / ~45m AI)*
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
- Fixed the backwards `Pipe to ground` 3D model so it connects flush with regular pipes, made Inventory, Crafting, and Capypedia searches match across all categories regardless of active filters, and improved Capypedia sorting so live items appear first in progression order. *(Est. ~2d by hand / ~30m AI)*

## [1.43.0] - 2026-12-02 ([#39](https://github.com/shthed/capygame/pull/39))

- Added 3D internal biology camera exploration with smooth fly-in, 360-degree orbit, full-body panning, and micro-zoom. Zooming close or selecting an organ pauses the outside world while keeping the Capybara's living heartbeat, breathing, blood flow, and nerve impulses animated. *(Est. ~1w by hand / ~45m AI)*
- Added the interactive **Organs & Biology** menu (accessible from the HUD, menus, or `[O]`) to spotlight any of 11 biological systems, switch between Orbit and Pan controls, and view live heart-rate telemetry. *(Est. ~2d by hand / ~40m AI)*
- Isolated mouse, keyboard, touch-pinch, Escape, and Android Back gestures inside Anatomy Explorer so orbiting and panning never clash with building tools or the touch joystick. *(Est. ~2d by hand / ~40m AI)*

## [1.42.0] - 2026-12-02 ([#37](https://github.com/shthed/capygame/pull/37))

- Added direct links throughout Capypedia to the Official Factorio Wiki, Factoriopedia Online, and Wube Software's `factorio-data` source repository. Players can jump straight from any of the 351 Factorio-backed entries to official reference pages while keeping Capytorio-original entries free of broken links. *(Est. ~1.5d by hand / ~20m AI)*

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
- Added multi-surface background simulation support, upgraded Boilers into a dedicated building type, and added automatic IndexedDB overflow storage so large factories exceeding 1.5 MB save and export reliably without hitting browser `localStorage` limits. *(Est. ~1w by hand / ~1.5h AI)*
- Shipped a Factorio 2.1.25 simulation fidelity update covering unified burner fuel rules, accurate Steam turbine thermal scaling, underground belt weaving, Pumpjack richness floors, authentic chest slot counts, and data-driven tech modifiers. *(Est. ~1w by hand / ~1.5h AI)*

## [1.38.0] - 2026-12-01 ([#32](https://github.com/shthed/capygame/pull/32))

- Split Capytorio's Factorio 2.1.25 catalog into 10 lazy-fetched Lua data packs cached offline, covering Base Game, Space Age, Quality, Elevated Rails, 22 fluids, 8 planets, and non-lethal Sausage Dog factions without bloating the initial app bundle. *(Est. ~1.5w by hand / ~1h AI)*
- Upgraded Capypedia to **Capypedia 2.0**, which now loads on demand from any game mode, adds Live vs. Upcoming filters and new categories, and displays solid, fluid, and probability recipes accurately. *(Est. ~1w by hand / ~45m AI)*

## [1.37.0] - 2026-12-01 ([#29](https://github.com/shthed/capygame/pull/29))

- Added automatic window-state persistence so reloading or returning from a background mobile tab restores your open Capypedia page, Settings tab, Capytorio drawer, or inspected tile right where you left off. *(Est. ~2d by hand / ~40m AI)*
- Made holding Zoom Out (`-`) climb seamlessly from any surface mode all the way to the Multiverse, and upgraded holding Zoom In (`+`) to dive smoothly back to your exact ground position in seconds. *(Est. ~2d by hand / ~30m AI)*
- Added `0.1x` and `0.5x` slow-motion tutorial speeds, calmer reading pauses, and full tutorial step Undo so players can study, rewind, and replay autopilot actions comfortably. *(Est. ~2.5d by hand / ~40m AI)*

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

- Added a dedicated [`CAPYTORIO.md`](./CAPYTORIO.md) guide covering Capytorio's architecture, gameplay systems, controls, and save format. *(Est. ~3h by hand / ~5m AI)*
- Audited and synchronized project guides, contributor docs, and Privacy Policy storage disclosures so documentation matches live behavior. *(Est. ~2h by hand / ~5m AI)*

## [1.31.0] - 2026-11-30 ([#17](https://github.com/shthed/capygame/pull/17))

- Combined **About CapyGame** and **Interactive Tutorials** directly into **Capypedia** under a new Guide category, accessible from all three game modes with Back/Forward navigation. *(Est. ~1d by hand / ~20m AI)*
- Split Capypedia data and icons into lightweight lazy chunks so pressing **Help** from Infinite Zoom or Forest Games opens instantly without downloading heavy 3D factory bundles. *(Est. ~3d by hand / ~45m AI)*

## [1.30.3] - 2026-11-29 ([#16](https://github.com/shthed/capygame/pull/16))

- Added CI job timeouts and automatic cancellation for superseded builds on GitHub Pages and Cloudflare workflows so newer commits deploy faster without getting stuck behind stale runs. *(Est. ~6h by hand / ~10m AI)*

## [1.30.2] - 2026-11-29 ([#15](https://github.com/shthed/capygame/pull/15))

- Switched CapyGame's source code to the **PolyForm Noncommercial License 1.0.0** and original creative assets to **CC BY-NC-SA 4.0**, keeping the game free to play, study, and mod noncommercially while preventing commercial repackaging. *(Est. ~1.5d by hand / ~20m AI)*
- Updated repository licenses, contributor docs, and Terms of Service (including explicit permission for gameplay recording and streaming) to match. *(Est. ~6h by hand / ~15m AI)*

## [1.30.1] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Moved the About CapyGame action buttons inside the scrollable modal body so they no longer take up permanent vertical space on mobile screens. *(Est. ~3h by hand / ~10m AI)*

## [1.30.0] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Made pressing **Help** while inspecting a building open its matching Capypedia entry directly with live context. *(Est. ~4h by hand / ~10m AI)*
- Added **Place More** and **Craft +1** buttons to the building inspector so you can equip or craft additional copies of an inspected building in one tap. *(Est. ~1d by hand / ~15m AI)*

## [1.29.0] - 2026-11-29 ([`0b42282`](https://github.com/shthed/capygame/commit/0b42282))

- Added mobile long-press support (450 ms hold with a visual progress bar and haptic feedback) across inventory, crafting, quickbar, and recipe slots to open Capypedia entries without needing a keyboard Alt key. *(Est. ~1.5d by hand / ~25m AI)*
- Made the Capytorio **Help** button automatically open the Capypedia entry for whichever inventory item or crafting recipe is currently selected. *(Est. ~6h by hand / ~15m AI)*

## [1.28.0] - 2026-11-29 ([`2a91f4b`](https://github.com/shthed/capygame/commit/2a91f4b))

- Added multi-tab save conflict protection so stale browser tabs never silently overwrite newer progress or resurrect deleted saves. When two open tabs diverge, an in-app banner lets you load the latest save or explicitly keep playing in the current tab. *(Est. ~1.5d by hand / ~25m AI)*
- Unified Capytorio's Character Inventory into one deduplicated grid with Owned/All and Craftable filters, and made tapping a craft tile select it first before crafting. *(Est. ~6h by hand / ~15m AI)*

## [1.27.0] - 2026-11-29 ([`4e03983`](https://github.com/shthed/capygame/commit/4e03983))

- Upgraded the Smart Starter-Factory tutorial to salvage UFO supplies first, build scalable direct-insertion smelting and gear lines, rotate or split the starter hub to fit tight terrain, and route belts around obstacles with underground tunnels. *(Est. ~1.5d by hand / ~30m AI)*
- Added automatic stall recovery, upstream self-repair, walk-while-crafting, dynamic re-routing around player-built obstacles, and reuse of existing player power or smelting builds. *(Est. ~1d by hand / ~20m AI)*

## [1.26.2] - 2026-11-29 ([`3308926`](https://github.com/shthed/capygame/commit/3308926))

- Renamed the Settings reset button to **Delete all save data** and added an in-app confirmation dialog so players cannot accidentally wipe progress in one click. *(Est. ~2h by hand / ~5m AI)*

## [1.26.1] - 2026-11-29 ([`92b171f`](https://github.com/shthed/capygame/commit/92b171f))

- Improved the Starter Factory tutorial's smelting layout, batched Supply Chest trips, and redesigned the tutorial director bar for cleaner mobile readability with a single speed-cycle button. *(Est. ~1d by hand / ~25m AI)*

## [1.26.0] - 2026-11-29 ([`92b171f`](https://github.com/shthed/capygame/commit/92b171f))

- Allowed placing any Belt Splitter directly on top of existing belts without demolishing them first, refunding replaced belts and carried items with full Undo/Redo support. *(Est. ~1d by hand / ~15m AI)*
- Made splitters passable so riding a belt into a splitter carries your Capybara smoothly through its output lanes like an item. *(Est. ~6h by hand / ~15m AI)*

## [1.25.3] - 2026-11-29 ([#14](https://github.com/shthed/capygame/pull/14))

- Hardened the post-deploy Cloudflare smoke test to fall back cleanly to API deployment checks when Cloudflare Bot Fight Mode challenges CI probes, preventing false deployment failures while keeping bot protection active. *(Est. ~1d by hand / ~15m AI)*

## [1.25.2] - 2026-11-29 ([`cc58456`](https://github.com/shthed/capygame/commit/cc58456))

- Fixed Starter Tutorial layout, smelting, and belt-starvation bugs on tight Nauvis seeds so all four starter outputs produce reliably across map presets. *(Est. ~4h by hand / ~10m AI)*
- Added obstacle-avoiding hero pathfinding, automatic pause when you take manual control, and clearer mobile recovery buttons (`Retry` and `World Gen`) if a build tile is blocked. *(Est. ~1.5d by hand / ~25m AI)*

## [1.25.1] - 2026-11-29 ([`3695e99`](https://github.com/shthed/capygame/commit/3695e99))

- Fixed a startup shader-warmup crash when a renderer is disposed or loses WebGL context by switching to cancellable, one-material-per-frame shader compilation. *(Est. ~6h by hand / ~10m AI)*
- Renamed user-facing "Capytoriopedia" labels to **Capypedia** and removed the redundant bottom footer for a cleaner encyclopedia layout. *(Est. ~2h by hand / ~5m AI)*

## [1.25.0] - 2026-11-29 ([`3695e99`](https://github.com/shthed/capygame/commit/3695e99))

- Added the interactive **Smart Starter-Factory (Autopilot)** tutorial for Capytorio, which scans your live map seed and walks your Capybara step-by-step through mining, smelting, crafting, power, and automated starter production. *(Est. ~2w by hand / ~1.5h AI)*
- Included live captions, Pause/Resume, speed controls (`1x`/`2x`/`4x`), a 3D ground beacon, and seamless Take Over so you can keep playing with the live factory at any moment. *(Est. ~6h by hand / ~15m AI)*

## [1.24.1] - 2026-11-29 ([`9f82491`](https://github.com/shthed/capygame/commit/9f82491))

- Smoothed Capytorio building collisions with rounded corners and a slimmer squeeze radius so your Capybara can slip comfortably between adjacent buildings and diagonal corners without clipping inside walls. *(Est. ~1d by hand / ~20m AI)*

## [1.24.0] - 2026-11-29 ([`d2067ee`](https://github.com/shthed/capygame/commit/d2067ee))

- Upgraded smart belt dragging on desktop and mobile to lay gap-free straight runs and 90-degree corners in one undoable stroke, and added in-place belt-line reversal that preserves carried items at zero extra cost. *(Est. ~1.5d by hand / ~25m AI)*
- Hid the Capytorio Redo button until an action has been undone to keep the HUD uncluttered. *(Est. ~2h by hand / ~5m AI)*

## [1.23.4] - 2026-11-29 ([#13](https://github.com/shthed/capygame/pull/13))

- Enabled dedicated `/beta/` and per-PR `/pull/<number>/` GitHub Pages preview deployments with automatic preview links posted on open pull requests, making it easy to test changes live before merging. *(Est. ~1.5d by hand / ~20m AI)*
- Added automatic cleanup of closed-PR preview folders while keeping the main site and `/beta/` preview protected. *(Est. ~1d by hand / ~15m AI)*

## [1.23.3] - 2026-11-29 ([#12](https://github.com/shthed/capygame/pull/12))

- Fixed the Capytorio World Generator drawer resetting unsaved edits on refresh ticks, added smooth live slider previews on fresh worlds, and cached terrain kernels so switching world settings feels snappy. *(Est. ~2.5d by hand / ~40m AI)*
- Sped up GitHub Actions CI by running type-checking and unit tests concurrently before production builds. *(Est. ~2d by hand / ~30m AI)*

## [1.23.2] - 2026-11-29 ([#11](https://github.com/shthed/capygame/pull/11))

- Added dedicated third-party license attribution crediting Frank Hamand's [`frankh/factorio-mapgen`](https://github.com/frankh/factorio-mapgen) WASM Nauvis terrain generator (`MIT`) and Wube Software game-data notices across About CapyGame and repository docs. *(Est. ~3d by hand / ~45m AI)*
- Refreshed `README.md` into a concise indie-game overview, cleaned up unused debug screenshots, and transitioned the repository to a standard dual FOSS license structure (later updated to PolyForm Noncommercial in `1.30.2`). *(Est. ~1.5d by hand / ~25m AI)*

## [1.23.1] - 2026-11-29 ([#10](https://github.com/shthed/capygame/pull/10))

- Updated repository CI maintenance tooling and contributor pull request workflow guidelines so automated pull requests are cleanly structured and easy to review. *(Est. ~2.5d by hand / ~45m AI)*

## [1.23.0] - 2026-11-29 ([#8](https://github.com/shthed/capygame/pull/8))

- Added an anonymous in-game **Send Feedback** modal in About and Settings backed by a rate-limited Cloudflare Worker relay, allowing players to report bugs or suggest features without needing a GitHub account. *(Est. ~3d by hand / ~30m AI)*

## [1.22.0] - 2026-11-29 ([#9](https://github.com/shthed/capygame/pull/9))

- Added a **Capytorio Inspiration & Attribution** card in About CapyGame and Capypedia thanking Wube Software for Factorio, clarifying non-affiliation, and linking to `wube/factorio-data`. *(Est. ~1d by hand / ~15m AI)*
- Added direct **Report a Bug** buttons in About and Settings alongside updated Privacy Policy and Terms of Service support links. *(Est. ~4h by hand / ~10m AI)*

## [1.21.0] - 2026-11-28 ([`effdac8`](https://github.com/shthed/capygame/commit/effdac8))

- Completely separated Forest World from Capytorio's surface map and physics so Forest terrain and obstacles never bleed into your factory. *(Est. ~1d by hand / ~15m AI)*
- Placed Forest World on the opposite hemisphere of Capy-Earth with dual orbital beacons and a new **Other Side** orbital maneuver, letting you fly your UFO freely between both worlds from orbit. *(Est. ~1.5d by hand / ~25m AI)*

## [1.20.0] - 2026-11-28 ([`eae27b2`](https://github.com/shthed/capygame/commit/eae27b2))

- Fixed UFO flight orientation so the craft faces forward with natural pitch and banking, improved high-altitude framing, raised cloud decks clear of factory views, and expanded sun/moon shadow draw distance. *(Est. ~4h by hand / ~10m AI)*
- Added automatic Landing Pad touchdown when zooming down over the pad, defaulted Capytorio to the Inspect tool, scaled walking speed with camera height, and enabled the on-foot Home button to sprint back to base. *(Est. ~1d by hand / ~25m AI)*

## [1.19.1] - 2026-11-28 ([`4ce3d5a`](https://github.com/shthed/capygame/commit/4ce3d5a))

- Fixed the flying UFO turning transparent or disappearing at high altitudes and replaced the abrupt orbit-to-ground jump with a smooth, reversible atmospheric entry transition. *(Est. ~4h by hand / ~10m AI)*

## [1.19.0] - 2026-11-28 ([`a2b4c46`](https://github.com/shthed/capygame/commit/a2b4c46))

- Added automatic browser-storage location persistence so reloading CapyGame returns you to your exact last game mode, factory tile, Forest spot, or Infinite Zoom scale—even inside embedded preview frames—while still letting explicit `#hash` links take priority. *(Est. ~2d by hand / ~40m AI)*

## [1.18.0] - 2026-11-28 ([`9d0d6f3`](https://github.com/shthed/capygame/commit/9d0d6f3))

- Added shareable deep-link URL hashes (`#factory,x,z`, `#zoom,level`, and `#forest`) that boot straight into the requested mode and location and stay synced as you explore. *(Est. ~1d by hand / ~20m AI)*

## [1.17.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Unified the surface and space zoom controls into one pixel-locked bottom-right rail so you can hold `-` smoothly from ground level all the way to the Multiverse without buttons shifting underneath your thumb. *(Est. ~1d by hand / ~20m AI)*

## [1.16.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Moved the flying altitude readout into the top-right info card, moved **Home** and **Enter Orbit** onto the bottom-right icon rail, and compacted the Capytorio quickbar into a single clean row with a combined Character button for Inventory and Crafting. *(Est. ~6h by hand / ~15m AI)*

## [1.15.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Added a live flying altitude readout and locked the UFO camera smoothly to the craft across all altitudes, eliminating high-altitude sky clipping and ensuring seamless jumps from air flight into planetary orbit. *(Est. ~1d by hand / ~25m AI)*

## [1.14.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Centered UFO landings directly onto the Home Landing Pad with an animated pad deployment and Capybara disembark hop, and made launching Capytorio from space smoothly zoom through every cosmic scale down to the surface. *(Est. ~1d by hand / ~20m AI)*

## [1.13.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Improved high-altitude UFO camera framing and boosted upper-atmosphere flight speeds so exploring distant continents feels fast and readable. *(Est. ~6h by hand / ~15m AI)*
- Replaced the Surveyor Beacon with an interactive **Landing Pad** at `(0, 0)` that stores starter supplies and supplies 12 MW of continuous base power right from the start. *(Est. ~6h by hand / ~15m AI)*

## [1.12.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Made **Land UFO** appear only when hovering low over clear dry land, added an **Enter Orbit** button at high altitude, synced the tile inspector underneath your flying UFO, and added an in-flight **Home** autopilot button. *(Est. ~2d by hand / ~30m AI)*

## [1.11.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Simplified the Capytorio top HUD into one uncluttered line, tucked World Generator and Alt-Mode into the Menu strip, and added a dedicated **Capytorio** tab inside Settings. *(Est. ~1d by hand / ~20m AI)*

## [1.10.0] - 2026-11-28 ([`374071b`](https://github.com/shthed/capygame/commit/374071b))

- Reorganized Settings into five accessible tabs (`Gameplay`, `Graphics`, `World`, `Audio`, and `Saves & App`) with keyboard navigation and a pinned Basic/Advanced toggle for quicker discovery. *(Est. ~1d by hand / ~20m AI)*

## [1.9.1] - 2026-11-28 ([`5152f36`](https://github.com/shthed/capygame/commit/5152f36))

- Fixed dry land turning light blue at mid-altitude zoom, smoothed UFO climbing during local air flight, and reset Capytorio zoom cleanly to ground level when returning from orbit. *(Est. ~4h by hand / ~10m AI)*

## [1.9.0] - 2026-11-28 ([`adc5e70`](https://github.com/shthed/capygame/commit/adc5e70))

- Removed the stuck static boot overlay so CapyGame loads directly into the live 3D viewport, and added solid building and UFO collisions while keeping flat belts walkable. *(Est. ~4h by hand / ~10m AI)*
- Added local-air UFO fast-travel flight with a live dry-land landing reticle so you can take off, cruise over your factory, and land anywhere on dry ground. *(Est. ~1d by hand / ~15m AI)*

## [1.8.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Added a 5-ring planetary terrain clipmap with live factory footprints, procedural drifting cloud layers, and atmospheric haze so Nauvis coastlines, forests, and factories remain crisp all the way from ground level into high orbit. *(Est. ~1.5w by hand / ~1h AI)*

## [1.7.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Integrated the genuine `frankh/factorio-mapgen` WebAssembly Nauvis terrain generator for authentic biomes, all 6 resources, and 18 tree species, while expanding 3D view distance and adding automatic FPS-adaptive detail scaling. *(Est. ~2w by hand / ~1.5h AI)*

## [1.6.1] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Fixed overlapping mixed-resource ore blobs and ore bleeding into water, giving each resource clean separation, dry shoreline buffers, crisper coastlines, and proper pumpjack spacing. *(Est. ~4h by hand / ~10m AI)*

## [1.6.0] - 2026-11-27 ([`02347b7`](https://github.com/shthed/capygame/commit/02347b7))

- Added a live seeded Factorio-style World Generator drawer with 5 biomes, 5 world presets, and Factorio map exchange string import/export so players can customize and preview new worlds instantly. *(Est. ~1w by hand / ~45m AI)*
- Added all 6 Nauvis resources including Crude Oil and Uranium Ore along with Pumpjacks, Centrifuges, Solid Fuel, and Nuclear Fuel Cells. *(Est. ~1d by hand / ~20m AI)*

## [1.5.2] - 2026-11-27 ([`a8efd1e`](https://github.com/shthed/capygame/commit/a8efd1e))

- Updated the app title to **CapyBoop Game** and fixed mobile Capytorio HUD spacing so quickbar buttons, zoom controls, and the top-right tile info panel reflow cleanly without clipping or overlapping. *(Est. ~4h by hand / ~10m AI)*

## [1.5.1] - 2026-11-27 ([`43238cc`](https://github.com/shthed/capygame/commit/43238cc))

- Added a concise Terms of Service page and embedded in-game viewer alongside Privacy Policy in About and Settings, clarifying free client-side play and player save ownership. *(Est. ~4h by hand / ~10m AI)*

## [1.5.0] - 2026-11-27 ([`601caca`](https://github.com/shthed/capygame/commit/601caca))

- Overhauled Web Audio into a warm 3-bus studio mixer with mode-specific ambient soundscapes, subtle wooden UI clicks, and independent Master, SFX, Music, and UI Click controls in Settings. *(Est. ~1w by hand / ~45m AI)*
- Split Capytorio into smaller on-demand chunks for faster startup and added a graceful recovery overlay if the browser temporarily loses WebGL graphics context. *(Est. ~1.5d by hand / ~25m AI)*

## [1.4.2] - 2026-11-27 ([`1ff5c7a`](https://github.com/shthed/capygame/commit/1ff5c7a))

- Adjusted cross-origin headers so Google Sign-In popups and profile avatars work cleanly, and fixed embedded preview iframe focus traps and first-click freezes so clicking in and out of the game feels seamless. *(Est. ~6h by hand / ~15m AI)*

## [1.4.1] - 2026-11-27 ([`49cb238`](https://github.com/shthed/capygame/commit/49cb238))

- Replaced the Firebase SDK with direct, lazy-loaded Google Identity Services OAuth for Google Drive cloud saves, cutting bundle weight while keeping tokens strictly in memory. *(Est. ~1d by hand / ~20m AI)*

## [1.4.0] - 2026-11-26 ([`e73ada7`](https://github.com/shthed/capygame/commit/e73ada7))

- Upgraded save portability with full-profile JSON backup/restore and optional Google Drive cloud sync featuring side-by-side overwrite/restore confirmations, plus Android Play Games detection. *(Est. ~1d by hand / ~25m AI)*
- Restored fast lazy cold-boot loading of 3D bundles, fixed Forest Micro-Glade fade transitions, and added Play Store preflight readiness checks. *(Est. ~3h by hand / ~10m AI)*

## [1.3.0] - 2026-11-26 ([`af5a859`](https://github.com/shthed/capygame/commit/af5a859))

- Lazy-loaded Forest districts, micro-dioramas, and universe shaders on demand to keep initial loads fast, added Android hardware Back button dismissal for modals, and applied notch and gesture-bar safe-area insets across the HUD. *(Est. ~2d by hand / ~30m AI)*
- Added Google Play TWA packaging scaffolding and refreshed store screenshots. *(Est. ~4h by hand / ~10m AI)*

## [1.2.10] - 2026-11-26 ([`ee68d76`](https://github.com/shthed/capygame/commit/ee68d76))

- Trimmed startup bundle and Service Worker precache weight by lazy-loading secondary modals, moving periodic factory autosaves off animation frames to eliminate hitches, and replacing a stale Forest bounty with **Orchard Shake**. *(Est. ~1d by hand / ~20m AI)*

## [1.2.9] - 2026-11-26 ([`c6f8f8f`](https://github.com/shthed/capygame/commit/c6f8f8f))

- Switched to mode-scoped lazy world building and leaner NPC crowd detail so entering Capytorio skips downloading Forest physics and switching modes no longer causes brief freezes. *(Est. ~1d by hand / ~20m AI)*

## [1.2.8] - 2026-11-26 ([`1827c35`](https://github.com/shthed/capygame/commit/1827c35))

- Restored lazy loading of 3D bundles, replaced the oversized favicon with a lightweight SVG, and cleaned up mobile top-bar crowding across all three modes. *(Est. ~3h by hand / ~5m AI)*

## [1.2.7] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Toned down harsh bloom halos on shiny glass, metal, and water surfaces so reflections look natural and comfortable on the eyes. *(Est. ~6h by hand / ~10m AI)*

## [1.2.6] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Restored one-tap Forest and Capytorio quick-skip buttons in the Infinite Zoom bottom bar and displayed the active zoom scale cleanly in both Basic and Advanced modes. *(Est. ~1d by hand / ~20m AI)*

## [1.2.5] - 2026-11-26 ([`ce8914b`](https://github.com/shthed/capygame/commit/ce8914b))

- Fixed a startup crash when toggling flight trajectory during Infinite Zoom, added selectable error text with one-tap Copy Error buttons, and stopped CapyGame from stealing keyboard focus when running in an unfocused embedded window. *(Est. ~3h by hand / ~10m AI)*

## [1.2.4] - 2026-11-26 ([`7de1d4e`](https://github.com/shthed/capygame/commit/7de1d4e))

- Renamed "CapyGame 3D" to **CapyGame** across titles, manifests, and documentation. *(Est. ~2h by hand / ~10m AI)*

## [1.2.3] - 2026-11-26 ([`0e74465`](https://github.com/shthed/capygame/commit/0e74465))

- Standardized 3D rendering on WebGL2 across desktop and mobile for consistent cosmic visuals without experimental backend glitches, and fixed medium-width Infinite Zoom HUD overlap. *(Est. ~6h by hand / ~15m AI)*

## [1.2.2] - 2026-11-26 ([`0e74465`](https://github.com/shthed/capygame/commit/0e74465))

- Softened harsh metallic glare across Capytorio machines and terrain with richer satin finishes, replaced Alt-Mode text labels with crisp item icons, and switched Undo/Redo to compact icon buttons for mobile screens. *(Est. ~1d by hand / ~20m AI)*

## [1.2.1] - 2026-11-26 ([`1215ee0`](https://github.com/shthed/capygame/commit/1215ee0))

- Smoothed Infinite Zoom transitions from Planet down to DNA by removing visual gaps, adding a Chromatin Fiber bridge into the DNA helix, and smoothing sky crossfades and camera pitch. *(Est. ~1d by hand / ~20m AI)*

## [1.2.0] - 2026-11-26 ([`1215ee0`](https://github.com/shthed/capygame/commit/1215ee0))

- Separated CapyGame into three focused standalone modes (**Infinite Zoom**, **Forest Games**, and **Capytorio**) with a top-bar switcher so each mode has a clean world, lighting, and HUD. *(Est. ~1.5w by hand / ~1h AI)*
- Made Infinite Zoom a pure continuous zoom from Multiverse to Planck scale and unified all four Forest mini-games onto one bridge-free island connected by meadow footpaths. *(Est. ~1d by hand / ~20m AI)*

## [1.1.2] - 2026-11-25 ([`c42f727`](https://github.com/shthed/capygame/commit/c42f727))

- Enabled moving freely around your Capytorio factory while Copy, Cut, or Paste blueprint mode is active, with the blueprint ghost tracking smoothly alongside your cursor or Capybara. *(Est. ~3h by hand / ~10m AI)*

## [1.1.1] - 2026-11-25 ([`c42f727`](https://github.com/shthed/capygame/commit/c42f727))

- Improved cold-boot speed by splitting Three.js out of the initial entry bundle, lazily building Alpine mountain meshes, compiling shaders asynchronously, and enabling Service Worker navigation preload. *(Est. ~1.5d by hand / ~25m AI)*

## [1.1.0] - 2026-11-25 ([`4536578`](https://github.com/shthed/capygame/commit/4536578))

- Renamed the overview modal to **About CapyGame** with live version display, added interactive tutorial launchers with a non-blocking step banner, and made the Help button easy to reach across all modes. *(Est. ~2h by hand / ~5m AI)*
- Adopted SemVer versioning and synchronized `CHANGELOG.md` workflow rules. *(Est. ~2h by hand / ~5m AI)*

## [1.0.0] - 2026-11-25

Initial `1.0.0` development history spanning `2026-11-10` through `2026-11-25` prior to adopting incremental SemVer releases.

### 2026-11-25

- Restored clean `npm ci` lockfile sync, simplified unit test execution, fixed the Capytorio integrity percentage readout and repair tooltip, disposed `InstancedMesh` GPU buffers, and tightened Service Worker and error boundary origin isolation ([`4fff42d`](https://github.com/shthed/capygame/commit/4fff42d)). *(Est. ~6h by hand / ~15m AI)*
- Added deployment safeguards, security headers, and engine/physics/UI hardening across the codebase ([`433059c`](https://github.com/shthed/capygame/commit/433059c)). *(Est. ~1.5d by hand / ~25m AI)*
- Fixed 1-frame UFO touchdown camera/hero pops, aligned Capytorio orbital fade curves, optimized camera handling and audio state transitions, and removed oversized debug media ([`122f2de`](https://github.com/shthed/capygame/commit/122f2de)). *(Est. ~1d by hand / ~15m AI)*
- Optimized scene rendering and culling specifically for Capytorio factory mode ([`cac52dd`](https://github.com/shthed/capygame/commit/cac52dd)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-24

- Added the UFO boarding and orbital flight launch/landing sequence between surface worlds and space ([`624f890`](https://github.com/shthed/capygame/commit/624f890)). *(Est. ~1.5w by hand / ~1h AI)*
- Implemented the crisp Alt-Mode overlay layer displaying recipes and machine icons in Capytorio ([`f3f0a70`](https://github.com/shthed/capygame/commit/f3f0a70)). *(Est. ~1d by hand / ~15m AI)*
- Normalized triangle winding for curved transport belts so belt geometry renders right-side-out ([`ac7514b`](https://github.com/shthed/capygame/commit/ac7514b)). *(Est. ~6h by hand / ~15m AI)*
- Optimized development server configuration ([`f587f0b`](https://github.com/shthed/capygame/commit/f587f0b)). *(Est. ~1h by hand / ~5m AI)*
- Added the steam turbine machine and expanded entity icon variants ([`7fa5e6c`](https://github.com/shthed/capygame/commit/7fa5e6c)). *(Est. ~6h by hand / ~15m AI)*
- Optimized Service Worker caching and lazy-loaded heavy UI panels ([`0b01a6f`](https://github.com/shthed/capygame/commit/0b01a6f)). *(Est. ~6h by hand / ~15m AI)*
- Optimized terrain rendering performance and HUD telemetry updates ([`b26f3ad`](https://github.com/shthed/capygame/commit/b26f3ad)). *(Est. ~6h by hand / ~10m AI)*
- Ignored the `.aistudio` directory in git ([`ea2ebff`](https://github.com/shthed/capygame/commit/ea2ebff)). *(Est. ~0.5h by hand / ~2m AI)*
- Cleaned up Capytorio engine internals and UI assets ([`cb4fd7a`](https://github.com/shthed/capygame/commit/cb4fd7a)). *(Est. ~4h by hand / ~10m AI)*
- Cleaned up shader warmup state and optimized dependencies ([`32ed210`](https://github.com/shthed/capygame/commit/32ed210)). *(Est. ~3h by hand / ~5m AI)*
- Added Factorio blueprint string import and export support to Capytorio ([`c69ef3f`](https://github.com/shthed/capygame/commit/c69ef3f)). *(Est. ~4d by hand / ~40m AI)*

### 2026-11-23

- Enabled GitHub Pages auto-deploy on `capyboop/capygame` and guarded build artifact propagation ([#7](https://github.com/shthed/capygame/pull/7)) ([`086df33`](https://github.com/shthed/capygame/commit/086df33)). *(Est. ~1h by hand / ~5m AI)*
- Added offshore pump support for Capytorio and refined dev server config ([`666d48b`](https://github.com/shthed/capygame/commit/666d48b)). *(Est. ~6h by hand / ~15m AI)*
- Updated 3rd-person sightline occlusion to smooth `4x4` screen-space Bayer dither transparency ([`0f4a0d7`](https://github.com/shthed/capygame/commit/0f4a0d7)). *(Est. ~6h by hand / ~15m AI)*
- Switched sightline occlusion to a focused play-area cutout corridor ([`d07b164`](https://github.com/shthed/capygame/commit/d07b164)). *(Est. ~6h by hand / ~10m AI)*
- Added public community docs, issue/PR templates, and clean-room replay workflow for `capyboop/capygame` ([#6](https://github.com/shthed/capygame/pull/6)) ([`d9afb09`](https://github.com/shthed/capygame/commit/d9afb09)). *(Est. ~6h by hand / ~15m AI)*
- Implemented custom Capytorio hover tooltips and optimized cosmic initialization ([`69d5464`](https://github.com/shthed/capygame/commit/69d5464)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-22

- Implemented entity settings copy and paste across Capytorio factory machines ([`4c9b7d6`](https://github.com/shthed/capygame/commit/4c9b7d6)). *(Est. ~3h by hand / ~5m AI)*
- Added the built-in Capytoriopedia (`Pedia`) reference system ([`e52b08e`](https://github.com/shthed/capygame/commit/e52b08e)). *(Est. ~6h by hand / ~15m AI)*
- Added support for partial blueprint pasting when some tiles are obstructed ([`e9e93e2`](https://github.com/shthed/capygame/commit/e9e93e2)). *(Est. ~1d by hand / ~15m AI)*
- Added clipboard copy and cut selection tools for factory layouts ([`42eb77b`](https://github.com/shthed/capygame/commit/42eb77b)). *(Est. ~3h by hand / ~5m AI)*
- Implemented interactive box and lasso clipboard selection controls ([`72b4742`](https://github.com/shthed/capygame/commit/72b4742)). *(Est. ~6h by hand / ~15m AI)*
- Added tile hover previews and machine inspection state in Capytorio ([`c990705`](https://github.com/shthed/capygame/commit/c990705)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-21

- Extracted the Capytorio interface into a dedicated `CapytorioHud` component ([`04bf89a`](https://github.com/shthed/capygame/commit/04bf89a)). *(Est. ~6h by hand / ~15m AI)*
- Updated Cloudflare Worker routing to redirect `capyboop.com/paint` and `paint.capyboop.com` straight to `capypaint.com` ([#5](https://github.com/shthed/capygame/pull/5)) ([`27478a0`](https://github.com/shthed/capygame/commit/27478a0)). *(Est. ~1h by hand / ~5m AI)*

### 2026-11-19

- Added Cloudflare Worker redirect from `capyboop.com/paint` to `paint.capyboop.com` ([#4](https://github.com/shthed/capygame/pull/4)) ([`75c1a7d`](https://github.com/shthed/capygame/commit/75c1a7d)). *(Est. ~1h by hand / ~5m AI)*
- Implemented the dual-lane transport belt simulation and distinct 3D item shapes ([`8185fc9`](https://github.com/shthed/capygame/commit/8185fc9)). *(Est. ~1.5w by hand / ~1h AI)*
- Configured Cloudflare Worker deployment for `capyboop.com` ([#3](https://github.com/shthed/capygame/pull/3)) ([`5114f04`](https://github.com/shthed/capygame/commit/5114f04)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-18

- Implemented mobile zoom controls and smooth orbit-to-surface transitions ([`fa2e6ca`](https://github.com/shthed/capygame/commit/fa2e6ca)). *(Est. ~6h by hand / ~15m AI)*
- Refined the Capytorio UI, pocket crafting workflow, and HUD responsiveness ([`68ebd75`](https://github.com/shthed/capygame/commit/68ebd75)). *(Est. ~6h by hand / ~15m AI)*
- Updated cosmic Playwright tests to use reliable click interactions ([`73f8318`](https://github.com/shthed/capygame/commit/73f8318)). *(Est. ~6h by hand / ~15m AI)*

### 2026-11-17

- Added the Capytorio Lua data integration layer for Factorio-compatible recipes and technologies ([`41f78bb`](https://github.com/shthed/capygame/commit/41f78bb)). *(Est. ~1w by hand / ~45m AI)*
- Added orbital/surface gameplay math helpers and updated store metadata ([`1a9574c`](https://github.com/shthed/capygame/commit/1a9574c)). *(Est. ~1d by hand / ~20m AI)*

### 2026-11-16

- Persisted the player's Straight vs. Spiral flight trajectory preference in settings ([`575b7c2`](https://github.com/shthed/capygame/commit/575b7c2)). *(Est. ~6h by hand / ~15m AI)*
- Set curved 360-degree Spiral flight as the default space trajectory ([`207a875`](https://github.com/shthed/capygame/commit/207a875)). *(Est. ~6h by hand / ~10m AI)*
- Refactored spaceship cruise control physics for smooth momentum-damped flight ([`b80afaa`](https://github.com/shthed/capygame/commit/b80afaa)). *(Est. ~1d by hand / ~15m AI)*
- Replaced the space speed slider with compact 3-button media transport controls (`Rewind`, `Play/Pause`, `Fast Forward`) ([`9b4968d`](https://github.com/shthed/capygame/commit/9b4968d)). *(Est. ~1d by hand / ~15m AI)*
- Updated hero starting positions and tuned jump physics in tests ([`43bd6a9`](https://github.com/shthed/capygame/commit/43bd6a9)). *(Est. ~2h by hand / ~10m AI)*

### 2026-11-15

- Added fullscreen toggle support and vertical spine physics coupling ([`49ea9b4`](https://github.com/shthed/capygame/commit/49ea9b4)). *(Est. ~1d by hand / ~20m AI)*
- Implemented Dachshund Capy-Snake hybrid body mechanics and orange trail growth ([`7e13347`](https://github.com/shthed/capygame/commit/7e13347)). *(Est. ~6h by hand / ~15m AI)*
- Updated world scale parameters and Play Store roadmap documentation ([`140a5cd`](https://github.com/shthed/capygame/commit/140a5cd)). *(Est. ~3h by hand / ~10m AI)*
- Added `UniverseScaleMath` utilities and expanded the unit test suite ([`9c8f0a9`](https://github.com/shthed/capygame/commit/9c8f0a9)). *(Est. ~6h by hand / ~15m AI)*
- Updated E2E test coverage and improved PWA offline cache resilience ([`1229827`](https://github.com/shthed/capygame/commit/1229827)). *(Est. ~6h by hand / ~15m AI)*
- Merged pull request [#2](https://github.com/shthed/capygame/pull/2) (`shthed/docs/drop-3d-branding`) dropping the `3D` suffix across docs ([`2b2f08b`](https://github.com/shthed/capygame/commit/2b2f08b)). *(Est. ~1h by hand / ~5m AI)*
- Merged pull request [#1](https://github.com/shthed/capygame/pull/1) (`shthed/antigravity/capyboop-mirror-and-ci`) setting up the public mirror and CI ([`683ab10`](https://github.com/shthed/capygame/commit/683ab10)). *(Est. ~3d by hand / ~1h AI)*
- Dropped the `3D` suffix from CapyGame repository documentation ([`ad2f23c`](https://github.com/shthed/capygame/commit/ad2f23c)). *(Est. ~1h by hand / ~5m AI)*
- Added the Forest Micro-Diorama glade system (`10^-2 m`) with 11 randomized specimens ([`9218c9f`](https://github.com/shthed/capygame/commit/9218c9f)). *(Est. ~1w by hand / ~45m AI)*

### 2026-11-14

- Configured the clean-room `capyboop` mirror and hardened CI workflows ([`6bb73cc`](https://github.com/shthed/capygame/commit/6bb73cc)). *(Est. ~6h by hand / ~10m AI)*
- Added kid-friendly Basic Mode and automated scale-band thumbnail captures ([`e36edf9`](https://github.com/shthed/capygame/commit/e36edf9)). *(Est. ~6h by hand / ~15m AI)*
- Implemented the Yuzu Mountain ghost recording and playback system ([`4a36345`](https://github.com/shthed/capygame/commit/4a36345)). *(Est. ~6h by hand / ~15m AI)*
- Configured Cloudflare Pages deployment pipeline ([`e87b664`](https://github.com/shthed/capygame/commit/e87b664)). *(Est. ~4h by hand / ~10m AI)*
- Implemented low-memory mode to bound GPU texture and buffer footprint ([`d7c1925`](https://github.com/shthed/capygame/commit/d7c1925)). *(Est. ~6h by hand / ~15m AI)*
- Implemented `O(1)` hidden-subtree scene matrix culling and WebGPU optimizations ([`1404b95`](https://github.com/shthed/capygame/commit/1404b95)). *(Est. ~1d by hand / ~20m AI)*
- Updated the application favicon ([`3b1188b`](https://github.com/shthed/capygame/commit/3b1188b)). *(Est. ~1h by hand / ~5m AI)*
- Added desktop/iframe mouselook camera controls and configurable sensitivity/inversion settings ([`6aaa597`](https://github.com/shthed/capygame/commit/6aaa597)). *(Est. ~1d by hand / ~15m AI)*

### 2026-11-13

- Expanded universe zoom scale documentation and updated the project roadmap ([`0406b46`](https://github.com/shthed/capygame/commit/0406b46)). *(Est. ~3h by hand / ~10m AI)*
- Integrated native WebGPU initialization and Three.js Shading Language (TSL) pipelines ([`97b4710`](https://github.com/shthed/capygame/commit/97b4710)). *(Est. ~1.5w by hand / ~1h AI)*
- Added the Chrono-Vessel spacecraft rig and Chrono-Genesis pilot/universe setup configurator ([`bdd094c`](https://github.com/shthed/capygame/commit/bdd094c)). *(Est. ~1w by hand / ~45m AI)*

### 2026-11-12

- Implemented whole-screen sightline clearing for unobstructed 3rd-person visibility ([`74c0a5b`](https://github.com/shthed/capygame/commit/74c0a5b)). *(Est. ~6h by hand / ~15m AI)*
- Implemented localized sightline occlusion fading ([`8d3cda4`](https://github.com/shthed/capygame/commit/8d3cda4)). *(Est. ~6h by hand / ~15m AI)*
- Added automated unit testing, updated helper scripts, and synced docs ([`0083a36`](https://github.com/shthed/capygame/commit/0083a36)). *(Est. ~6h by hand / ~15m AI)*
- Implemented the unified stellar system architecture for continuous cosmic zooming ([`1892f0b`](https://github.com/shthed/capygame/commit/1892f0b)). *(Est. ~1.5w by hand / ~1h AI)*
- Flattened the repository directory structure to the project root ([`cefcc16`](https://github.com/shthed/capygame/commit/cefcc16)). *(Est. ~6h by hand / ~10m AI)*

### 2026-11-10

- Removed Android APK build steps from the web deployment workflow ([`228c96a`](https://github.com/shthed/capygame/commit/228c96a)). *(Est. ~3h by hand / ~10m AI)*
- Improved robustness of the Android build pipeline step ([`b19e0f6`](https://github.com/shthed/capygame/commit/b19e0f6)). *(Est. ~6h by hand / ~10m AI)*
- Updated application configuration and build pipeline scripts ([`e68e13e`](https://github.com/shthed/capygame/commit/e68e13e)). *(Est. ~4h by hand / ~10m AI)*
- Expanded CapyGame with DNA evolution traits and Sanctuary building placement ([`3323d36`](https://github.com/shthed/capygame/commit/3323d36)). *(Est. ~6h by hand / ~15m AI)*
- Added GitHub Actions automation for cleaning up stale branches and PR previews ([`50ab5a9`](https://github.com/shthed/capygame/commit/50ab5a9)). *(Est. ~6h by hand / ~15m AI)*
- Initial commit establishing the CapyGame 3D universe simulator and archipelago ([`af29e1e`](https://github.com/shthed/capygame/commit/af29e1e)). *(Est. ~4w by hand / ~3h AI)*
