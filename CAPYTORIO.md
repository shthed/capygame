# Capytorio Subgame Technical & Design Reference

**Capytorio** is CapyGame's standalone 3D factory-automation subgame, lovingly inspired by Factorio (by Wube Software). Players land on an unbounded Nauvis-inspired mineral frontier, harvest citrus orchards and ore patches, wire up drills, belts, inserters, furnaces, assemblers, power networks, and research labs, blueprint factory blocks, follow the optional Smart Starter-Factory Autopilot tutorial, and launch an orbital Yuzu Rocket / UFO.

For overall multi-mode engine architecture, rendering, physics, and settings, see [`GAME.md`](./GAME.md). For full test commands and CI gates, see [`TESTING.md`](./TESTING.md).

---

## 1. World Isolation & Lazy-Loaded Chunk Architecture

Capytorio is isolated both spatially (`wx >= 500`, anchored at `CAPYTORIO_WORLD_ORIGIN_X = 1200`, `CAPYTORIO_WORLD_ORIGIN_Z = 0`, tile size `2.5 m`, `16x16` chunks) and at the bundle level in [`vite.config.ts`](./vite.config.ts). Entering **Infinite Zoom** or **Forest Games** never downloads the Capytorio 3D renderer, simulation engine, WASM terrain generator, or starter tutorial planner.

- **`capy-tutorial-catalog`** ([`src/capygame/engine/TutorialCatalog.ts`](./src/capygame/engine/TutorialCatalog.ts)): Loaded when opening Help/Capypedia or starting any tutorial across all 3 modes (kept lightweight with zero Capytorio data imports).
- **`feature-capytorio-catalog`** ([`CapytorioPedia.ts`](./src/capygame/engine/CapytorioPedia.ts), [`CapytorioData.ts`](./src/capygame/engine/CapytorioData.ts), [`CapytorioLuaParser.ts`](./src/capygame/engine/CapytorioLuaParser.ts), [`capytorioLuaDefaults.ts`](./src/capygame/engine/capytorioLuaDefaults.ts)): Loaded on demand when opening **Capypedia** (`? Help`) or entering Capytorio mode. Pure data only (zero Three.js or WASM imports).
- **`feature-capytorio-icons`** ([`CapytorioSlotIcon.tsx`](./src/capygame/components/CapytorioSlotIcon.tsx), [`capytorio/CapytorioLongPress.ts`](./src/capygame/components/capytorio/CapytorioLongPress.ts)): Loaded on demand with Capypedia or the Capytorio HUD for shared SVG item/machine icons and mobile 450 ms long-press inspection.
- **`feature-capytorio-hud`** ([`CapytorioHud.tsx`](./src/capygame/components/CapytorioHud.tsx), [`components/capytorio/`](./src/capygame/components/capytorio) — Inventory/Craft, Quickbar, Tech, Blueprint Library, Tooltip): Loaded only when entering **Capytorio** mode.
- **`feature-capytorio-sim`** ([`CapytorioFactoryEngine.ts`](./src/capygame/engine/CapytorioFactoryEngine.ts), [`FactorioBlueprintCodec.ts`](./src/capygame/engine/FactorioBlueprintCodec.ts), [`capytorio/CapytorioLogisticsMath.ts`](./src/capygame/engine/capytorio/CapytorioLogisticsMath.ts), [`CapytorioBlueprintService.ts`](./src/capygame/engine/capytorio/CapytorioBlueprintService.ts), [`CapytorioCraftingQueue.ts`](./src/capygame/engine/capytorio/CapytorioCraftingQueue.ts), [`CapytorioSerializer.ts`](./src/capygame/engine/capytorio/CapytorioSerializer.ts), [`CapytorioTerrainGen.ts`](./src/capygame/engine/capytorio/CapytorioTerrainGen.ts), [`CapytorioAdaptiveLod.ts`](./src/capygame/engine/capytorio/CapytorioAdaptiveLod.ts), [`FactorioMapExchangeCodec.ts`](./src/capygame/engine/capytorio/FactorioMapExchangeCodec.ts)): Loaded via [`CapytorioModuleLoader.ts`](./src/capygame/engine/capytorio/CapytorioModuleLoader.ts) (`loadCapytorioRuntime()`) only when entering **Capytorio** mode.
- **`feature-capytorio-3d`** ([`CapytorioMeshBuilder.ts`](./src/capygame/engine/CapytorioMeshBuilder.ts), [`CapytorioAltIconRenderer.ts`](./src/capygame/engine/CapytorioAltIconRenderer.ts), [`capytorio/CapytorioPlanetarySurfaceLayer.ts`](./src/capygame/engine/capytorio/CapytorioPlanetarySurfaceLayer.ts)): Loaded with the Capytorio runtime for pooled 3D factory meshes, Alt-Mode icons, and orbital surface textures.
- **`feature-capytorio-mapgen`** ([`src/capygame/engine/capytorio/factorioMapgen/`](./src/capygame/engine/capytorio/factorioMapgen)): Lazy-loaded WebAssembly Nauvis terrain and resource noise-expression generator.
- **`feature-capytorio-tutorial`** ([`CapytorioStarterTutorialPlanner.ts`](./src/capygame/engine/capytorio/CapytorioStarterTutorialPlanner.ts), [`CapytorioStarterTutorialRunner.ts`](./src/capygame/engine/capytorio/CapytorioStarterTutorialRunner.ts)): Loaded only when launching the **Smart Starter Factory Autopilot** tutorial.

Non-bundled entry shims ([`CapytorioStateGuard.ts`](./src/capygame/engine/capytorio/CapytorioStateGuard.ts), [`CapytorioModuleLoader.ts`](./src/capygame/engine/capytorio/CapytorioModuleLoader.ts), [`CapytorioPediaView.tsx`](./src/capygame/components/CapytorioPediaView.tsx), [`CapytorioEntityInfoPanel.tsx`](./src/capygame/components/CapytorioEntityInfoPanel.tsx), [`CapytorioWorldGenDrawer.tsx`](./src/capygame/components/capytorio/CapytorioWorldGenDrawer.tsx), [`CapytorioWorldGenSync.ts`](./src/capygame/components/capytorio/CapytorioWorldGenSync.ts), [`CapytorioTutorialDirectorBar.tsx`](./src/capygame/components/CapytorioTutorialDirectorBar.tsx)) stay split as standalone lazy imports so the core React shell ([`CapyGameView.tsx`](./src/capygame/components/CapyGameView.tsx)) never pulls `feature-capytorio-*` into initial page loads.

---

## 2. Module Inventory

### Core Data, Lua Parser & Encyclopedia

- **[`public/data/capytorio/recipe.lua`](./public/data/capytorio/recipe.lua)**: Canonical Factorio 2.1.25 `data:extend` crafting recipe table (`106` recipes) embedded via Vite plugin ([`capytorioLuaDefaults.ts`](./src/capygame/engine/capytorioLuaDefaults.ts)) and hot-reloadable at runtime.
- **[`public/data/capytorio/technology.lua`](./public/data/capytorio/technology.lua)**: Canonical Factorio 2.1.25 `data:extend` technology tree (`28` technologies) defining unlock prerequisites and science pack requirements.
- **[`src/capygame/engine/CapytorioLuaParser.ts`](./src/capygame/engine/CapytorioLuaParser.ts)**: Zero-dependency Lua `data:extend` parser supporting Factorio 2.1 `categories` arrays (`smelting`, `rocket-building`, `crafting`), `0.5s` default `energy_required`, crafting subgroups, ingredients, results, and runtime external `.lua` mods.
- **[`src/capygame/engine/CapytorioData.ts`](./src/capygame/engine/CapytorioData.ts)**: Unified placeable entity registry (`58` placeable entities mapped to machine specs, including `3x3` Electric furnace and `2x2` Stone/Steel furnaces), dynamic fuel burn tables (including `wood: 5.0s`), chest slot constants (`12` slots x `10` items = `120` max), module/beacon effects, Landing Pad starter kit (`40.0 MW`, `2400` storage, pre-stocked with `16` Electric furnaces plus starter plates, gears, and circuits — `20` total Electric furnaces with `4` in the starter pocket), and canonical 10-slot hotbar ordering.
- **[`src/capygame/engine/CapytorioPedia.ts`](./src/capygame/engine/CapytorioPedia.ts)**: Pure-data **Capypedia** catalog indexing native Guide entries (`about`, `tutorials`) alongside all unified Capytorio items, buildings, recipes, and technologies with cross-linked ingredient/product/unlock navigation and zero duplicate entries.
- **[`src/capygame/engine/capytorio/CapytorioStateGuard.ts`](./src/capygame/engine/capytorio/CapytorioStateGuard.ts)**: Lightweight coordinate helpers, shallow `version: 3` save sanitization (cleanly discarding legacy `version: 2` factory saves), blueprint clipboard pointer resolution, and contextual Help target resolution (`resolveContextualHelpPediaTarget`, defaulting safely to `'about'`).

### Simulation, Logistics, Blueprints & Terrain

- **[`src/capygame/engine/CapytorioFactoryEngine.ts`](./src/capygame/engine/CapytorioFactoryEngine.ts)**: Deterministic factory simulation stepping infinite `16x16` chunks, unified single-inventory `pocketItems` (no separate `pocketMachines` pool or `Machines` craft tab), ore and grove tree harvesting (`+3 Wood` plus `+1` bonus `Fresh orange`), electric mining drills, transport belts, splitters, underground belts, inserters, `3x3` electric furnaces, assembling machines, steam engines, beacons/modules, labs, 10-slot Recent-Items Quickbar MRU, undo/redo, and 100% demolish refunds.
- **[`src/capygame/engine/capytorio/CapytorioLogisticsMath.ts`](./src/capygame/engine/capytorio/CapytorioLogisticsMath.ts)**: Pure directional vectors (`CAPYTORIO_DIR_DX`/`DZ`), front eject tile math, belt turning/lane transfer helpers, and underground belt/splitter routing utilities.
- **[`src/capygame/engine/capytorio/CapytorioCraftingQueue.ts`](./src/capygame/engine/capytorio/CapytorioCraftingQueue.ts)**: Deterministic hand-crafting queue resolving intermediate sub-recipes, batch yields, and refunding canceled ingredients accurately into `pocketItems`.
- **[`src/capygame/engine/capytorio/CapytorioBlueprintService.ts`](./src/capygame/engine/capytorio/CapytorioBlueprintService.ts)**: Blueprint box/polygon selection, 90-degree rotation, horizontal/vertical flipping, placement validation, pasting, and persistent Blueprint Library CRUD.
- **[`src/capygame/engine/FactorioBlueprintCodec.ts`](./src/capygame/engine/FactorioBlueprintCodec.ts)**: Factorio-compatible base64/zlib blueprint string encoder and decoder for importing/exporting shareable blueprints.
- **[`src/capygame/engine/capytorio/CapytorioTerrainGen.ts`](./src/capygame/engine/capytorio/CapytorioTerrainGen.ts)**: Infinite chunk biome, water, grove tree, and ore patch generator wired to the WASM [`factorioMapgen/`](./src/capygame/engine/capytorio/factorioMapgen) backend.
- **[`src/capygame/engine/capytorio/factorioMapgen/`](./src/capygame/engine/capytorio/factorioMapgen)**: WebAssembly Nauvis noise-expression map generator ([`nauvisNoiseData.js`](./src/capygame/engine/capytorio/factorioMapgen/nauvisNoiseData.js), [`noise.js`](./src/capygame/engine/capytorio/factorioMapgen/noise.js), [`preview.js`](./src/capygame/engine/capytorio/factorioMapgen/preview.js)) adapted from `frankh/factorio-mapgen` (`MIT`).
- **[`src/capygame/engine/capytorio/FactorioMapExchangeCodec.ts`](./src/capygame/engine/capytorio/FactorioMapExchangeCodec.ts)**: Factorio Map Exchange String encoder/decoder synced with [`CapytorioWorldGenDrawer.tsx`](./src/capygame/components/capytorio/CapytorioWorldGenDrawer.tsx) and [`CapytorioWorldGenSync.ts`](./src/capygame/components/capytorio/CapytorioWorldGenSync.ts).
- **[`src/capygame/engine/capytorio/CapytorioElectricNetwork.ts`](./src/capygame/engine/capytorio/CapytorioElectricNetwork.ts)**: Factorio 2.1.25 connected electrical pole graph (`Small`, `Medium`, `Big` `2x2`, `Substation` `2x2`, plus the `40 MW` `18x18` UFO Landing Pad substation hub), Gabriel-pruned copper wire topology (`<= 5` auto-wires), zero-allocation 3-tier power solver (`Solar > Steam/UFO > Accumulator` with `5 MJ` / `300 kW` accumulators and `420s` solar day/night curve), Electric Network Info snapshots, and smart pole drag auto-spacing.
- **[`src/capygame/engine/capytorio/CapytorioSerializer.ts`](./src/capygame/engine/capytorio/CapytorioSerializer.ts)**: Version-safe `version: 4` serialization, hydration, and sanitization (`serializeCapytorioEngineState`, `hydrateCapytorioEngineState`, `sanitizeCapytorioSerializedState`) including `accumulatorEnergyMj`, persisted inside `capy_game_save_v3` (cleanly discarding legacy `version: 3` Capytorio factory saves on load).
- **[`src/capygame/engine/capytorio/CapytorioModuleLoader.ts`](./src/capygame/engine/capytorio/CapytorioModuleLoader.ts)**: Memoized async loader (`loadCapytorioRuntime()`) fetching simulation and 3D factory modules on first entry.

### 3D Rendering, Adaptive LOD & Orbital Launch

- **[`src/capygame/engine/CapytorioMeshBuilder.ts`](./src/capygame/engine/CapytorioMeshBuilder.ts)**: Pooled Three.js 3D factory renderer (`Capytorio3DRenderer`) with brushed satin PBR metals, riveted enamel housings, instanced belts/items/trees/ore tiles, placement ghosts, and Drop-Pod Surveyor beacon.
- **[`src/capygame/engine/capytorio/CapytorioPowerWireRenderer.ts`](./src/capygame/engine/capytorio/CapytorioPowerWireRenderer.ts)**: Pooled 3D sagging copper catenary wire lines (`THREE.LineSegments`), cyan wire-reach preview lines and translucent blue supply-area quads when placing poles, and pulsing camera-facing No-Power lightning bolt alerts (`THREE.InstancedMesh`).
- **[`src/capygame/engine/capytorio/CapytorioVariantModels.ts`](./src/capygame/engine/capytorio/CapytorioVariantModels.ts)**: Tiered 3D machine geometry variants across burner, electric (including `3x3` Electric furnace, `2x2` Big electric pole, and `2x2` Substation), steel, fast, and express tiers.
- **[`src/capygame/engine/CapytorioAltIconRenderer.ts`](./src/capygame/engine/CapytorioAltIconRenderer.ts)**: Sprite atlas renderer for **Alt-Mode** overlays showing active recipes, chest contents, fuel alerts, and power warnings above machines.
- **[`src/capygame/engine/capytorio/CapytorioAdaptiveLod.ts`](./src/capygame/engine/capytorio/CapytorioAdaptiveLod.ts)**: Zero-allocation view-radius (`36`–`112` tiles) and instanced prop budget governor (`8192` trees, `8192` ore tiles, `3072` oranges) keeping large factories smooth at 60 FPS.
- **[`src/capygame/engine/capytorio/CapytorioPlanetarySurfaceLayer.ts`](./src/capygame/engine/capytorio/CapytorioPlanetarySurfaceLayer.ts)**: High-altitude planetary surface texture projection connecting orbital descent/launch views to the Capytorio terrain seed.
- **[`src/capygame/engine/UfoFlightSequence.ts`](./src/capygame/engine/UfoFlightSequence.ts)**: Deterministic orbital-to-surface drop pod and Yuzu Rocket / UFO launch animation sequence.

### Smart Starter-Factory Autopilot Tutorial

- **[`src/capygame/engine/capytorio/CapytorioStarterTutorialPlanner.ts`](./src/capygame/engine/capytorio/CapytorioStarterTutorialPlanner.ts)**: Pure, zero-Three.js deterministic spatial planner usable across any Nauvis map seed. Surveys nearby iron, copper, and stone patches plus UFO crash salvage (`16` pre-stocked `3x3` Electric furnaces, `36` `Small electric pole`s, and starter supplies), adopts compatible player-built machines, auto-wires `Small electric pole` relay chains and supply coverage from the `40 MW` UFO Landing Pad substation hub to every outpost and Hub lane, builds a unified Phase 1 Stone outpost in one visit, builds 4 direct-insertion Iron drills and `3x3` Electric furnaces feeding a single canonical Iron plate chest and Hub bus, and plans direct-insertion Copper plus a 3-Assembling-machine Iron gear wheel line and Mall.
- **[`src/capygame/engine/capytorio/CapytorioStarterTutorialRunner.ts`](./src/capygame/engine/capytorio/CapytorioStarterTutorialRunner.ts)**: Step-by-step autopilot runtime executing planned walk, harvest, salvage, craft, place, wire, and fuel steps with live player narration and `markLocalStateDirty()` save synchronization.
- **[`src/capygame/components/CapytorioTutorialDirectorBar.tsx`](./src/capygame/components/CapytorioTutorialDirectorBar.tsx)**: Non-blocking director HUD bar for pausing, stepping, resuming, or stopping the Smart Starter-Factory Autopilot.

### Capytorio HUD, Drawers & Unified Capypedia

- **[`src/capygame/components/CapytorioHud.tsx`](./src/capygame/components/CapytorioHud.tsx)**: Primary Capytorio HUD shell hosting toolbars, power/research status, Electric Network Info modal view (on any pole or Landing Pad), No-Power warning indicator, camera toggle (`68° Oblique [V]` / `3D Chase`), Alt-Mode toggle, compact Undo/Redo, and blueprint controls.
- **[`src/capygame/components/capytorio/CapytorioInventoryCraftDrawer.tsx`](./src/capygame/components/capytorio/CapytorioInventoryCraftDrawer.tsx)**: Unified single-inventory + Hand-Crafting drawer ([`CapytorioInventoryLogic.ts`](./src/capygame/components/capytorio/CapytorioInventoryLogic.ts) pure filtering across `Logistics`, `Production`, `Intermediate`, `Combat`, `Science`, and `Lua` tabs with no separate `Machines` tab, craftability counts, and `+1` / `+5` / `All` actions).
- **[`src/capygame/components/capytorio/CapytorioQuickbar.tsx`](./src/capygame/components/capytorio/CapytorioQuickbar.tsx)**: `10`-slot Recent-Items Quickbar with MRU promotion and direct placement selection.
- **[`src/capygame/components/CapytorioEntityInfoPanel.tsx`](./src/capygame/components/CapytorioEntityInfoPanel.tsx)**: Lazy-loaded entity inspector modal for checking machine status, pole supply/wire specs, accumulator MJ charge, electric network telemetry, feeding fuel, switching recipes, toggling chest slot caps, and jumping directly to the entity's Capypedia entry.
- **[`src/capygame/components/CapytorioPediaView.tsx`](./src/capygame/components/CapytorioPediaView.tsx)**: Unified **Capypedia** viewer accessible in all 3 modes; in Capytorio, contextual **Help** opens the hovered/selected item or machine directly (with **Place More** / **Craft +1** shortcuts), and defaults to **About CapyGame** when nothing is selected.
- **[`src/capygame/components/capytorio/CapytorioLongPress.ts`](./src/capygame/components/capytorio/CapytorioLongPress.ts)**: Mobile `450 ms` touch long-press recognizer opening Capypedia directly for any inventory, crafting, or quickbar tile without breaking scroll gestures.
- **[`src/capygame/components/capytorio/CapytorioTechDrawer.tsx`](./src/capygame/components/capytorio/CapytorioTechDrawer.tsx)**: Technology tree drawer displaying prerequisites, science pack costs, unlocked recipes, and active research progress across `30` technologies.
- **[`src/capygame/components/capytorio/CapytorioBlueprintLibraryDrawer.tsx`](./src/capygame/components/capytorio/CapytorioBlueprintLibraryDrawer.tsx)**: Blueprint Library drawer for saving, renaming, selecting, deleting, and importing/exporting Factorio blueprint strings.
- **[`src/capygame/components/capytorio/CapytorioWorldGenDrawer.tsx`](./src/capygame/components/capytorio/CapytorioWorldGenDrawer.tsx)**: New-world generator and Factorio Map Exchange String preview modal ([`CapytorioWorldGenSync.ts`](./src/capygame/components/capytorio/CapytorioWorldGenSync.ts)) for customizing seeds, ore frequency/size/richness, water, and biome presets.
- **[`src/capygame/components/capytorio/CapytorioTooltip.tsx`](./src/capygame/components/capytorio/CapytorioTooltip.tsx)**: Compact hover tooltip for items, recipes, and placeable machines.

---

## 3. Controls & Gameplay Highlights

- **Camera Modes**: Defaults to steep **68-degree Oblique (`[V]`)** Factorio-style overhead view with mouse-wheel / `+/-` zoom (`0.55x`–`2.20x`) and toggles live to **3D Chase** view (`capytorioCameraMode` in `capy_game_settings_v1`).
- **Building & Logistics**:
  - Click or drag-paint belts with automatic corner turning, or drag any electric pole to auto-space poles at max wire reach and cover unpowered machines; press **`[R]`** to rotate placements or blueprints.
  - **`[Q]`** Pipette picks up the hovered machine type straight into the cursor.
  - **`[H]`** walks back to the landed UFO (or recalls to the Landing Pad while flying).
  - **Alt-Mode** overlays active recipes, contents, and power/fuel alerts cleanly above machines.
  - **Belt End Spill** (`capytorioBeltEndSpill`, default `false`) lets players toggle whether open belt ends back up cleanly or spill items onto the ground.
- **Blueprints & Undo/Redo**: Box or polygon select machines to copy/cut/paste with live move-while-pasting ghosts, 90-degree rotation, horizontal/vertical flipping, persistent Blueprint Library storage, and compact Undo/Redo history.
- **Mobile & Touch Support**: On-screen quickbar, unified Inventory & Crafting drawer, contextual Help, and `450 ms` long-press on slots to open the matching Capypedia entry.
- **URL Hash Deep-Linking**: Capytorio supports `#capytorio,<gx>,<gz>` URL hashes and persists the last visited mode/coordinates strictly on-device (`capy_game_last_route_v1` and `capy_last_route`).

---

## 4. Persistence & Multi-Tab Safety

- Factory machines, belts, accumulator charge (`accumulatorEnergyMj`), unified `pocketItems` inventory, crafting queue, unlocked technologies, quickbar MRU slots, blueprint library, and world-gen settings serialize via [`CapytorioSerializer.ts`](./src/capygame/engine/capytorio/CapytorioSerializer.ts) (`version: 4`, cleanly discarding legacy `version: 3` factory saves) into the unified `capy_game_save_v3` profile managed by [`ProgressionService.ts`](./src/capygame/services/ProgressionService.ts).
- Leaving Capytorio mode flushes pending factory saves immediately; idle autosaves run periodically while playing.
- All factory saves automatically participate in multi-tab revision protection (`capy_game_save_meta_v1`), full-profile `capygame-save-bundle-v2` JSON export/import, and optional Google Drive / Google Play Games cloud sync.

---

## 5. Dedicated Capytorio Unit Tests

Run `npm run test:unit` to execute all 17 CapyGame suites, including these 6 Capytorio-specific suites:

- **[`src/capygame/engine/CapytorioFactoryEngine.test.ts`](./src/capygame/engine/CapytorioFactoryEngine.test.ts)**: Core factory simulation, Factorio 2.1.25 catalog integrity & Lua recipe/tech parsing (`30` technologies), belts, inserters, power, crafting, blueprints, `version: 4` serialization, Capypedia, and contextual Help routing.
- **[`src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts`](./src/capygame/engine/capytorio/CapytorioLogisticsMath.test.ts)**: Directional vectors, front eject geometry, belt curves, splitters, and underground belts.
- **[`src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts`](./src/capygame/engine/capytorio/CapytorioElectricNetwork.test.ts)**: Connected electric pole graphs, Gabriel wire pruning, supply bounds, 3-tier `Solar > Steam/UFO > Accumulator` solver, `420s` solar day/night curve, smart pole drag spacing, `version: 4` accumulator persistence, and 3D wire/overlay rendering.
- **[`src/capygame/engine/capytorio/FactorioMapGen.test.ts`](./src/capygame/engine/capytorio/FactorioMapGen.test.ts)**: Deterministic WASM Nauvis terrain/ore generation, `version: 4` save guard (`v1`/`v2`/`v3` rejection), and Factorio Map Exchange String round-trips.
- **[`src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts`](./src/capygame/engine/capytorio/CapytorioStarterTutorial.test.ts)**: Spatial planner and runner verification across seeds (UFO salvage of `16` Electric furnaces and `36` Small electric poles, automatic pole relay wiring, `3x3` Electric furnace 2+2 smelting arrays, 3-Assembling-machine Iron gear wheel line, adoption of existing buildings, dirty-save marking).
- **[`src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts`](./src/capygame/components/capytorio/CapytorioInventoryLogic.test.ts)**: Unified single-inventory & Crafting filtering (no `Machines` tab), craftability math, mobile long-press logic, and quickbar helpers.

---

## 6. Credits & Attribution

- **Factorio & Wube Software**: Capytorio is an unofficial fan tribute inspired by Factorio (by Wube Software), aligned with Factorio 2.1.25 prototype structure from [wube/factorio-data](https://github.com/wube/factorio-data). CapyGame is not affiliated with or endorsed by Wube Software.
- **`factorio-mapgen` & Frank Hamand**: Nauvis WASM terrain and ore autoplace generation is powered by [frankh/factorio-mapgen](https://github.com/frankh/factorio-mapgen) (`MIT License`, Copyright (c) 2026 Frank Hamand). See [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) for complete notices.
