# Unit & Simulation Test Design Playbook (`docs/ai/test-design.md`)

Private engineering guide for writing fast, deterministic, high-signal unit and simulation tests on `shthed/capygame`. Excluded wholesale from public `capyboop/capygame` clean-room exports via [`scripts/rebrand-persona.mjs`](../../scripts/rebrand-persona.mjs).

**Related Guides**: [`AGENTS.md`](../../AGENTS.md) | [`TESTING.md`](../../TESTING.md) | [`docs/ai/pr-readiness.md`](./pr-readiness.md) | [`docs/ai/capytorio-factory-planning.md`](./capytorio-factory-planning.md)

---

## 1. Test Tier Architecture & Time Budgets

Every test file in `src/**/*.test.ts` belongs to one of three execution tiers managed by [`scripts/run-unit-tests.mjs`](../../scripts/run-unit-tests.mjs):

| Tier | Default Review / Timeout | What Belongs Here |
| :--- | :--- | :--- |
| Fast suites (`--group=fast`) | `10s` review / `45s` hard timeout | Contracts, math, schema, planners, isolated stamp functional tests, single-subsystem engine checks, UI markup. |
| Heavy tutorial suites (`--group=tutorials`) | `30s` review / `120s` hard timeout | Multi-stage live autopilot runs (`CapytorioStarterTutorial.test.ts`, `CapytorioCoalPowerTutorial.test.ts`, `CapytorioTutorialScience.test.ts`). |
| Statistical soaks (`scripts/soak-capytorio-tutorials.mjs`) | Opt-in (`100`--`1000` seeds) | Broad multi-seed pass-rate confidence sweeps (`npm run test:unit:tutorial:soak:fast`). |

- **Never put live multi-stage autopilot runs inside fast suites.** Keeping `CapytorioTutorialSpineLayout.test.ts` purely on geometry/planning/catalog contracts dropped it from `44s` to `4s`, while moving the live Red -> Green autopilot test into `CapytorioTutorialScience.test.ts` let it reuse the shared Starter checkpoint.
- **Unit-test every factory module stamp in isolation first (`< 1s`).** Use `setupIsolatedStampModuleForTest` (`CapytorioTutorialTestHelpers.ts`) on `engine.resetToBlankStarterField()` to stamp individual modules (`SPINE_MILITARY_STEEL_AMMO_STAMP`, `MILITARY_STEEL_AMMO_STAMP`, `SPINE_BLUE_ENGINE_UNIT_STAMP`, `SCIENCE_LOGISTICS_FEEDER_STAMP`, `RED_SCIENCE_WING_STAMP`, `GREEN_SCIENCE_WING_STAMP`), prefill input chests, and assert both full-rate outputs and trickle-flow even-splitter balance. This catches rotated corner belts, misplaced inserters, and serial starvation in milliseconds instead of waiting for a 60-second campaign run.
- **Treat slow-test review warnings as bug detectors.** The runner flags tests exceeding `DEFAULT_FAST_SLOW_REVIEW_MS` (`10s`) or `DEFAULT_HEAVY_SLOW_REVIEW_MS` (`30s`). In practice, nearly every slow test has uncovered either duplicated setup or a real gameplay defect (such as a belt gap forcing a 180s verify timeout or a fallen-orange detour ping-pong loop). Use `--fail-on-slow` when auditing a targeted suite.

---

## 2. Core Assertion & Simulation Invariants

1. **Assert physical outcomes, never only `status === 'completed'`.**
   - Tutorials no longer pause waiting for items, packs, steam, or heat to arrive; runners finish as soon as construction completes (`t ≈ 0.5--2s` under `fastBuildMode`).
   - Always assert concrete simulation state after stepping with `simulateEngineUntil`: e.g., `countLabScienceInventory(engine)` (`red > 0`, `green > 0`, `military > 0`, `blue > 0`, `poweredLabs`), powered machine counts, chest output inventories, or unlocked tech IDs.
   - When observing transient stage transitions (`red_green_labs`, `expand_in_place`) under `fastBuildMode` (`256`-tick bursts), record them inside `host.onSnapshotChanged` rather than polling only after `stepAutopilot` returns.
2. **Keep `runner.tick(dt)` clocks synchronized with `CapytorioFactoryEngine.step()`'s `0.1s` clamp.**
   - `CapytorioFactoryEngine.step(dt)` clamps `clampedDt = Math.min(0.1, dt)`.
   - Calling `runner.tick(0.1)` at `speed = 4` advances runner timers by `0.4s` per iteration while the engine only advances `0.1s`, causing a 4:1 clock skew. Use `stepAutopilotSynced` / `stepEngineSynced` / `runTutorialToCompletionAtMaxSpeed` from [`CapytorioTutorialTestHelpers.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialTestHelpers.ts) to substep `engine.step()` in `<= 0.1s` slices during live-sim phases (`runner.isAwaitingLiveSimulation()`).
3. **Run logistics tests in a clean, max-speed environment (`headlessLogisticsTestMode` + topology-preserving belt priming).**
   - Non-pacing layout, spine, multi-seed, and Lab-delivery tests should run at true uncapped CPU speed (`instantHeroTravel: true`, `maxBuildTicksPerEngineStep: 256`, `buildPhaseEngineStepStride: 8`, `fastBuildMode: true` via `withTutorialTestFastBuildMode`) and call `configureHeadlessNonBioTestEngine(engine)`, which sets `engine.headlessLogisticsTestMode = true` and disables Sausage Dogs, pollution grid diffusion, rolling felled trees, and spilled oranges so pure logistics tests never suffer mid-air orange jams or waste CPU on unrelated ecological systems.
   - For large multi-stage factories built in `0.5s` with empty `t=0` belts, call `primeConnectedSupplyBeltsForTest(engine)` before `simulateEngineUntil` to seed ONLY raw/primary supply items (`iron_ore`, `copper_ore`, `coal`, `stone`, `iron_plate`, `copper_plate`, `stone_brick`) onto empty belt tiles proven **physically connected** to live producers via `inferStaticBeltItemTopology(engine)`. Because priming never jumps gaps, reversed belts, or unpaired tunnels — and never primes science packs or downstream intermediates — every assembler, furnace, splitter, oil refinery, chemical plant, and Lab belt still undergoes 100% real simulation while skipping 300+ seconds of empty yellow-belt travel wait.
   - **Strict exclusion boundary**: Keep `instantHeroTravel: false`, `maxBuildTicksPerEngineStep: 1`, `buildPhaseEngineStepStride: 1`, `fastBuildMode: false`, and `headlessLogisticsTestMode = false` on tests covering `1x` pacing, reading holds, settle-beat treadmills, mid-run player obstacles, pause/`tutorialSausageDogPause`/Undo + Resume replay, walk-distance optimization, or Bio-World/Sausage Dog/Fallen Tree/Pollution mechanics.
4. **Preserve player-mode invariants & always restore mapgen globals.**
   - Scoped tutorial runs must verify `engine.freeBuildMode === false` is preserved when not testing explicit Free Build Mode.
   - Any test calling `applyMapGenConfig`, `setActiveCapytorioPlanet`, or `setActiveCapytorioMapGen` MUST call `resetActiveCapytorioMapGenToDefault()` in a `finally` block so shared worker processes (`isolation: 'none'`) never leak planet/seed state into the next suite.

---

## 3. Eliminating Duplication with Self-Bootstrapping Checkpoints

Heavy tutorial tests often need a pre-built Starter, Starter+Coal, Science Stage 2, Science Stage 3B, or outer-planet (`seed 1337` Lava, Zappy, Swamp, Penguin) factory before testing a downstream stage. Rebuilding those prerequisites from scratch in every test multiplies CPU cost without adding coverage.

1. **Layer in-memory + disk checkpoints (`CAPY_TUTORIAL_CHECKPOINT_DIR`).**
   - Use shared helpers in [`CapytorioTutorialTestHelpers.ts`](../../src/capygame/capytorio/tutorial/CapytorioTutorialTestHelpers.ts) (`loadDiskTutorialCheckpoint`, `saveDiskTutorialCheckpoint`, `loadSharedPlanetCheckpoint`, `saveSharedPlanetCheckpoint`) to cache serialized factory snapshots (`JSON.stringify(engine.serialize())` + hero position) in memory and atomically on disk (`tmp` + `fs.renameSync` to tolerate concurrent shard workers).
   - **Mandatory solo fallback**: Every checkpoint clone helper (such as `cloneSeed424242FreeBuildStarter()`, `cloneSeed424242StarterCoalAndScienceStage2()`, `cloneSeed424242StarterCoalAndScienceStage3B()`, and `FullCampaignSequence` `runPlanetStage`) MUST self-bootstrap cleanly when neither memory nor disk has the checkpoint yet, so running a single test with `node --import tsx --test --test-name-pattern="..."` stays 100% standalone and order-independent.
   - **Ephemeral & versioned checkpoints**: `scripts/run-unit-tests.mjs` creates a per-run ephemeral `mkdtemp` directory for `CAPY_TUTORIAL_CHECKPOINT_DIR`, and checkpoint files MUST include a `schemaVersion` fingerprint (rejecting mismatched versions on load) plus live physical-state assertions (`countLabScienceInventory(engine)` or `scienceCount > 0`) before persisting so stale or broken layouts are never cached across commits.
2. **Co-locate checkpoint chains via `HEAVY_TEST_AFFINITY_GROUPS`.**
   - Without affinity grouping, LPT sharding can place a Stage 2 checkpoint producer on Worker 2 and its Stage 3A/3B consumer on Worker 1 at `t = 0`, causing both workers to rebuild Stage 1+2 from scratch.
   - Register producer -> consumer chains in `HEAVY_TEST_AFFINITY_GROUPS` inside [`scripts/run-unit-tests.mjs`](../../scripts/run-unit-tests.mjs). Because `node --test --test-name-pattern` executes matched tests in file declaration order, co-located tests hit the in-memory checkpoint in milliseconds (`~20ms` hydrate vs `~50s` rebuild).
   - `RepoContracts.test.ts` asserts that every title in `HEAVY_TEST_AFFINITY_GROUPS` and `HEAVY_TEST_WEIGHT_HINTS` matches an extracted top-level `test('...')` title verbatim so title edits never silently disable sharding or affinity grouping.
3. **Test slow live waits once, not in every downstream test.**
   - Verify full live 4-tech research (`await_military_tech`) end-to-end in dedicated multi-seed tests (e.g., seeds `424242` and `13371337`).
   - In tests whose purpose is spatial coexistence, runway clearance, pause/undo, or fresh-map bootstrap transition, assert that `queueMilitaryPrereqs()` / `queueSciencePrereqs()` selects the active tech (when testing the gate) and then unlock the remaining prereqs rather than burning 1,000+ redundant ticks re-researching the same techs.

---

## 4. Parallel Sharding, Mapgen & Multi-Seed Rules

1. **Keep top-level `test('...', ...)` string literals for sharding compatibility.**
   - `extractTopLevelTestPatterns()` in [`scripts/run-unit-tests.mjs`](../../scripts/run-unit-tests.mjs) extracts anchored regexes from top-level `test(...)` calls and automatically bails out to unsharded execution if a file uses `describe(...)`, `test.only`/`skip`/`todo`, indented/looped `test(...)`, or dynamic unparseable title expressions.
   - Keep heavy and slow-fast suites (`> 4s`) flat with static top-level `test('...', ...)` titles so cross-file and within-file sharding stay active.
2. **Split large multi-seed loops (`8+` seeds) into 3--5 seed tests.**
   - A single `test(...)` looping across 9 seeds serializes on one worker core and trips the `10s` fast review budget. Extract a shared helper (`runStage4To5RealProgressionRegression(seeds)`) and split the seed list across two or three top-level `test(...)` calls (e.g., core 5 seeds + extended 4 seeds) so parallel workers run them concurrently with zero assertion loss.
3. **Align terrain, ore, and cliff scans to `32x32` WASM chunks across all quadrants.**
   - `sampleCapytorioCliffAt`, `sampleCapytorioTerrain`, and `sampleCapytorioBaseResource` generate and cache full `32x32` mapgen chunks on demand.
   - Striding coordinates by `12` or `24` across `[-420, 420]` touches nearly every chunk just to inspect one tile per chunk. Instead, stride across `32x32` chunk origins balanced across all 4 quadrants (NW, NE, SW, SE) and inspect a `4x4` inner subgrid (`dx, dz in {0, 8, 16, 24}`) inside each already-cached chunk, verifying outer-band suppression (`cliffRichness: 0`) in the outer cliff band (`max(|x|, |z|) >= 320`) rather than inside the cliff-free starting sanctuary.
4. **Update sharding weight hints after major speedups.**
   - Whenever a suite or heavy test changes runtime significantly, update `SUITE_WEIGHT_HINT` and `HEAVY_TEST_WEIGHT_HINTS` in [`scripts/run-unit-tests.mjs`](../../scripts/run-unit-tests.mjs) so cold CI runs without cached EMA timings balance cleanly across workers.

---

## 5. 3D Renderer, Zero-Allocation & Visual Testing

- **Headless Three.js geometry & material contracts**: Verify 3D model footprint bounds (`THREE.Box3`), orientation/joint parity, shader uniforms, and instanced batcher capacity in fast Node suites (`Capytorio3DRenderer.test.ts`, `HardwareGpuAndVfx.test.ts`, `CapytorioItemVisualAudit.test.ts`) without requiring a live WebGL context.
- **Zero-per-frame allocation discipline**: When adding or editing simulation/render hot loops (`requestAnimationFrame`, `PlayStyleManager.tick()`, `CapytorioFactoryEngine.step()`, `TutorialBeltOrangeCleaner.step()`), reuse module-scoped scratch structs and typed arrays (`Float32Array`) and avoid closures or object/array literals inside per-tick loops.
- **Targeted visual verification on hardware-GPU machines**: For 3D/UI visual PRs on hardware-GPU PCs, capture a targeted Playwright diorama or scene screenshot early and self-inspect it via `view_file`—skip full multi-seed tutorial soaks on visual-only PRs and skip slow CPU SwiftShader sweeps in GPU-less cloud VMs.

---

## 6. Node.js 22 Event-Loop Hygiene, Sim Lab Parity & CI Mapping

- **Never leave active handles open in mocked-browser tests**: Any `BroadcastChannel`, `setInterval`, `setTimeout`, or `MessageChannel` created when `globalThis.window` is mocked MUST call `.unref?.()` and close in `finally` (e.g., `ProgressionService.resetMultiTabSyncStateForTest()`), or Node.js 22 will hang after tests pass.
- **Browser Sim Lab parity**: Suites listed in the in-game 3D Sim Lab (`CapytorioFactoryEngine.test.ts`, `CapytorioQolImprovements.test.ts`, etc.) must avoid raw Node filesystem calls outside Node-only guards so they bundle cleanly into lazy `simlab-suite-*` chunks (`<= 500 KB`).
- **Keep `scripts/test-changed.mjs` mappings current**: When adding a new subsystem or test suite, verify `npm run test:changed` maps edits in that subsystem to the right fast suite so GitHub Actions `Build & Test` stays both fast and protective.

---

## 7. Failure-Prevention Guardrails (Learned Regressions)

Whenever modifying tutorial planners, stamps, routers, or test runners, check these proven regression traps up front:

1. **Test every edited stamp in isolation first (`< 1s`)**: Adding splitters or rearranging belts inside a stamp can easily flip a corner belt direction or miss a pole reach. Run the isolated stamp functional test in `CapytorioTutorialPlannerCore.test.ts` (both full-supply and trickle-Iron modes) before running heavy multi-stage suites.
2. **Keep logistics tests clean via `configureHeadlessNonBioTestEngine`**: Under zero-wait `fastBuildMode`, builders can finish placing 1,000+ entities while felled trees are still mid-air, causing oranges to spill onto fresh belts and jam furnaces once `TutorialBeltOrangeCleaner` stops. Always enable `headlessLogisticsTestMode` on pure logistics/layout tests (while leaving Bio-World, Sausage Dog, Fallen Tree, and Pollution suites untouched).
3. **Never rely on live items during planning (`t=0` static topology)**: Because tutorials do not pause for item arrival, downstream planners inspect empty belts. Any new machine/chest/tunnel pattern must resolve cleanly inside `inferStaticBeltItemTopology` (`CapytorioTutorialSpatialCore.ts`) using `scanCollinearTunnelParity`, `beltToBeltInserters`, and fixed-point furnace/chest propagation.
4. **Never place different factories behind one another on a single serial belt**: Feed distinct consumer modules through even 50/50 splitters so trickle flow reaches every downstream branch without relying on splitter priority hacks.
5. **Respect port-guard ownership & planning-to-emission order**: Reserve adjacent port corridors deep enough to clear return tracks (`depth = 3..4` for `red_plastic`), release each guard strictly right before its own stream routes (never releasing `red_plastic` before `sulfurBelt`), validate both `start` and `goal` tiles on tap legs, and emit belt drag actions in the exact order they were planned.
6. **Capture fast-burst stage transitions via `onSnapshotChanged`**: Under `fastBuildMode` (`256`-tick bursts), an entire sub-stage (`red_green_labs`, `expand_in_place`) can start and complete inside a single `stepAutopilot` call; record stage entry inside `host.onSnapshotChanged` rather than polling after the call returns.
7. **Start multi-seed mapgen soaks at `seed >= 341` (default `1001`)**: `FactorioNoise`'s `Taus88` generator (`src/capygame/capytorio/mapgen/noiseWasm/noise.js`) clamps `seed < 341` to `341`, so seeds `1..340` share identical shoreline/elevation topology. Always default soak sweeps above `1000` and step via `stepEngineSynced` to avoid the `0.10s` `engine.step()` clamp.
8. **Sync sharded test titles & keep checkpoints auto-fingerprinted**: Whenever renaming any top-level `test('...')` in sharded heavy suites, update `HEAVY_TEST_WEIGHT_HINTS` and `HEAVY_TEST_AFFINITY_GROUPS` in `scripts/run-unit-tests.mjs` and verify `RepoContracts.test.ts` immediately. Disk checkpoints in `CapytorioTutorialTestHelpers.ts` automatically append a source fingerprint of tutorial planner files so edits never hydrate stale caches.

---

## 8. Quick Pre-PR Checklist for Test Changes

| Check | Requirement |
| :--- | :--- |
| Coverage & assertions | Zero weakened assertions; live physical outcomes verified (not only `status === 'completed'`). |
| Isolated stamp checks | Any edited blueprint stamp passes isolated functional & trickle-splitter tests in `CapytorioTutorialPlannerCore.test.ts`. |
| Clean logistics mode | Pure logistics/layout tests use `configureHeadlessNonBioTestEngine` (`headlessLogisticsTestMode = true`) and, where helpful, topology-preserving `primeConnectedSupplyBeltsForTest`. |
| Time budget | Zero new slow-test review warnings (`<= 10s` fast / `<= 30s` heavy) without documented justification. |
| Standalone & versioned checkpoints | Any checkpoint-using test passes solo via `--test-name-pattern` with an empty `CAPY_TUTORIAL_CHECKPOINT_DIR`, and checkpoints carry a `schemaVersion` fingerprint + live-state assertions. |
| Cleanup & globals | `resetActiveCapytorioMapGenToDefault()` and mocked timers/channels cleaned in `finally`. |
| Sharding & title-drift guard | Top-level `test('...')` titles stay shardable; `RepoContracts.test.ts` passes verifying zero title drift across `HEAVY_TEST_AFFINITY_GROUPS` and `HEAVY_TEST_WEIGHT_HINTS`. |
| Verification gates | `npm run lint`, targeted tests / `npm run test:changed`, `npm run build:vite`, `npm run verify:playstore`, and `node scripts/rebrand-persona.mjs --dry-run` pass. |
