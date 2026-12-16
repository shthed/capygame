# Capytorio Factory Planning & Belt Routing Playbook (`docs/ai/capytorio-factory-planning.md`)

Canonical engineering guide for Capytorio autopilot tutorial planning, mining site layouts, belt and pipe routing, splitter supply balancing, corridor discipline, and player-facing tutorial copy on `shthed/capygame`. Excluded from public `capyboop/capygame` clean-room exports via [`scripts/rebrand-persona.mjs`](../../scripts/rebrand-persona.mjs).

**Related Guides**: [`AGENTS.md`](../../AGENTS.md) | [`CAPYTORIO.md`](../../CAPYTORIO.md) | [`TESTING.md`](../../TESTING.md) | [`docs/ai/test-design.md`](./test-design.md)

---

## 1. Mining Site Layout Rules

Mining arrays (`CapytorioStarterTutorialPlanner.ts`, `CapytorioCoalPowerTutorialPlanner.ts`) follow strict middle-edge, longest-line-first packing rules so patches look clean, maximize belt saturation early, and never scatter stubby edge rows before filling core lanes:

1. **Exit on the middle edge of the ore patch**:
   - Orient the mining array toward its target consumer (`orientMiningArrayTowardTarget`, `selectBestCoalMiningArrayForTarget`) with the collector exit on the patch's middle edge facing the factory or smelter.
2. **Build the longest single inward line first (up to belt capacity)**:
   - Place electric mining drills along the single longest continuous inward column/row first, up to the yellow-belt saturation cap (`STARTER_FULL_BELT_TARGET_DRILLS = 24` drills = `13.2 items/s` for Iron/Copper; Coal fuel budget cap for Coal Power).
3. **Only start a second line once full or reaching the far side**:
   - Do not begin a second drill row/column until the primary line reaches the opposite edge of the ore patch or hits the belt-capacity cap.
4. **Full long lines before patchy edge strips**:
   - Sort and expand candidate lines by contiguous ore length (full long lines first) before falling back to shorter patchy edge rows, and leave zero empty-row gaps between active drill lanes.
5. **Zero non-mining entities on solid ore tiles**:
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
   - Feed distinct producer modules through even splitters (`SPINE_MILITARY_STEEL_AMMO_STAMP`, `MILITARY_STEEL_AMMO_STAMP`, `SPINE_BLUE_ENGINE_UNIT_STAMP`, Main Bus tap splitters).
   - Do not use splitter priority hacks to mask serial starvation; structural even splitting guarantees every downstream branch receives items even under low trickle flow.
3. **Scale up production when a belt is saturated or starved**:
   - Match smelting columns to full yellow-belt drill capacity (`computeMatchedSmelterFurnaceCount`), and reserve outward expansion runways on every bay (`expansionRunway`, `DEFAULT_MODULE_CLEARANCE_TILES`) so starter smelters, power plants, labs, and science wings can expand in-place when demand outgrows one full belt.
4. **Tap live trunk belts rather than starved consumer-bay tails**:
   - `findTapCandidatesOnExistingProducer` must prefer stocked trunk belts (applying empty-belt penalties when live stocked belts exist for that item, plus dead-end and consumer-adjacent penalties) so downstream stages tap primary supply lines instead of empty internal consumer tails.
5. **Never steal from a single direct-insertion furnace**:
   - Downstream stages that omit their own local smelting (such as Spine Chemical Science's `SPINE_BLUE_ENGINE_UNIT_STAMP`) must require a dedicated surplus Steel supply (live Steel Main Bus lane, belted Steel stream, or `>= 2` Steel furnaces) rather than attaching a competing inserter to Military Science's sole direct-insert Piercing Rounds furnace.

---

## 4. Intelligent Belt & Pipe Routing Rules

1. **No unnecessary underground belts over empty grass**:
   - Reserve underground belts for real obstacles (crossing belts, pipes, machines, cliffs, or reserved lanes).
   - Keep the Fluid & Molten Metal Chase (`t = 9..12` in the 16-tile spine) in `softAvoidRunways` paired with `longitudinalAvoidDir = rootSegment.spineDir` so longitudinal belts stay completely out of `t = 9..12`, while perpendicular crossings stay on the surface over empty tiles instead of placing pointless underground jumps over grass.
2. **Minimal corridor belts & no pointless detours/loops**:
   - Route straight off from producers toward the target factory module before merging; avoid looping away from the destination only to turn back.
   - Keep corridor tracks tidy: Main Bus lanes (`t = 1` Iron, `t = 2` Copper, `t = 5` Steel, `t = 6` Electronic Circuits), Fluid Chase (`t = 9..12`), and return/intermediate lanes (`t = 13..14`).
   - Keep Coal and Plastic strictly off the Main Bus (supply Coal locally/off-bus and run Sulfur/Plastic as a tidy parallel umbilical).
3. **Factory-adjacent Oil Refinery placement**:
   - Build the Oil Refinery, Sulfur, and Plastic complex (`BLUE_OIL_REFINERY_CHEM_STAMP`) close to the main factory, Blue Science / Red Circuit bays, and nearby water.
   - Pump Crude Oil longer distances via back-to-back underground pipes (`maxSafePipeAxis <= 235` within the 275-tile fluid-segment span cap) rather than running long belts for Coal, Sulfur, and Plastic across the map.
4. **Compact straight pipe runs with underground pipes**:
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
   - Never leak internal planner/coordinate jargon into player-facing `title`, `summary`, `label`, or `thought` strings — specifically zero `t=<N>`, `16-tile`, `Lane 0/1`, `Half-Belt`, `Track #`, `Fluid Chase`, or `Umbilical` terminology.
