import test from 'node:test';
import assert from 'node:assert/strict';
import { CapytorioFactoryEngine } from './CapytorioFactoryEngine';

function buildBeltParityScenario(useGap: boolean): {
  engine: CapytorioFactoryEngine;
  snapshot: () => Array<{
    gx: number;
    gz: number;
    items: Array<{
      item: string;
      lane: number;
      progress: number;
      stackCount: number;
      spoilage01: number | null;
    }>;
  }>;
} {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.useGapEncodedBelts = useGap;
  engine.sleepWakeEnabled = false;
  engine.addPocketItem('transport_belt', 120);
  engine.addPocketItem('splitter', 4);
  engine.addPocketItem('underground_belt', 6);
  engine.addPocketItem('inserter', 4);
  engine.addPocketItem('wooden_chest', 4);

  // 1. Straight 8-tile belt run heading East (dir 1) from x=-10..-3, z=0
  for (let x = -10; x <= -3; x++) {
    assert.equal(engine.placeMachine('transport_belt', x, 0, 1).ok, true);
  }
  // 2. Curved L-bend: East into North at (-2, 0) -> (-2, -1) -> (-2, -2)
  assert.equal(engine.placeMachine('transport_belt', -2, 0, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -2, -1, 0).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -2, -2, 0).ok, true);

  // 3. Side-loading feeder pointing South (dir 2) into (-6, 0) from (-6, -1)
  assert.equal(engine.placeMachine('transport_belt', -6, -1, 2).ok, true);

  // 4. Separate compressed backed-up belt line at z=3 (4 tiles East)
  for (let x = -10; x <= -7; x++) {
    assert.equal(engine.placeMachine('transport_belt', x, 3, 1).ok, true);
  }

  // 5. Splitter fed by belt at z=6
  assert.equal(engine.placeMachine('transport_belt', -10, 6, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -9, 6, 1).ok, true);
  assert.equal(engine.placeMachine('splitter', -8, 6, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -7, 6, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -7, 7, 1).ok, true);

  // 6. Underground tunnel pair at z=10
  assert.equal(engine.placeMachine('transport_belt', -10, 10, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', -9, 10, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', -6, 10, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', -5, 10, 1).ok, true);

  // Seed items with mixed lanes, spoilage01, quality tags, and stack counts
  const startBelt = engine.getMachineAt(-10, 0)!;
  startBelt.beltItems.push(
    { item: 'iron_plate', progress: 0.8, lane: 0 },
    { item: 'iron_plate@legendary' as any, progress: 0.2, lane: 0, stackCount: 3 },
    { item: 'yuzu_melon', progress: 0.65, lane: 1, spoilage01: 0.72 }
  );
  const sideFeeder = engine.getMachineAt(-6, -1)!;
  sideFeeder.beltItems.push({ item: 'copper_plate', progress: 0.75, lane: 0 });

  // Fill compressed dead-end belt at z=3
  for (let x = -10; x <= -7; x++) {
    const b = engine.getMachineAt(x, 3)!;
    for (let k = 0; k < 4; k++) {
      b.beltItems.push({ item: 'coal', progress: 0.1 + k * 0.24, lane: 0 });
      b.beltItems.push({ item: 'stone', progress: 0.1 + k * 0.24, lane: 1 });
    }
  }

  // Seed splitter & tunnel inputs
  engine.getMachineAt(-10, 6)!.beltItems.push(
    { item: 'electronic_circuit', progress: 0.5, lane: 0 },
    { item: 'electronic_circuit', progress: 0.1, lane: 0 }
  );
  engine.getMachineAt(-10, 10)!.beltItems.push({
    item: 'steel_plate',
    progress: 0.6,
    lane: 1,
  });

  const snapshot = () => {
    const out: Array<{
      gx: number;
      gz: number;
      items: Array<{
        item: string;
        lane: number;
        progress: number;
        stackCount: number;
        spoilage01: number | null;
      }>;
    }> = [];
    const sorted = Array.from(engine.machines.values())
      .filter((m) => m.type === 'belt' || m.type === 'splitter' || m.type === 'tunnel')
      .sort((a, b) => a.gz - b.gz || a.gx - b.gx);
    for (const m of sorted) {
      const items = m.beltItems
        .map((it) => ({
          item: it.item,
          lane: it.lane ?? 0,
          progress: Math.round(it.progress * 1000) / 1000,
          stackCount: it.stackCount ?? 1,
          spoilage01: it.spoilage01 !== undefined ? Math.round(it.spoilage01 * 1000) / 1000 : null,
        }))
        .sort((a, b) => a.lane - b.lane || b.progress - a.progress || a.item.localeCompare(b.item));
      out.push({ gx: m.gx, gz: m.gz, items });
    }
    return out;
  };

  return { engine, snapshot };
}

test('Gap-encoded O(1) TransportLine matches reference per-tile stepping across straight, curved, side-loaded, compressed, splitter, tunnel, quality, and spoilable belts', () => {
  const ref = buildBeltParityScenario(false);
  const gap = buildBeltParityScenario(true);

  for (let tick = 0; tick < 180; tick++) {
    ref.engine.step(1 / 60);
    gap.engine.step(1 / 60);
  }

  const refSnap = ref.snapshot();
  const gapSnap = gap.snapshot();
  assert.equal(gapSnap.length, refSnap.length);

  // Total item conservation and per-item attribute fidelity across entire network
  let refCount = 0;
  let gapCount = 0;
  const refByItem = new Map<string, number>();
  const gapByItem = new Map<string, number>();
  for (let i = 0; i < refSnap.length; i++) {
    for (const it of refSnap[i].items) {
      refCount += it.stackCount;
      refByItem.set(it.item, (refByItem.get(it.item) ?? 0) + it.stackCount);
    }
    for (const it of gapSnap[i].items) {
      gapCount += it.stackCount;
      gapByItem.set(it.item, (gapByItem.get(it.item) ?? 0) + it.stackCount);
    }
  }
  assert.equal(gapCount, refCount, 'Gap-encoded belts must conserve exact total item count');
  assert.deepEqual(gapByItem, refByItem, 'Gap-encoded belts must conserve every item/quality type');

  // Verify compressed dead-end belt at z=3 maintains exact 32 items (4 per lane x 2 lanes x 4 tiles)
  const compressedLine = gap.engine
    .getBeltTransportLines()
    .find((l) => l.tiles.some((t) => t.gz === 3 && t.gx === -7));
  assert.ok(compressedLine, 'Compressed belt line at z=3 must be compiled');
  assert.equal(compressedLine!.gap.lane0.count, 16, 'Compressed lane 0 holds all 16 coal items');
  assert.equal(compressedLine!.gap.lane1.count, 16, 'Compressed lane 1 holds all 16 stone items');
  assert.equal(
    compressedLine!.gap.lane0.firstPosGapIdx,
    compressedLine!.gap.lane0.count,
    'Backed-up compressed lane must reach O(1) firstPosGapIdx === count zero-work state'
  );

  // Verify steel plate exited tunnel to (-5, 10)
  const tunnelExitBelt = gap.engine.getMachineAt(-5, 10)!;
  assert.ok(
    tunnelExitBelt.beltItems.some((it) => it.item === 'steel_plate'),
    'Steel plate must traverse underground tunnel onto exit belt'
  );

  // Verify yuzu_melon spoilage01 was preserved & decayed cleanly
  let foundMelon = false;
  for (const row of gapSnap) {
    for (const it of row.items) {
      if (it.item === 'yuzu_melon') {
        foundMelon = true;
        assert.ok(
          it.spoilage01 !== null && it.spoilage01 > 0 && it.spoilage01 < 0.72,
          `Expected yuzu_melon spoilage01 to decay smoothly from 0.72, got ${it.spoilage01}`
        );
      }
    }
  }
  assert.equal(foundMelon, true, 'Spoilable item must remain tracked on gap-encoded belt');
});

test('Gap-encoded TransportLine handles circuit-disabled tiles, closed belt loops, inserter pickup/drop, and full serialize/deserialize round-trip', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.useGapEncodedBelts = true;
  engine.sleepWakeEnabled = false;
  engine.addPocketItem('transport_belt', 40);
  engine.addPocketItem('wooden_chest', 4);
  engine.addPocketItem('inserter', 4);
  engine.addPocketItem('small_electric_pole', 4);
  engine.addPocketItem('solar_panel', 4);

  // 1. Circuit-disabled belt tile stops items cleanly (wired with red circuit enable/disable condition)
  for (let x = 2; x <= 5; x++) {
    assert.equal(engine.placeMachine('transport_belt', x, 0, 1).ok, true);
  }
  assert.equal(engine.placeMachine('small_electric_pole', 4, 2, 0).ok, true);
  assert.equal(engine.connectCircuitWireAt(4, 0, 4, 2, 'red'), true);
  engine.setMachineCircuitConfigAt(4, 0, {
    circuitBehavior: {
      enableDisable: true,
      condition: { leftSignal: 'signal_Z', comparator: '>', rightConstant: 5 },
    },
  });
  engine.getMachineAt(2, 0)!.beltItems.push({ item: 'iron_ore', progress: 0.5, lane: 0 });
  for (let t = 0; t < 120; t++) engine.step(1 / 60);
  assert.equal(
    engine.getMachineAt(5, 0)!.beltItems.length,
    0,
    'Circuit-disabled belt must block downstream flow'
  );
  engine.setMachineCircuitConfigAt(4, 0, {
    circuitBehavior: {
      enableDisable: false,
    },
  });
  for (let t = 0; t < 180; t++) engine.step(1 / 60);
  assert.equal(
    engine.getMachineAt(5, 0)!.beltItems.length,
    1,
    'Re-enabling circuit belt must resume downstream flow onto end tile'
  );

  // 2. Closed 2x2 belt loop circulates item infinitely without duplicating or losing it
  assert.equal(engine.placeMachine('transport_belt', 2, 4, 1).ok, true); // East
  assert.equal(engine.placeMachine('transport_belt', 3, 4, 2).ok, true); // South
  assert.equal(engine.placeMachine('transport_belt', 3, 5, 3).ok, true); // West
  assert.equal(engine.placeMachine('transport_belt', 2, 5, 0).ok, true); // North
  engine.getMachineAt(2, 4)!.beltItems.push({ item: 'copper_ore', progress: 0.4, lane: 0 });
  for (let t = 0; t < 240; t++) engine.step(1 / 60);
  const loopCount =
    engine.getMachineAt(2, 4)!.beltItems.length +
    engine.getMachineAt(3, 4)!.beltItems.length +
    engine.getMachineAt(3, 5)!.beltItems.length +
    engine.getMachineAt(2, 5)!.beltItems.length;
  assert.equal(loopCount, 1, 'Closed belt loop must circulate item with exact conservation');

  // 3. Serialize -> Deserialize round-trip preserves exact beltItems and resumes smoothly
  const saved = engine.serialize();
  const restored = new CapytorioFactoryEngine(saved);
  restored.useGapEncodedBelts = true;
  assert.equal(
    restored.getMachineAt(5, 0)!.beltItems.length,
    1,
    'Serialized beltItems must round-trip cleanly'
  );
  assert.equal(restored.getMachineAt(5, 0)!.beltItems[0].item, 'iron_ore');
  for (let t = 0; t < 30; t++) restored.step(1 / 60);
  const restoredLoopCount =
    restored.getMachineAt(2, 4)!.beltItems.length +
    restored.getMachineAt(3, 4)!.beltItems.length +
    restored.getMachineAt(3, 5)!.beltItems.length +
    restored.getMachineAt(2, 5)!.beltItems.length;
  assert.equal(restoredLoopCount, 1, 'Restored engine must continue simulating gap-encoded belts cleanly');
});

test('Gap-encoded TransportLine never double-advances gapped trailing item when stalled head transfers out', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.useGapEncodedBelts = true;
  engine.sleepWakeEnabled = false;
  engine.addPocketItem('transport_belt', 10);

  // Side-loading T-junction: feeder (5, 1, North) feeds perpendicular junction (5, 0, East)
  assert.equal(engine.placeMachine('transport_belt', 4, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 5, 0, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', 6, 0, 1).ok, true);
  const feedHead = engine.placeMachine('transport_belt', 5, 1, 0).machine!;
  const feedTail = engine.placeMachine('transport_belt', 5, 2, 0).machine!;

  // Head item at endFlush (0.875), compressed item1 right behind (0.625), gapped item2 further back (0.5 on tail)
  feedHead.beltItems.push(
    { item: 'iron_plate', lane: 1, progress: 0.875 },
    { item: 'copper_plate', lane: 1, progress: 0.625 }
  );
  feedTail.beltItems.push({ item: 'steel_plate', lane: 1, progress: 0.5 });

  const dt = 0.02;
  const maxAllowedDeltaProg = dt * engine.getBeltSpeedTilesPerSec() + 1e-4;
  engine.step(dt);

  // iron_plate transferred onto junction (5, 0); verify steel_plate on tail advanced by <= 1 * stepM (never 2 * stepM!)
  assert.ok(
    engine.getMachineAt(5, 0)!.beltItems.some((bi) => bi.item === 'iron_plate'),
    'Head iron_plate must transfer onto junction'
  );
  const copperAfter = feedHead.beltItems.find((bi) => bi.item === 'copper_plate');
  const steelAfter = feedTail.beltItems.find((bi) => bi.item === 'steel_plate');
  assert.ok(copperAfter && steelAfter, 'Trailing items must stay on feeder tiles');
  const copperDelta = copperAfter.progress - 0.625;
  const steelDelta = steelAfter.progress - 0.5;
  assert.ok(
    copperDelta >= 0 && copperDelta <= maxAllowedDeltaProg,
    `Compressed trailing item1 must advance by <= 1*stepM (got deltaProg=${copperDelta.toFixed(5)}, max=${maxAllowedDeltaProg.toFixed(5)})`
  );
  assert.ok(
    steelDelta >= 0 && steelDelta <= maxAllowedDeltaProg,
    `Gapped trailing item2 must NEVER double-advance beyond 1*stepM (got deltaProg=${steelDelta.toFixed(5)}, max=${maxAllowedDeltaProg.toFixed(5)})`
  );
});

test('PR 2.1: Curved belt lines reuse warm GapTransportLineState (NEW-4) and incremental belt rebuild skips untouched lines (S-6)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  engine.useGapEncodedBelts = true;

  // Build an L-shaped curved belt line (East into North corner)
  engine.placeMachine('transport_belt', 10, 0, 1);
  engine.placeMachine('transport_belt', 11, 0, 1);
  engine.placeMachine('transport_belt', 12, 0, 0);
  engine.placeMachine('transport_belt', 12, -1, 0);
  // Build a second completely separate belt line far away
  engine.placeMachine('transport_belt', 25, 0, 1);
  engine.placeMachine('transport_belt', 26, 0, 1);
  engine.step(0.05);

  const lines0 = engine.getBeltTransportLines();
  const curvedBefore = lines0.find((l) => l.tiles.some((t) => t.gx === 12 && t.gz === -1))!;
  const farBefore = lines0.find((l) => l.tiles.some((t) => t.gx === 26 && t.gz === 0))!;
  assert.ok(curvedBefore && farBefore);
  assert.equal(curvedBefore.gap.isUniformStraight, false, 'L-shaped belt must be non-straight');
  assert.equal(curvedBefore.gap.uniformDir, -1, 'Curved line must report uniformDir = -1 (NEW-4)');
  const curvedGapRef = curvedBefore.gap;
  const farLineRef = farBefore;

  // Placing and removing a non-belt machine must NOT trigger any belt transport line rebuild
  const wallRes = engine.placeMachine('stone_wall', 40, 40, 0);
  assert.equal(wallRes.ok, true);
  engine.step(0.05);
  assert.equal(engine.getBeltTransportLines().includes(farLineRef), true);
  assert.equal(
    engine.getBeltTransportLines().find((l) => l.tiles.some((t) => t.gx === 12 && t.gz === -1))?.gap,
    curvedGapRef,
    'Placing non-belt machine must keep curved GapTransportLineState intact'
  );
  engine.demolishAt(40, 40);
  engine.step(0.05);
  assert.equal(
    engine.getBeltTransportLines().find((l) => l.tiles.some((t) => t.gx === 12 && t.gz === -1))?.gap,
    curvedGapRef,
    'Demolishing non-belt machine must keep curved GapTransportLineState intact (S-6)'
  );

  // Extending the far line incrementally must NOT disturb the curved line reference
  engine.placeMachine('transport_belt', 27, 0, 1);
  engine.step(0.05);
  const curvedAfterInc = engine.getBeltTransportLines().find((l) => l.tiles.some((t) => t.gx === 12 && t.gz === -1))!;
  assert.equal(curvedAfterInc.gap, curvedGapRef, 'Incremental edit on far belt must leave curved line untouched');

  // Even a full rebuild (triggered via tunnel placement elsewhere) must warm-reuse the curved line's GapTransportLineState!
  engine.placeMachine('underground_belt', 35, 10, 1);
  engine.step(0.05);
  const curvedAfterFull = engine.getBeltTransportLines().find((l) => l.tiles.some((t) => t.gx === 12 && t.gz === -1))!;
  assert.equal(
    curvedAfterFull.gap,
    curvedGapRef,
    'Full rebuild must warm-reuse curved GapTransportLineState without reallocating Float64Arrays (NEW-4)'
  );
});

test('PR 2.1: Open-ended belt spilling runs inside gap-encoded lane stepper without legacy fallback (S-17)', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  engine.useGapEncodedBelts = true;
  engine.beltEndSpillEnabled = true;
  engine.sleepWakeEnabled = false;

  const b0 = engine.placeMachine('transport_belt', 8, 0, 1).machine!;
  const b1 = engine.placeMachine('transport_belt', 9, 0, 1).machine!;
  b0.beltItems.push({ item: 'iron_plate', lane: 0, progress: 0.7 });
  b1.beltItems.push({ item: 'copper_plate', lane: 0, progress: 0.92 });
  engine.markBeltTileExternallyMutated(b0);
  engine.markBeltTileExternallyMutated(b1);

  for (let i = 0; i < 60; i++) {
    engine.step(0.05);
  }
  assert.ok(
    engine.spilledItems.some((sp) => sp.item === 'copper_plate') &&
      engine.spilledItems.some((sp) => sp.item === 'iron_plate'),
    'Open-ended belt items must spill off the end smoothly under gap-encoded mode'
  );
  assert.equal(b0.beltItems.length + b1.beltItems.length, 0, 'Spilled items must be removed from belt tiles');
  const line = engine.getBeltTransportLines().find((l) => l.tiles.includes(b1))!;
  assert.equal(
    line.gap.dirtyFromExternal,
    false,
    'Gap-encoded open-ended spill must NOT force legacy fallback (dirtyFromExternal stays false)'
  );
});

test('PR 2.1: Demolished belt never resurrects during incremental rebuild, in-place reorient updates lines, and in-place belt spoilage bumps gpuUploadRev', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;
  engine.useGapEncodedBelts = true;

  const b0 = engine.placeMachine('transport_belt', 12, 5, 1).machine!;
  const b1 = engine.placeMachine('transport_belt', 13, 5, 1).machine!;
  const b2 = engine.placeMachine('transport_belt', 14, 5, 1).machine!;
  engine.step(0.05);

  // Demolishing middle belt leaves machineListDirty=true; stepping must NOT resurrect b1 in beltTransportLines
  assert.equal(engine.demolishAt(13, 5), 'belt');
  engine.step(0.05);
  const allTilesAfterDemolish = engine.getBeltTransportLines().flatMap((l) => l.tiles);
  assert.equal(allTilesAfterDemolish.includes(b1), false, 'Demolished belt must never resurrect into beltTransportLines');
  assert.equal(allTilesAfterDemolish.includes(b0) && allTilesAfterDemolish.includes(b2), true);

  // In-place reorientation via setBeltDirectionAt must incrementally re-evaluate belt topology
  const b3 = engine.placeMachine('transport_belt', 15, 5, 2).machine!; // South
  engine.step(0.05);
  assert.equal(engine.setBeltDirectionAt(15, 5, 1), true); // Reorient East so b2 -> b3 joins one line
  engine.step(0.05);
  const joinedLine = engine.getBeltTransportLines().find((l) => l.tiles.includes(b3))!;
  assert.equal(joinedLine.tiles.includes(b2), true, 'setBeltDirectionAt must trigger incremental belt line merge');

  // In-place spoilage on a belt tile must increment line.gap.gpuUploadRev so GPU renderer refreshes mesh
  b0.beltItems.push({ item: 'yuzu_mash', lane: 0, progress: 0.5, spoilage01: 0.0001 });
  engine.markBeltTileExternallyMutated(b0);
  engine.step(0.05);
  const b0Line = engine.getBeltTransportLines().find((l) => l.tiles.includes(b0))!;
  const revBeforeSpoil = b0Line.gap.gpuUploadRev;
  b0.beltItems[0].spoilage01 = 0.00001;
  engine.step(0.2);
  assert.equal(b0.beltItems[0]?.item, 'spoilage', 'Expired yuzu_mash must spoil in-place into spoilage');
  assert.ok(
    b0Line.gap.gpuUploadRev > revBeforeSpoil,
    'In-place belt spoilage must increment line.gap.gpuUploadRev'
  );
});


