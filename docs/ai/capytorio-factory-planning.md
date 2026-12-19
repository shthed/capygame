# Capytorio Factory Planning & Belt Routing Playbook (`docs/ai/capytorio-factory-planning.md`)

Canonical engineering guide for Capytorio autopilot tutorial planning, mining site layouts, belt and pipe routing, splitter supply balancing, corridor discipline, and player-facing tutorial copy on `shthed/capygame`. Excluded from public `capyboop/capygame` clean-room exports via [`scripts/rebrand-persona.mjs`](../../scripts/rebrand-persona.mjs).

**Related Guides**: [`AGENTS.md`](../../AGENTS.md) | [`CAPYTORIO.md`](../../CAPYTORIO.md) | [`TESTING.md`](../../TESTING.md) | [`docs/ai/test-design.md`](./test-design.md)

---

## 1. Mining Site Layout Rules

Mining arrays (`CapytorioStarterTutorialPlanner.ts`, `CapytorioCoalPowerTutorialPlanner.ts`, `CapytorioTutorialSciencePlanner.ts`) follow strict middle-edge, longest-line-first packing rules across **Iron Ore, Copper Ore, and Coal** so patches look clean, maximize belt saturation early, and never scatter stubby edge rows or duplicate mines:

1. **Exit on the middle edge of the ore patch**:
   - Orient the mining array toward its target consumer (`orientMiningArrayTowardTarget`, `selectBestCoalMiningArrayForTarget`) with the collector exit on the patch's middle edge facing the factory or smelter.
2. **Build the longest single inward line first (up to belt capacity)**:
   - Place electric mining drills along the single longest continuous inward column/row first, up to the yellow-belt saturation cap (`STARTER_FULL_BELT_TARGET_DRILLS = 24` drills = `13.2 items/s` for Iron, Copper, and Science Coal arrays; Coal fuel budget cap for Coal Power).
3. **Only start a second line once full or reaching the far side**:
   - Do not begin a second drill row/column until the primary line reaches the opposite edge of the ore patch or hits the belt-capacity cap.
4. **Full long lines before patchy edge strips**:
   - Sort and expand candidate lines by contiguous ore length (full long lines first) before falling back to shorter patchy edge rows, and leave zero empty-row gaps between active drill lanes.
5. **Single unified Coal mining array with 50/50 splitters**:
   - Reuse one unified Coal trunk across Starter, Coal Power, Military Science (Steel Furnaces + Grenades), and Chemical Science (Plastic + Engines) via even 50/50 splitters (`buildPlateSplitterTapAndBeltActions`, `PlannedCoalTrunkState`) rather than placing 1-drill side mines or inserter taps.
6. **Zero non-mining entities on solid ore tiles**:
   - Belts, pipes, furnaces, assemblers, and poles placed outside a mining site must never sit on solid ore tiles (`isSolidOreTile`, `isRectClearOfOrePatches`).

---

## 2. Module-First Build Order

Across Starter, Coal Power, and Science tutorials, always construct each factory module before connecting its logistics:

1. **Place buildings and internal bay layout first**:
   - Build furnaces, assemblers, refineries, chemical plants, labs, internal belts, inserters, and internal poles first (`stampBeltMachinesFirstThenBuildings` / phase ordering).
2. **Connect supply and output logistics second**:
   - Route incoming belts, Main Bus taps, underground pipes, and outgoing product belts only after the module footprint is in place.
3. **Wire power bridges cleanly around funnels**:
   - Place external power pole bridges after belt funnels are locked (or in non-blocking positions) so poles never seal off an adjacent port approach.

---

## 3. Supply Balancing & Production Scaling (No Factory-Behind-Factory)

1. **Never place different factories behind one another on a single serial belt**:
   - Two distinct consumer modules (for example, Steel Furnaces and Firearm Magazine assemblers, or Pipe and Iron Gear assemblers inside an Engine bay) must never share one unbranched serial belt where the upstream consumer can consume 100% of trickle flow and starve downstream consumers to zero.
2. **Use even 50/50 splitters so every path receives supply**:
   - Feed distinct producer modules through even splitters (`SPINE_MILITARY_STEEL_AMMO_STAMP`, `MILITARY_STEEL_AMMO_STAMP`, `SPINE_BLUE_ENGINE_UNIT_STAMP`, Main Bus tap splitters, and shared Coal trunk splitters).
   - Do not use splitter priority hacks to mask serial starvation; structural even splitting guarantees every downstream branch receives items even under low trickle flow.
3. **Scale up production when a belt is saturated or starved**:
   - Match smelting columns to full yellow-belt drill capacity (`computeMatchedSmelterFurnaceCount`), drive Stage 4--5 bay sizing from `solveProductionDag` (`solveStageDagSizing`), and reserve full-length outward expansion runways behind every Spine bay (`BehindModuleExclusionStrip`, `projectOutwardExpansionStrip`, `attachSpineBehindModuleRunways`) plus `DEFAULT_MODULE_CLEARANCE_TILES` so starter smelters, power plants, labs, and science wings can expand in-place when demand outgrows one full belt.
   - When live plus stage-added Iron or Copper demand exceeds `MAIN_BUS_SINGLE_BELT_CAPACITY_PER_SEC` (`13.2 items/s`), `planMainBusExpansionLaneIfNeeded` automatically opens the next reserved Iron (`t = 6, 5, 4`) or Copper (`t = 11, 12, 13`) lane with a `2x1` head balancer splitter and taps downstream consumers from the newest active lane first (`activeBusLanesByItem`).
   - When late-game power headroom runs low on Stage 4--6 (or Coal capacity approaches its `36 MW` ceiling) and `nuclear_power` is unlocked, `CapytorioTutorialScienceRunner` lazily escalates to the twin-reactor Nuclear Power autopilot (`CapytorioSystemsTutorialRunner`, `{ kind: 'nuclear_power' }`) with automatic Coal fallback.
4. **Tap live trunk belts rather than starved consumer-bay tails**:
   - `findTapCandidatesOnExistingProducer` must prefer stocked trunk belts (applying empty-belt penalties when live stocked belts exist for that item, plus dead-end and consumer-adjacent penalties) so downstream stages tap primary supply lines instead of empty internal consumer tails.
5. **Never steal from a single direct-insertion furnace**:
   - Downstream stages that omit their own local smelting (such as Spine Chemical Science's `SPINE_BLUE_ENGINE_UNIT_STAMP`) must require a dedicated surplus Steel supply (live Steel Main Bus lane, belted Steel stream, or `>= 2` Steel furnaces) rather than attaching a competing inserter to Military Science's sole direct-insert Piercing Rounds furnace.

---

## 4. Intelligent Belt, Pipe & 30-Tile Main Spine Routing Rules

1. **30-tile Main Spine with 4-tile Beeport setbacks, 4+4 Iron/Copper capacity & side-aware 1-tile-upstream splitter taps**:
   - Default Main Spine corridor width is `DEFAULT_SPINE_CORRIDOR_WIDTH = 30` (`getSpineCorridorLayout`, with seamless backward compatibility for legacy `16`-tile and `12`-tile saves via `inferLiveSpineFromEngine`):
     - `t = 0..3`: Side B 4-tile Beeport setback (fits `4x4` Beeports between the bus and module fronts).
     - `t = 4..7`: 4 reserved Iron Plate lanes (primary live lane `t = 7`; side-aware spill `t = 6` for Side B, `t = 8` for Side A; auto-expands outward through `t = 6, 5, 4`, with expansion trunks tunneling cleanly underneath earlier 2-tile splitter+turns via `planStraightTrackWithTunnels`).
     - `t = 8..9`: 2-tile hop and tap-spill gap.
     - `t = 10..13`: 4 reserved Copper Plate lanes (primary live lane `t = 10`; side-aware spill `t = 9` for Side B, `t = 11` for Side A; auto-expands outward through `t = 11, 12, 13`).
     - `t = 14..15`: 2-tile hop and tap-spill gap.
     - `t = 16..17`: Steel (`t = 16`, side-aware spill `t = 15`/`17`) and Electronic Circuits (`t = 17`, side-aware spill `t = 18`/`16`).
     - `t = 18..19`: 2-tile hop and tap-spill gap.
     - `t = 20..23`: 4-lane Fluid & Molten Metal Chase (explicitly passed as `fluidChaseBlocked` to all `planCorridorBusTapOff` callers across Stages 1--6).
     - `t = 24..25`: Science Return lanes.
     - `t = 26..29`: Side A 4-tile Beeport setback.
   - **1-tile-upstream splitter alignment rule**: `planCorridorBusTapOff` (`getMainBusSpillCandidates`) and `buildPlateSplitterTapAndBeltActions` place every Main Bus splitter 1 tile upstream (`tapS = destLocal.s - 1`), spilling toward the destination bay so the branch exits dead-straight onto the module input row with zero bends or U-turns; candidates are scored to penalize bends, reversals, and overshoots (while preserving live-stocked belt priority over empty tails).
   - `CapytorioLogisticsTutorialPlanner.ts` detects live `>= 28`-tile Main Spines and snaps the entire 17x4 Beeport + Substation + 3 Solar Panels + Accumulator + 5 Logistic Chests district flush inside either 4-tile Beeport setback (`tryFindSpineSetbackLogisticsLayout`), while hard-excluding the Main Spine forward corridor and penalizing behind-module expansion runways on standalone fallback.
   - Keep Coal and Plastic strictly off the Main Bus (supply Coal via a single unified off-bus trunk and run Sulfur/Plastic from the dedicated Petrochemical District).
2. **Strict same-side setback routing (1-tile inline pre-step) & row-constrained taps**:
   - When two modules sit on the same side of the Main Spine (e.g., Electronic Circuits -> Belt/Inserter Feeder or Shared Gears -> Belt/Inserter Feeder on Side B), `assignCorridorBeltTracks` and `routeSlimCorridorStreams` strictly restrict same-side streams to `sideBLocalTracks` (`t = 0..3`) or `sideALocalTracks` (`t = 26..29`) with zero cross-bus fallback.
   - For adjacent-port (`Δs = 1`) crossings where a bay's own `in_0` blocks the tile immediately next to `out_0`, `routeSlimCorridorStreams` steps 1 tile behind `sStart` (`effectiveStartS = sStart - stepS`) so the track enters `(sStart, trackT)` straight inline and legally hops underground under `in_0` with zero underground sideloading inside the 4-tile setback.
   - `buildOrthogonalTapLeg` tries a strict single-row orthogonal belt+tunnel leg before bounded 2D A* fallback, and Stage 1--6 + live `TutorialSmartBeltExecutor` mid-drag reroutes pass `longitudinalAvoidDir = rootSegment.spineDir` and `buildSameSideCorridorAvoidTiles`.
3. **Global Main Spine forward-path protection, interval slot allocation, deferred pole bridging & obstacle skipping**:
   - `attachLiveSpineExclusionsToZoneMap` (`CapytorioTutorialSpinePlanner.ts`, called by `resolveOrSelectRootSpineSegment`, `inspectLiveFactorySupply`, `buildTutorialArchitecturalZoneOverlay`, Oil Pumpjack, in-place Science expansion, Bio-World, Rail, Nuclear, and Logistics planners) registers the full Main Spine corridor + 240-tile forward projection (`t = 0..corridorWidth - 1`, `s = -16..maxS + 240`) on `zoneMap.spineCorridorExcludeRects` AND populates live `behindModuleStrips`.
   - `searchSpacedStampPlacements` (`CapytorioTutorialZonePlanner.ts`) enforces `spineCorridorExcludeRects` as a hard invariant across EVERY pass (never relaxed even at `clearance === 0`) so no fallback or standalone planner can ever place a module in the path of the Main Spine.
   - `planDualSidedSpineLayout` uses per-segment, per-side occupied intervals (rather than monotonic scalar `nextSA`/`nextSB` watermarks) with upstream-producer preference, `DEFAULT_INTRA_SPINE_BAY_GAP = 8` tiles, and `maxSkipAlongSTiles = 64` so upstream intermediates (Shared Gears, Circuits) fill open upstream slots and flow forward with the Main Bus.
   - External electric pole bridges (`planMultiTierPoleBridge` / `planPowerLink` / `connectBayPowerToGrid` / `bridgePoleToMainGrid`) run **after** Main Bus taps and bay belts across Stages 1--6 with corridor `softAvoidKeys` (`+3.5` penalty) so poles hug bay aprons instead of cluttering bus gaps or setback belt lanes.
4. **Zero unintentional underground belt sideloading**:
   - Underground belt sideloading (turning 90 degrees straight into the side of an underground hood or placing a hood beside a live perpendicular surface feeder) is strictly forbidden by default across `routeBeltWithTunnels` (`allowIntentionalTunnelSideload = false`), `compactStraightBeltRunWithUndergrounds`, `planStraightTrackWithTunnels` (`forbidTunnelAtS`), `TutorialSmartBeltExecutor` (`CapytorioTutorialRunnerCore.ts`), and interactive `stepSmartBeltDragInHost` (`CapytorioSmartDragController.ts`).
   - `hasPerpBeltFeederInto` detects live surface-outputting perpendicular `belt`, `splitter`, and `output`-role `tunnel` neighbors (while permitting legal orthogonal `input`-role diving tunnel crossings).
5. **Full-length outward behind-module expansion runways**:
   - Project an outward `BehindModuleExclusionStrip` behind every Spine bay as far as open dry buildable land extends (up to `DEFAULT_BEHIND_MODULE_MAX_RUNWAY_TILES = 160` tiles, stopping cleanly at deep water, cliffs, ore patch edges, or unrelated districts).
   - Belt routing (`buildBeltDragAction` / `routeBeltWithTunnels`) runs **Pass 1 hard exclusion** (`behindModuleMode: 'hard'`) so belts detour completely around expansion runways, falling back only when topologically forced to **Pass 2 distance-graded soft avoidance** (`Math.max(40, 420 - dist * 3)`) that pushes unavoidable crossings to the farthest outer edge.
   - Standalone stamp placement (`searchSpacedStampPlacements` -> `searchBestStampPlacements` `excludeRects`) filters out behind-module strips before ranking candidates.
6. **No unnecessary underground belts over empty grass & zero tight U-turn hairpins**:
   - Reserve underground belts for real obstacles (crossing belts, pipes, machines, cliffs, or reserved lanes), and run post-route simplification inside `routeBeltWithTunnels` to flatten any tunnel jump spanning only open dry land into surface belts.
   - Keep the Fluid Chase, Beeport setbacks, and future Iron/Copper expansion lanes (`reserveCorridorFluidChase`, `reserveCorridorExpansionAndSetbackLanes`) in `softAvoidRunways` paired with `longitudinalAvoidDir = rootSegment.spineDir` (with longitudinal penalty floor `120` in `routeBeltWithTunnels` and `36` in corridor tap routers) so longitudinal belts stay completely out while perpendicular crossings stay on the surface over empty tiles.
   - Apply a reversal penalty in `routeBeltWithTunnels` so belts avoid tight 180-degree hairpin U-turns within 3 tiles.
7. **Dedicated spacious Petrochemical District & shared automatic inline booster pumps**:
   - `searchPetrochemicalDistrictPlacements` (`CapytorioTutorialScienceStage3Planner.ts`, used by both Spine-native and legacy Blue Science) places `BLUE_OIL_REFINERY_CHEM_STAMP` (Oil Refinery + Sulfur + Plastic Chemical Plants) ~56--70 tiles laterally clear of BOTH the Main Spine corridor and branching side-module expansion wings (`PETROCHEMICAL_DISTRICT_SPINE_LATERAL_OFFSET = 64`, prioritizing `>= 36`-tile lateral clearance from the spine edge, `preferredClearance = 24`, biased toward nearby water and open dry ground), leaving generous room for Advanced Oil Processing, Cracking, Sulfuric Acid, Lubricant, and Rocket Fuel.
   - Shared `buildPumpedPipeActions` (`CapytorioTutorialRouters.ts`) automatically splits any `> 245`-tile pipeline (Stage 3 Crude Oil, Stage 4--5 Water/Heavy Oil taps, and Stage 6 Light Oil -> Rocket Fuel) into `<= 220`-tile segments joined by powered `1x2` inline booster `pump` relays so every fluid segment stays strictly within `CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT = 320` (`overExtent === false`).
   - Space Science wires `rocket_fuel` (from live `light_oil` + `solid_fuel`), `low_density_structure`, and `processing_unit` directly into powered West-flank `fast_inserter`s feeding the `9x9` Rocket Silo.
8. **Compact straight pipe runs with underground pipes**:
   - Use `compactStraightPipeRunWithUndergrounds` on straight pipe segments (except where Penguin World thermal heating requires surface heat coupling) so hero and vehicle paths stay walkable and visual clutter stays low.

---

## 5. Router Safety, Port Guards & Planning-Order Invariants

These invariants prevent silent routing collisions and broken deliveries discovered during multi-seed testing:

1. **Validate both `startWorld` and `goalWorld` on tap legs**:
   - `buildOrthogonalTapLeg` and custom tap helpers must validate both start and goal tiles against `reserved`, `fluidChaseBlocked`, `isSolidOreTile`, and `canFootprintFit` — `routeBeltWithTunnels` intentionally permits landing on `goalIdx` even when occupied, which can otherwise side-load into an existing Main Bus tunnel exit.
2. **Guard port funnels and T-merger approaches until their own stream routes**:
   - Guard adjacent stamp ports with `reservePortCorridor` (using deeper guards such as depth `3`--`4` when a port sits beside corridor return tracks, e.g., `red_plastic` at `lz = 1` next to `circuit_in` at `lz = 0` and `t = 13..14`).
   - Release each guard strictly right before its own stream routes (`tryRes` for candidate loops) so an earlier tap or sibling umbilical (such as `sulfurBelt`) cannot entomb `red_plastic` in a 1-tile pocket.
3. **Match action emission order to planning order**:
   - Emit belt drag actions in the exact order they were planned (`CapytorioTutorialScienceSpineBridge.ts`, Stage 3 planner). Emitting an earlier-planned belt after later-planned taps lets `TutorialSmartBeltExecutor` simplify planned tunnels over still-empty tiles and causes downstream drags to panic-reroute through avoided corridors.
4. **Check direct-goal tunnel reachability in `goalHasEntry`**:
   - When `goalTunnelExitDir` is set in `routeBeltWithTunnels` (`CapytorioTutorialRouters.ts`), `goalHasEntry` must check `gap = 1..maxTunnelGap` along `-goalTunnelExitDir` in addition to surface neighbors so valid direct-to-goal tunnel exits are never rejected before A* starts.
5. **Enforce directional avoid penalties on the final goal step**:
   - In `routeBeltWithTunnels`, apply `longitudinalAvoidDir` penalties whenever `isLongitudinalStep && avoidStamp[curIdx] === stamp`, including when `nIdx === goalIdx`, so routes cannot sneak a longitudinal step along the Fluid Chase right at the goal.

---

## 6. Cold-Start (`t = 0`) Static Belt Topology Inference

Because tutorials no longer pause waiting for items to travel down belts, later stages plan immediately while newly built belts are still empty (`t = 0`). `inferStaticBeltItemTopology` (`CapytorioTutorialSpatialCore.ts`) must resolve every supply line statically without waiting for live belt items:

1. **Exact tunnel parity**:
   - Use `scanCollinearTunnelParity` (`CapytorioBeltTopologyManager.ts`) with a module-scoped reusable scratch object so input tunnels jump strictly to their paired output partner, output tunnels eject onto the tile ahead, and inline entry into the hooded back of a paired output tunnel is blocked.
2. **Full machine & buffer-chest fixed-point propagation**:
   - Propagate from live belt items, Mining Drills (output face), Assemblers (configured `recipeId`), direct-ejecting Furnaces, inserter-fed/drained Furnaces, `belt -> inserter -> belt` transfers, and pure single-item Storage Chests across a multi-pass fixed-point loop so chains like `Ore -> Iron Furnace -> Buffer Chest -> Belt -> Steel Furnace -> Steel Main Bus` resolve cleanly at `t = 0`.

---

## 7. Tutorial Pacing & Plain-English Player Copy

1. **Zero item-arrival waiting**:
   - Never pause tutorials waiting for ore, plates, science packs, steam, or heat to physically arrive down belts or pipes.
   - At player-following speeds (`< 4x`), pause only briefly between steps so the player can read what is being built and why.
   - At `4x` speed and in automated tests (`fastBuildMode`), skip all reading holds, placement cooldowns, and walking waits so tests run at true uncapped CPU speed.
2. **Simple, human-readable step and goal copy**:
   - Explain clearly what is being built and why in plain English; avoid redundant filler.
   - Never leak internal planner/coordinate jargon into player-facing `title`, `summary`, `label`, or `thought` strings — specifically zero `t=<N>`, `16-tile`, `30-tile`, `Lane 0/1`, `Half-Belt`, `Track #`, `Fluid Chase`, `Umbilical`, or raw surface IDs like `space_platform_1`.
3. **Exterior-escape ore-exit & multi-array fallback**:
   - `computeAllowedOreExitTiles` must verify any non-ore landing tile reaches open exterior land (not an ore-ringed grass pocket), and mining planners (including Coal Power) must fall back across alternate ranked exit orientations if one rim is pinched by an adjacent ore patch.
4. **Shared mining/bus helpers, Bio-World zero-wait & cross-tutorial runway respect**:
   - Keep full-belt electric mining arrays, contiguous BFS ore patch extraction (`collectContiguousResourcePatchTiles`), and directional diversity (`pickDirectionallyDiverseCandidates`) centralized in `CapytorioMiningArrayPlanner.ts` (`feature-capytorio-tutorial-core`) so Science never statically depends on Starter.
   - Route Main Bus creation/extension through `ensureAndExtendMainBus` (`CapytorioTutorialCorridorRouter.ts`) and keep Science stamps (`CapytorioTutorialScienceStamps.ts`) and live audits (`CapytorioTutorialScienceAudit.ts`) modularized under the `CapytorioTutorialScience*` chunk prefix.
   - Keep Living Bio-World site planning pure in `CapytorioBioWorldTutorialPlanner.ts`, avoid live `behindModuleStrips` across Bio-World, Rail (`CapytorioRailTutorialPlanner.ts`), and Nuclear (`CapytorioNuclearTutorialPlanner.ts`), and never wait on item/pollination arrival inside Bio-World (only wait for structural Companion Bee workshop assembly in Phase 0).
5. **Zero-alloc 3D Tutorial Architectural Zone Overlay & Pause -> Edit -> Resume Auto-Replan**:
   - Render subtle translucent ground zone bands (`main_bus`, `beeport_setback`, `fluid_chase`, `behind_module_runway`) via `buildTutorialArchitecturalZoneOverlay(engine)` and pre-allocated `InstancedMesh` in `CapytorioMeshBuilder.ts` (zero static tutorial imports in `feature-capytorio-3d`, strictly revision-cached for zero per-frame allocations, automatically hidden when idle/completed).
   - Track `pausedAtTopologyRevision` across Starter, Coal Power, and Science runners: sync the baseline after `undoLastStep()` so `Undo -> Resume` replays normally, and trigger automatic stage replanning on `resume()` whenever `engine.topologyRevision` changed while paused.

