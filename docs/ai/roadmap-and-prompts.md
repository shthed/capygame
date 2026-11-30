# CapyGame & Capytorio — Working AI Studio Implementation Plan

**Current Verified Release on `main`**: `v1.31.1` (`0cfff70`) | **Repo**: `shthed/capygame` (public mirror `capyboop/capygame` — `PolyForm-Noncommercial-1.0.0` + `CC BY-NC-SA 4.0`, `has_issues: true`) | **Live**: [capyboop.com](https://capyboop.com/) | **Beta / Previews**: [shthed.github.io/capygame/beta/](https://shthed.github.io/capygame/beta/)

> [!NOTE]
> All items below are verified against live `v1.31.1` (`0cfff70`, `240 / 240` unit tests). PRs prepared here use `gh workflow run open-pr.yml` as `github-actions[bot]` with version-free titles and auto-deploy live previews to `/capygame/pull/<N>/`.
> **Chunk Headroom Watch (`<= 500 kB` CI Gate)**: `PlayStyleManager` is **`414.8 kB / 500 kB`** (**`85.2 kB` left**), `feature-capytorio-catalog` is **`143.7 kB`**, `feature-capytorio-hud` is **`104.0 kB`**, `feature-capytorio-tutorial` is **`79.0 kB`**, and `capy-tutorial-catalog` is **`6.9 kB`** — land `B0a` before major Queue B features.

## Prioritized Execution Order

1. **Prompt #1 (`P2` — Next Up for AI Studio)**: Landing Pad Protection, Zoom Rail Lock & Route Polish (`A2`) — protects `(0, 0)` from accidental player overwrite and closes the last UX/routing edge cases.
2. **Prompt #2 (`P1` Architecture Gate)**: Chunk Headroom & 14 Entity Archetypes (`B0a`) — fixes `vite.config.ts` chunk routing, extracts Capytorio glue out of `PlayStyleManager`, and promotes 14 `'chest'`-hosted items (making `rail`/`gate` walkable).
3. **Prompt #3 (`P1` Architecture Gate)**: Multi-Surface Container & `v3` Save Migration (`B0b`) — wraps Nauvis in `surfaces: { nauvis: ... }` so Space Platforms & Space Age planets plug in with zero future save breaks.
4. **Prompts #4–#13 (Feature Roadmap)**: `B1` Flying Bots → `B2` Drivable Vehicles → `B3` Smart Pipes → `B4` Loop Trains → `B5` Quality & Personal Gear → `B6–B9` Space Platform + 4 Space Age Planets → `B10` Follow-Up Blueprint Challenges & Mobile Ergonomics.

---

## Queue A — Remaining Polish (Ready for AI Studio)

### Prompt #1 / A2 (`P2` | NEXT UP) — Landing Pad Protection, Zoom Rail Lock & Route Polish
*Verified still open in `v1.31.1` (`CapytorioFactoryEngine.ts`, `CapyGameView.tsx`, `PlayStyleManager.ts`, `twa-manifest.json`). Note: `public/privacy.html` route storage keys were already shipped in PR #18.*

```text
Polish four small UX and routing edge cases in Capytorio, Zoom, Settings, and URL routing:

1. Protect the Home Landing Pad tile `(0, 0)` from having buildings or pasted blueprints placed on top of it (show a clear message like "Cannot build on the Landing Pad", and auto-refund any legacy `(0, 0)` building into pocket storage on load) so players never accidentally block the UFO or lose access to the Landing Pad chest and inserter slots.

2. Keep both the `+` and `-` buttons on the unified bottom-right zoom rail completely stationary when transitioning between Surface and Space in either direction: move the Space `Play/Pause` button above `+` (instead of between `+` and `-`), and keep the rail's bottom offset consistent when crossing into Space with Touch D-Pad enabled so a held press never shifts under the finger.

3. Clear `customCapytorioUfoSite` and reset the hero/UFO back to `parked_on_ground` on the Home Landing Pad inside `resetCapytorioToBlankField()` (matching `applyCapytorioMapGenConfig()`).

4. In `CapySettingsModal`, move DOM focus to the newly activated tab button when navigating tabs with `ArrowLeft`/`ArrowRight`/`Home`/`End`, and make `UrlHashRoute` also recognize `?mode=zoom|forest|capytorio|factory` query shortcuts while updating `twa-manifest.json` and `public/manifest.webmanifest` shortcuts to `/#zoom`, `/#forest`, `/#factory` so Android home-screen shortcuts land directly in the chosen mode.
```

---

## Queue B — Capytorio Factorio + Space Age Tribute Roadmap

*Design pillars: fun, kid-friendly, mobile-first, 60 FPS, zero deadlock frustration, 100% demolish refund, inspired by `wube/factorio-data` with clean original procedural 3D art & icons.*

### Prompt #2 / B0a (Phase 0A | `P1` Architecture Gate) — Chunk Headroom & 14 Entity Archetypes
```text
Prepare Capytorio's bundle headroom and entity model before adding Flying Bots, Vehicles, Pipes, and Trains:

1. Fix `vite.config.ts` chunk routing so `CapytorioVariantModels.ts` and `CapytorioAdaptiveLod.ts` bundle into `feature-capytorio-3d` (not `feature-capytorio-sim`) and `CapytorioPedia.ts` loads in a lazy `feature-capytorio-pedia` chunk.
2. Extract Capytorio's controller glue out of `PlayStyleManager.ts` (currently ~415 KB / 500 KB limit) into a dedicated lazy Capytorio controller module so `PlayStyleManager` drops well below 350 KB with deep headroom for future features.
3. Refactor the 14 placeholder `'chest'`-hosted buildings in `CapytorioData.ts` (`pipe`, `pipe_to_ground`, `pump`, `roboport`, `rail`, `train_stop`, `locomotive`, `cargo_wagon`, `gate`, `stone_wall`, and the 4 electric poles/substation) into clean, extensible entity archetypes so `rail` and `gate` are walkable while solid buildings keep colliding cleanly (with automatic backward-compatible v2 save/blueprint remapping).
```

### Prompt #3 / B0b (Phase 0B | `P1` Architecture Gate) — Multi-Surface Foundation (`v3` Save)
```text
Wrap Capytorio's factory world state in a clean multi-surface container (`surfaces: { nauvis: ... }`, keeping `nauvis` as the active default surface) with a lightweight surface terrain facade and automatic backward-compatible `v2 -> v3` save migration across `CapytorioStateGuard`, `CapytorioSerializer`, `CapytorioFactoryEngine`, and `SaveSyncMath` so future Space Platforms and Space Age planets plug in cleanly without breaking existing player saves.
```

### Prompt B1 (Phase 1A | Pending) — Flying Logistic & Construction Capy-Bots
```text
Turn Capytorio's `Roboport`, `Passive Provider Chest`, `Requester Chest`, and `Storage Chest` into a live, joyful flying bot network:

- Render buzzing instanced 3D capy-drones flying smoothly across the factory (zero per-frame allocations).
- Keep it kid- and mobile-friendly with zero complex network setup: dropping a Roboport lets bots automatically haul items from red Provider chests to blue Requester chests and automatically fly out to build pasted blueprints/ghosts in real time.
- Add a clean visual coverage ring when placing or selecting a Roboport.
```

### Prompt B2 (Phase 2A | Pending) — Drivable Vehicles (`Car`, `Tank` & 8-Legged `Spidertron`)
```text
Add three fun, drivable Capytorio vehicles with a 1-tap "Hop In / Drive" mobile button (and `Enter` key) plus trunk storage:

- Car: fast factory cruiser with playful horn and responsive joystick/WASD driving.
- Tank: kid-friendly heavy bulldozer that smoothly clears trees in its path while driving.
- Spidertron: iconic 8-legged procedural IK walker that steps cleanly over belts, buildings, and shallow water, plus a 1-tap mobile "Go Here" map remote.
```

### Prompt B3 (Phase 1B | Pending) — Visual Smart Pipes & Zero-Deadlock Fluids
```text
Upgrade `Pipe`, `Pipe to Ground`, `Pump`, `Offshore Pump`, `Oil Refinery`, and `Chemical Plant` into visual fluid conduits:

- Support drag-to-paint auto-connecting pipes (just like belts) with glowing color-coded liquid windows (blue Water, purple Crude Oil, golden Petrol/Lubricant, bright green Sulfuric Acid).
- Keep fluids kid-friendly with zero pipe-mixing deadlocks: connected pipes automatically match their producer's fluid and show a clear fluid badge when inspected.
```

### Prompt B4 (Phase 2B | Pending) — Zero-Deadlock Loop Trains & Elevated Overpasses
```text
Bring Capytorio's `Rail`, `Train Stop`, `Locomotive`, and `Cargo Wagon` to life as a toy-set friendly rail system:

- Drag-to-paint smooth curved rails with automatic gentle spacing/braking (no complex rail-signal deadlocks).
- Place two named Train Stops, tap "Link Route", and let the train shuttle automatically with a cheerful whistle, animated inserter loading/unloading, and an optional "Ride Along" camera toggle.
- Add an Elevated Rail overpass ramp option so tracks can bridge cleanly over busy belt highways.
```

### Prompt B5 (Phase 3 | Pending) — Quality Sparkles, Recycler & Capybara Personal Gear
```text
Add a fun, kid-friendly tribute to Factorio Quality, Recycling, and Personal Equipment:

- 5 Quality tiers (Normal, Uncommon green, Rare blue, Epic purple, Legendary gold) with subtle sparkles on belts and machines; Quality Modules let machines roll higher-tier outputs with boosted speed and power.
- Add the `Recycler` building to salvage surplus items back into ingredients and fish for higher-quality gear.
- Add a compact Capybara Equipment Grid with tangible personal upgrades: Exoskeleton (fast run speed), Personal Roboport (pocket drones that follow you), Night Vision, and Mech Hover-Pack.
```

### Prompt B6 (Phase 4A | Pending) — Space Platform & Orbital Star Map
```text
Connect Capytorio's Rocket Silo and continuous planetary zoom (`10 m` to `234 km`) to a playable Space Platform and Star Map:

- Launching a rocket lets you visit a cozy floating orbital Space Platform with solar panels and Asteroid Collectors grabbing drifting metallic, carbonic, and icy chunks to craft Space Science.
- Add a clean visual Star Map / Planet Picker to fly between Nauvis, your Space Platform, and unlockable Space Age planets (preserving each surface in the save bundle).
```

### Prompt B7 (Phase 4B | Pending) — Vulcanus (Volcanic Forge World)
```text
Add Vulcanus as the first unlockable Space Age planet surface in Capytorio:

- Procedural volcanic basalt terrain with glowing lava rivers, Calcite, and Tungsten deposits.
- Add the `Big Mining Drill`, molten-metal `Foundry` for mega-fast plate casting, and green `Turbo Transport Belts` + `Metallurgic Science`.
```

### Prompt B8 (Phase 4C | Pending) — Fulgora (Neon Lightning Ruins)
```text
Add Fulgora as the second unlockable Space Age planet surface in Capytorio:

- Twilight purple desert plateaus with dramatic, non-destructive periodic lightning strikes harvested by `Lightning Collectors` for huge free power.
- Mine ancient `Scrap` ruins into Recyclers to unlock the `Electromagnetic Plant`, `Electromagnetic Science`, and `Mech Armor` hover-flight.
```

### Prompt B9 (Phase 4D | Pending) — Gleba (Freshness Orchards) & Aquilo (Frozen Ocean Finale)
```text
Add Gleba and Aquilo to complete Capytorio's Space Age journey:

- Gleba: bioluminescent alien jungle with `Yumako` and `Jellynut` orchards, `Agricultural Tower`, and `Biochamber` using a kid-friendly Freshness Bonus (fresh harvests give 2x speed/science—never rot into belt-clogging junk!).
- Aquilo: frozen ocean islands where warm glowing `Heating Towers` and `Heat Pipes` thaw frost around `Cryogenic Plants` and `Fusion Reactors`, leading to a Deep-Space Explorer finale that links straight into CapyGame's Infinite Zoom.
```

### Prompt B10 (Phase 5 | Pending) — Follow-Up Blueprint Challenges & Mobile Ergonomics
```text
Build on Capytorio's Smart Starter-Factory Autopilot with optional follow-up challenges and 1-tap mobile quality-of-life upgrades:

- Optional bite-sized 2-minute "Capy Blueprint Challenges" (e.g., Automate Red Science, Build a Bot Network, Run a Supply Train, Reach Vulcanus) with snap-to-place translucent ghost guides.
- Drag-to-upgrade belts/inserters in place (dragging Red/Blue/Green belt over slower belts auto-upgrades them), a quick Recipe Copy/Paste wand, and a toggleable Power/Logistics/Heat overlay.
```

---

## Shipped & Verified Release Log (Summary)

- **`v1.31.1` (`0cfff70`, PR #18)**: Added dedicated mobile-friendly [`CAPYTORIO.md`](../../CAPYTORIO.md) (88 verified clickable relative links, zero tables), upgraded `AGENTS.md` (Node 22 `.unref?.()`, cross-chunk modal isolation, clean-room mirror, `PolyForm-Noncommercial-1.0.0`, multi-tab save safety, task sizing), and audited/synchronized all 12 project docs (`GAME.md`, `TESTING.md`, `TODO.md`, `CONTRIBUTING.md`, `SUPPORT.md`, `SECURITY.md`, `README.md`, `docs/ANDROID_PLAY_STORE.md`, `public/privacy.html` Section 2 route keys + `SaveAndCloudSync.test.ts` regression test; `240 / 240` unit tests).
- **`v1.31.0` (`caf1830`, PR #17)**: Combined **About** and **Tutorials** into native Capypedia `'guide'` entries (`'about'` default when pressing `? Help` or when nothing is selected, with clickable **Interactive Tutorials** link to `'tutorials'`), promoted lazy `CapytorioPediaView` to top-level `CapyGameView.tsx` across all 3 modes, isolated `capy-tutorial-catalog` (`6.91 kB`), `feature-capytorio-icons` (`37.36 kB`), and `feature-capytorio-catalog` (`143.72 kB`) in `vite.config.ts`, and updated tests & docs (`240 / 240` unit tests).
- **`v1.30.3` (`3c68219`, PR #16)**: Hardened `.github/workflows/deploy-branch.yml` (`timeout-minutes: 15` on `Build & Test` with job-level `cancel-in-progress: true`, `timeout-minutes: 10` on serialized `deploy-pages`) and enabled `cancel-in-progress: true` on `.github/workflows/deploy-cloudflare.yml` (`timeout-minutes: 10`, atomic Wrangler deploy), plus updated CI regression assertions in `ProgressionAndPhysics.test.ts` (`240 / 240` unit tests).
- **`v1.30.2` (`ee83884`, PR #15)**: Switched source code license to canonical **PolyForm Noncommercial License 1.0.0 (`PolyForm-Noncommercial-1.0.0`)** (`LICENSE`, `package.json`, `package-lock.json`) and aligned original creative assets to **CC BY-NC-SA 4.0** (`ASSETS_LICENSE.md`), updated `README.md`, `THIRD_PARTY_LICENSES.md`, `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `public/terms.html` (with explicit gameplay recording/streaming permission), and `TutorialCatalog.test.ts` (`240 / 240` unit tests).
- **`v1.30.1` (`0b42282`)**: Moved About CapyGame action buttons inside the scrollable modal body (`CapyAboutModal.tsx`) for better mobile viewport headroom, and shipped the `v1.28.0` multi-tab hotfixes (Node 22 `BroadcastChannel.unref?.()`, `ProgressionAndPhysics.test.ts` cleanup, settings-only refresh guard, and Starter Tutorial `markLocalStateDirty()`) — all 3 CI workflows green (`240 / 240` unit tests).
- **`v1.30.0` (`0b42282`)**: Contextual Help button (`CapytorioStateGuard.ts`, `CapyGameView.tsx`) opens Capypedia directly for any inspected/pinned building (base or variant), plus **Place More (`×N`)** and **Craft +1** buttons on the Building Inspector (`CapytorioHud.tsx`) and Entity Info panel (`CapytorioEntityInfoPanel.tsx`).
- **`v1.29.0` (`0b42282`)**: Mobile-friendly 450 ms long-press to open Capypedia (`CapytorioLongPress.ts`, `CapytorioSlotIcon.tsx`, `CapytorioQuickbar.tsx`, `CapytorioInventoryCraftDrawer.tsx`, `CapytorioHud.tsx`) with golden hold progress bar, touch haptics, scroll-drag cancel, and capture-phase post-trigger ghost-click/context-menu guard, plus contextual Help for selected inventory/craft items.
- **`v1.28.0` (`2a91f4b` + `0b42282`, `M1`)**: Multi-tab local save conflict protection (`ProgressionService.ts` `capy_game_save_meta_v1` optimistic revision guard, `storage` + `BroadcastChannel` live sync, `CapySaveConflictBanner.tsx` with inline replacement confirmation, `privacy.html` Section 2 update), plus unified Capytorio Character Inventory (`CapytorioInventoryLogic.ts`, Owned/All & All/Craftable toggles, select-before-craft tiles).
- **`v1.27.0` (`4e03983`, `T1`)**: Upgraded Capytorio Smart Starter-Factory Tutorial (`CapytorioStarterTutorialPlanner.ts`, `CapytorioStarterTutorialRunner.ts`, `CapytorioStarterTutorial.test.ts` — strictly inside lazy `feature-capytorio-tutorial` at `78.9 kB`) with UFO salvage-first ordering, direct-insertion Mining Drill -> Electric Foundry arrays (symmetric 2+2 Iron, Copper, and beltless Stone -> Foundry -> Chest), extendable 3-Assembler Iron Gear line off a Bus Splitter, 8-symmetry rotatable/mirrorable Starter Hub with automatic 2-block split fallback, spatial column-sweep ordering, Underground Tunnel A* belt routing (`routeBeltWithTunnels`), walk-while-crafting, dynamic mid-run belt re-routing, empty-chest stall upstream self-repair, continuous `< 85%` reactive power recovery, and player-factory adoption (`228 / 228` unit tests).
- **`v1.26.2` (`3308926`)**: Renamed Settings "Reset State" / "Start Over" to "Delete all save data" and guarded it behind an accessible in-app `role="alertdialog"` confirmation dialog with click-outside cancel and updated toast copy (`222 / 222` unit tests).
- **`v1.26.1` (`92b171f`)**: Upgraded Starter Factory Tutorial to a 4-in-a-row Electric Foundry Iron manifold + optional 2nd Iron Drill, dedicated Iron/Copper Supply Chests, full-phase material batching (zero direct belt pickups), single cycle-speed button & dedicated action row in `CapytorioTutorialDirectorBar.tsx`.
- **`v1.26.0` (`92b171f`)**: Enabled atomic fast-replacement of Transport Belts with Splitters (refunding belts + carried items with single-step Undo/Redo) and made Splitters passable with item-like Capybara conveyor routing.
- **`v1.25.3` (`33d64f8`, PR #14)**: Hardened `.github/workflows/deploy-cloudflare.yml` smoke test so Cloudflare Bot Fight Mode stays ON while verifying active `capygame` Worker deployments via Cloudflare's authenticated API whenever CI `curl` probes receive a Cloudflare `403` challenge (`220 / 220` unit tests).
- **`v1.25.2` (`cc58456`)**: Hardened Smart Starter-Factory Autopilot Tutorial reliability across 25+ Nauvis seeds & all 5 presets (multi-directional drill diversity, binary-heap A* belt router, Phase 2/4 smelting deadlock watchdogs, Iron Foundry #2 reposition to fix Belt Assembler starvation, obstacle-avoiding hero A* pathfinding, input auto-pause, and mobile Director Bar recovery controls + 9-step checklist).
- **`v1.25.0–v1.25.1` (`3695e99`)**: Shipped interactive Smart Starter-Factory Autopilot Tutorial (`feature-capytorio-tutorial` lazy chunk), cancellable disposal/context-loss-safe incremental shader compiler (`SafeShaderCompile.ts`), and `Capypedia` rename.
- **`v1.24.1` (`9f82491`)**: Upgraded Capytorio building collision geometry (`SurfaceCollisionMath.ts`, `PlayStyleManager.ts`) with rounded AABB corners (`resolveCircleRoundedAabbPush`), slimmer building-squeeze radius (`HERO_BUILDING_SQUEEZE_RADIUS = 0.14 m`), and zero-allocation sub-stepped 3-pass resolution so the capybara squeezes smoothly between adjacent buildings sideways and diagonally (`214 / 214` unit tests).
- **`v1.24.0` (`d2067ee`)**: Added smart Capytorio belt drag-placement (gap-free 4-connected orthogonal interpolation, automatic 90-degree corners, mobile touch + mouse drag support), bidirectional belt-line reversal (both forward head-drag and tail reverse-pull with 180-degree lane/progress item flipping and single-step undo batching), and hid the Capytorio Redo button when no redo actions exist (`213 / 213` unit tests).
- **`v1.23.4` (`a785ee6`, PR #13)**: Enabled `/capygame/beta/` (`beta` branch) and same-repo PR `/capygame/pull/<N>/` GitHub Pages preview deployments with PR preview comments, root `main` `rsync` excludes for `beta/` & `pull/`, and closed-PR cleanup protecting `beta/`.
- **`v1.23.3` (`fed00d7`, PR #12 / `A1`)**: Fixed World Gen drawer telemetry draft wipes (`CapytorioWorldGenSync.ts`) and fresh-world slider stutter (`200 ms` debounce + release flush), added 3-entry epoch-safe LRU mapgen kernel cache, and sped up CI via concurrent `lint` + `test:unit` and `build:vite`.
- **`v1.23.2` (`cf930c2`, PR #11)**: Switched source code to canonical FSF **GNU AGPL-3.0-or-later** (`LICENSE`) and original assets to **CC BY-SA 4.0** (`ASSETS_LICENSE.md`), added `THIRD_PARTY_LICENSES.md` + full MIT attribution to Frank Hamand ([frankh/factorio-mapgen](https://github.com/frankh/factorio-mapgen)), rewrote `README.md`, removed debug gallery PNGs, and stripped internal checklists from public `capyboop/capygame` exports.
- **`v1.23.1` (`b8bf7c3`, PR #10)**: Added `.github/workflows/open-pr.yml` so future PRs are authored by `github-actions[bot]` with version-free titles and clean-room export protection.
- **`v1.23.0` (`c7c15c1`, PR #8)**: Shipped anonymous in-game feedback relay (`/api/feedback` Cloudflare Worker with isolated `FEEDBACK_RATE_LIMITER` `namespace_id: "2001"`, `/api/` Service Worker bypass, YAML Issue Form fallbacks, and lazily loaded `CapyFeedbackModal`).
- **`v1.22.0` (`f026486`, PR #9)**: Added Wube Software / Factorio attribution (`https://github.com/wube/factorio-data` + non-affiliation note) in `CapyAboutModal`, `CapytorioPediaView` footer, and `README.md`, plus **Report a Bug** buttons and `/issues/new/choose` links in `privacy.html` & `terms.html`.
- **`v1.20.0–v1.21.0` (`eae27b2`–`2f5d07d`)**: Capytorio exploration/flight mechanics, bidirectional Forest World orbital transit, and license terms update.
- **`v1.19.1` (`4ce3d5a`)**: Fixed Capytorio flying UFO occlusion/disappearing between `6.5 km` and `240 km` (kept `depthTest: true` on all 5 clipmap rings, composited `SeamlessUniverseSimulator` globe/LOD behind clipmap at `renderOrder -25..-18`, raised translucent `ChronoVesselRig` parts to `renderOrder 21..22`) and added symmetric `enterAirFlightFromOrbit` inward atmospheric entry.
- **`v1.19.0` (`a2b4c46`)**: Hybrid browser-storage location persistence (`localStorage` -> `sessionStorage` -> scoped cookie) with hash-over-storage precedence, hidden-tab flush, and `resetStats()` cleanup.
- **`v1.18.0` (`9d0d6f3`)**: Deep-link URL hash fragment routing (`#factory,gx,gz`, `#zoom,band`, `#forest,submode,x,z`), direct surface cold-boot skipping cosmic intro, live throttled `replaceState` sync, and `UrlHashRoute.test.ts`.
- **`v1.17.0` (`374071b`)**: Unified bottom-right Surface/Space zoom rail, single-row icon-only Capytorio quickbar, top-right combined coordinates + altitude readout, 6-tab accessible Settings modal, powered Home Landing Pad at `(0, 0)` (`12 MW` + `2,400`-item chest), rapid universe-to-surface Capytorio zoom, high-altitude UFO flight (`18,000 m/s`), `Home` autopilot, and `Enter Orbit`.
- **`v1.9.1` (`5152f36`)**: Fixed `185–340 m` dry-land blue waterDeck washout, UFO climb scaling, and ground-zoom reset on orbit re-entry.
- **`v1.9.0` (`adc5e70`)**: Local-air UFO fast-travel & land-anywhere flight, zero-allocation solid UFO/building collisions (`SurfaceCollisionMath.ts`), removed `#static-boot-shell`.
- **`v1.8.0` (`02347b7`)**: Factorio 2.0 Nauvis WASM mapgen, 6-resource chain (Crude Oil + Uranium), `CapytorioWorldGenDrawer`, 5-ring GPU planetary clipmap (`640 m → 163.84 km`), and FPS adaptive LOD.
- **`v1.5.2` (`a8efd1e`)**: `CapyBoop Game` title + mobile safe-area HUD layout.
- **`v1.5.1` (`43238cc`)**: Standalone `public/terms.html` + embedded `CapyTermsModal`.
- **`v1.5.0` (`601caca`)**: Studio 3-bus Web Audio overhaul, Capytorio 3-way chunk split, `<= 500 KB` CI preflight gate, and `CapyWebGlContextBanner`.
- **`v1.4.1–v1.4.2` (`49cb238`, `1ff5c7a`)**: Pure lazy-loaded Google Identity Services (`VITE_GOOGLE_CLIENT_ID`) Google Drive sync, COOP/COEP header fix, and soft/deep iframe FocusGuard polish.
