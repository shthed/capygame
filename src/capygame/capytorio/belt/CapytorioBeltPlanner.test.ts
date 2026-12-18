import test from 'node:test';
import assert from 'node:assert/strict';

import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import {
  analyzeBeltNetwork,
} from './CapytorioBeltNetworkAnalyzer';
import {
  planBeltRoute,
  resolveBeltEndpointSnap,
  suggestOptimalBeltNetworkGhosts,
} from './CapytorioBeltPlanner';
import {
  analyzeBeltCleanupArea,
  isCleanupFindingActionable,
} from './CapytorioBeltCleanupAnalyzer';
import {
  IndexedMinHeap,
  NumericMinHeap,
  ObjectMinHeap,
} from '../core/CapytorioMinHeap';
import {
  CAPYTORIO_BELT_TIER_SPECS,
  getBeltTierIndex,
  getBeltTierMaxCenterSpan,
  getBeltTierSpecById,
  getBeltTierSpecByIndex,
  mapTransportMachineToTierTool,
  resolveBeltTierSpecById,
  resolveTransportMachineToolId,
  resolveUndergroundVariantItemId,
} from '../core/CapytorioBeltTiers';

function createCleanEngine(): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  engine.freeBuildMode = true;
  // Clear starter machines if any exist on a fresh world so tests are 100% deterministic
  for (const m of Array.from(engine.machines.values())) {
    engine.demolishAt(m.gx, m.gz, true);
  }
  return engine;
}

function forceClearArea(engine: CapytorioFactoryEngine, minGx: number, maxGx: number, minGz: number, maxGz: number): void {
  // Ensure test tiles are flat/dry & tree-free by using safe coords near origin (12..40, 12..40)
  for (let gx = minGx; gx <= maxGx; gx++) {
    for (let gz = minGz; gz <= maxGz; gz++) {
      const m = engine.getMachineAt(gx, gz);
      if (m) engine.demolishAt(m.gx, m.gz, true);
    }
  }
}

/**
 * Finds a clean dry 18x14 rectangle on the map with zero water/cliffs/beacon overlap
 * so tests never fail on procedural mapgen water placement.
 */
function findDryOrigin(engine: CapytorioFactoryEngine, w = 22, h = 14): { ox: number; oz: number } {
  for (let oz = -40; oz <= 60; oz += 4) {
    for (let ox = -40; ox <= 60; ox += 4) {
      let ok = true;
      for (let dx = 0; dx < w && ok; dx++) {
        for (let dz = 0; dz < h && ok; dz++) {
          if (!engine.canFootprintFit(ox + dx, oz + dz, 1, 1)) {
            ok = false;
          }
        }
      }
      if (ok) return { ox, oz };
    }
  }
  return { ox: 10, oz: 10 };
}

function findIronOreWithClearance(
  engine: CapytorioFactoryEngine,
  minDx: number,
  maxDx: number,
  minDz: number,
  maxDz: number
): { ox: number; oz: number } {
  for (let oz = -48; oz <= 48; oz++) {
    for (let ox = -48; ox <= 48; ox++) {
      if (engine.getResourceAt(ox + 1, oz)?.resource !== 'iron_ore') continue;
      let ok = true;
      for (let dx = minDx; dx <= maxDx && ok; dx++) {
        for (let dz = minDz; dz <= maxDz && ok; dz++) {
          if (!engine.canFootprintFit(ox + dx, oz + dz, 1, 1)) {
            ok = false;
          }
        }
      }
      if (ok) return { ox, oz };
    }
  }
  throw new Error('Could not find iron_ore patch with required clearance');
}

test('Belt Network Analyzer traces Producers -> Intermediaries -> Consumers across belts, tunnels, and splitters', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findIronOreWithClearance(engine, 0, 14, -2, 6);

  // Build chain:
  // Electric Mining Drill (3x3 at ox, oz-1 facing East => covers ox+1,oz iron_ore; drop at ox+3, oz)
  // -> Belt (ox+3, oz) -> Underground In (ox+4, oz) -> Underground Out (ox+7, oz) -> Belt (ox+8, oz)
  // -> Inserter (ox+9, oz facing East) -> Stone Furnace (2x2 at ox+10, oz)
  // -> Output Inserter (ox+12, oz facing East) -> Output Belt (ox+13, oz)
  // Plus a Lab consumer fed off Belt (ox+8, oz) via Inserter (ox+8, oz+1 facing South) -> Lab (3x3 at ox+7, oz+2)
  assert.equal(engine.placeMachine('electric_mining_drill', ox, oz - 1, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', ox + 4, oz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', ox + 7, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 8, oz, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 9, oz, 1).ok, true);
  assert.equal(engine.placeMachine('stone_furnace', ox + 10, oz, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 12, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 13, oz, 1).ok, true);
  // Consumer branch: Lab + Storage Chest
  assert.equal(engine.placeMachine('inserter', ox + 8, oz + 1, 2).ok, true);
  assert.equal(engine.placeMachine('lab', ox + 7, oz + 2, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 3, oz + 1, 2).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 3, oz + 2, 0).ok, true);

  // Seed iron_ore on the belts
  const bStart = engine.getMachineAt(ox + 3, oz)!;
  const bEnd = engine.getMachineAt(ox + 8, oz)!;
  bStart.beltItems.push({ uid: 1, item: 'iron_ore', progress: 0.4, lane: 0 });
  bEnd.beltItems.push({ uid: 2, item: 'iron_ore', progress: 0.6, lane: 0 });

  engine.inspectTileAt(ox + 3, oz);
  const hl = engine.getActiveBeltNetworkHighlight();

  assert.equal(hl.active, true);
  assert.equal(hl.counts.belts, 2);
  assert.equal(hl.counts.tunnels, 2);
  assert.equal(hl.tunnelLinks.length, 1);
  assert.equal(hl.counts.producers, 1, 'Mining drill should be classified as Producer');
  assert.equal(hl.counts.intermediaries, 1, 'Furnace with output inserter should be classified as Intermediary');
  assert.equal(hl.counts.consumers, 2, 'Lab and Wooden Chest should be classified as Consumers');
  assert.deepEqual(hl.detectedItems, ['iron_ore']);

  const rolesByType = new Map(hl.roleMachines.map((r) => [r.type, r.role]));
  assert.equal(rolesByType.get('drill'), 'producer');
  assert.equal(rolesByType.get('furnace'), 'intermediary');
  assert.equal(rolesByType.get('lab'), 'consumer');
  assert.equal(rolesByType.get('chest'), 'consumer');
});

test('Belt Network Analyzer supports dual-lane item filter pills and All-Map same-item scope', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // Network A: dual-lane belt carrying iron_ore (left) + coal (right)
  assert.equal(engine.placeMachine('transport_belt', ox, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 1, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz, 1).ok, true);
  const a0 = engine.getMachineAt(ox, oz)!;
  const a1 = engine.getMachineAt(ox + 1, oz)!;
  const a2 = engine.getMachineAt(ox + 2, oz)!;
  a0.beltItems.push({ uid: 10, item: 'iron_ore', progress: 0.5, lane: 0 });
  a0.beltItems.push({ uid: 11, item: 'coal', progress: 0.5, lane: 1 });
  a1.beltItems.push({ uid: 12, item: 'iron_ore', progress: 0.5, lane: 0 });
  a2.beltItems.push({ uid: 13, item: 'coal', progress: 0.5, lane: 1 });

  // Network B (disconnected, 5 tiles south): carries iron_ore only
  assert.equal(engine.placeMachine('transport_belt', ox, oz + 5, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 1, oz + 5, 1).ok, true);
  engine.getMachineAt(ox, oz + 5)!.beltItems.push({ uid: 14, item: 'iron_ore', progress: 0.5, lane: 0 });
  engine.getMachineAt(ox + 1, oz + 5)!.beltItems.push({ uid: 15, item: 'iron_ore', progress: 0.5, lane: 0 });

  // Network C (disconnected, 8 tiles south): carries copper_ore only (should NOT match iron_ore)
  assert.equal(engine.placeMachine('transport_belt', ox, oz + 8, 1).ok, true);
  engine.getMachineAt(ox, oz + 8)!.beltItems.push({ uid: 16, item: 'copper_ore', progress: 0.5, lane: 0 });

  engine.inspectTileAt(ox, oz);
  const connected = engine.getActiveBeltNetworkHighlight();
  assert.equal(connected.beltMachineIds.length, 3, 'Connected scope should include only Network A');
  assert.equal(connected.detectedItems.includes('iron_ore'), true);
  assert.equal(connected.detectedItems.includes('coal'), true);

  // Switch to All-Map scope filtered specifically to iron_ore
  engine.setBeltNetworkFilterItem('iron_ore');
  const allMapIron = engine.setBeltNetworkScope('all_map');
  assert.equal(allMapIron.scope, 'all_map');
  assert.equal(allMapIron.filterItemId, 'iron_ore');
  // Network A belts carrying iron_ore (a0, a1) + Network B belts (2) => 4 belts, excluding copper_ore Network C
  assert.equal(allMapIron.beltMachineIds.includes(a0.id), true);
  assert.equal(allMapIron.beltMachineIds.includes(a1.id), true);
  assert.equal(allMapIron.beltMachineIds.includes(engine.getMachineAt(ox, oz + 5)!.id), true);
  assert.equal(allMapIron.beltMachineIds.includes(engine.getMachineAt(ox + 1, oz + 5)!.id), true);
  assert.equal(allMapIron.beltMachineIds.includes(engine.getMachineAt(ox, oz + 8)!.id), false);

  // Reset scope back to connected
  const backConnected = analyzeBeltNetwork(
    engine as unknown as Parameters<typeof analyzeBeltNetwork>[0],
    a0,
    'connected',
    null
  );
  assert.equal(backConnected.beltMachineIds.length, 3);
});

test('Intelligent Belt Planner snaps to machines, jumps obstacles with tier-matched undergrounds, and replaces spaghetti belts with atomic Undo + item rescue', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // Place a 2x2 obstacle (stone_furnace) right across the straight line between (ox, oz+4) and (ox+8, oz+4)
  assert.equal(engine.placeMachine('stone_furnace', ox + 4, oz + 4, 0).ok, true);

  // Also test machine snapping: place a mining drill on an iron_ore patch facing East -> drop tile is (dx+3, dz+1)
  const oreLoc = findIronOreWithClearance(engine, 0, 5, -2, 3);
  assert.equal(engine.placeMachine('electric_mining_drill', oreLoc.ox, oreLoc.oz - 1, 1).ok, true);
  const drillSnap = resolveBeltEndpointSnap(
    engine as unknown as Parameters<typeof resolveBeltEndpointSnap>[0],
    oreLoc.ox + 1,
    oreLoc.oz,
    'start'
  );
  assert.equal(drillSnap.sourceKind, 'machine');
  assert.equal(drillSnap.gx, oreLoc.ox + 3);
  assert.equal(drillSnap.gz, oreLoc.oz);

  // Route from (ox+1, oz+4) to (ox+8, oz+4) across the 2x2 furnace obstacle -> should use underground belt jump!
  const startSnap = resolveBeltEndpointSnap(
    engine as unknown as Parameters<typeof resolveBeltEndpointSnap>[0],
    ox + 1,
    oz + 4,
    'start'
  );
  const endSnap = resolveBeltEndpointSnap(
    engine as unknown as Parameters<typeof resolveBeltEndpointSnap>[0],
    ox + 8,
    oz + 4,
    'end',
    startSnap
  );
  const jumpPreview = planBeltRoute(
    engine as unknown as Parameters<typeof planBeltRoute>[0],
    startSnap,
    endSnap,
    { tierMode: 'fast_transport_belt', allowTunnels: true }
  );
  assert.equal(jumpPreview.valid, true);
  assert.equal(jumpPreview.tierToolId, 'fast_transport_belt');
  assert.equal(jumpPreview.undergroundToolId, 'fast_underground_belt');
  assert.equal(
    jumpPreview.pieces.some((p) => p.isTunnel && p.toolId === 'fast_underground_belt'),
    true,
    'Planner should insert tier-matched fast_underground_belt pair over obstacle'
  );

  // Build a winding 14-tile spaghetti U-detour belt between (ox, oz) and (ox+5, oz) with items on it!
  forceClearArea(engine, ox, ox + 7, oz, oz + 3);
  const spaghettiCoords: Array<[number, number, 0 | 1 | 2 | 3]> = [
    [ox, oz, 2],
    [ox, oz + 1, 2],
    [ox, oz + 2, 2],
    [ox, oz + 3, 1],
    [ox + 1, oz + 3, 1],
    [ox + 2, oz + 3, 1],
    [ox + 3, oz + 3, 1],
    [ox + 4, oz + 3, 1],
    [ox + 5, oz + 3, 0],
    [ox + 5, oz + 2, 0],
    [ox + 5, oz + 1, 0],
    [ox + 5, oz, 1],
  ];
  for (const [gx, gz, dir] of spaghettiCoords) {
    assert.equal(engine.placeMachine('transport_belt', gx, gz, dir).ok, true);
  }
  // Place 3 iron_plate items on tiles that will be demolished during replacement
  engine.getMachineAt(ox, oz + 3)!.beltItems.push(
    { uid: 101, item: 'iron_plate', progress: 0.3, lane: 0 },
    { uid: 102, item: 'iron_plate', progress: 0.7, lane: 1 }
  );
  engine.getMachineAt(ox + 2, oz + 3)!.beltItems.push({
    uid: 103,
    item: 'iron_plate',
    progress: 0.5,
    lane: 0,
  });

  // Switch off freeBuildMode to verify exact refunds, net stock, and item rescue!
  engine.freeBuildMode = false;
  const platesBefore = engine.getPocketItemCount('iron_plate');
  const beltsBefore = engine.getPocketItemCount('transport_belt');

  // Use Start -> End Replace Existing from (ox, oz) to (ox+5, oz)
  engine.setBeltPlannerMode('route');
  engine.setBeltPlannerOptions({ tierMode: 'transport_belt', replaceExisting: true });
  engine.setBeltPlannerStartAt(ox, oz);
  const replacePreview = engine.lockBeltPlannerEndAt(ox + 5, oz);
  assert.ok(replacePreview && replacePreview.valid);
  assert.equal(replacePreview.pieces.length, 6, 'Optimal straight line should be 6 tiles');
  assert.ok(replacePreview.savingsTiles >= 6, 'Should save at least 6 belt tiles');
  assert.ok(replacePreview.savingsTurns >= 2, 'Should eliminate unnecessary turns');
  assert.ok(replacePreview.removeMachineIds.length >= 10);

  const commit = engine.commitBeltPlannerPreview();
  assert.equal(commit.ok, true);
  assert.equal(commit.rescuedItemCount, 3, 'All 3 iron_plate items on removed belts must be rescued');
  assert.equal(engine.getPocketItemCount('iron_plate'), platesBefore + 3);
  assert.ok(
    engine.getPocketItemCount('transport_belt') > beltsBefore,
    'Replacing 12 belts with 6 straight belts should yield a net positive pocket refund'
  );
  // Straight path should exist now and old detour tiles should be gone
  assert.ok(engine.getMachineAt(ox + 2, oz));
  assert.equal(engine.getMachineAt(ox + 2, oz + 3), undefined);

  // Single Undo should restore the entire original 12-tile spaghetti belt atomically
  const undone = engine.undoLastAction();
  assert.equal(undone.ok, true);
  assert.ok(engine.getMachineAt(ox + 2, oz + 3), 'Undo must restore removed spaghetti belt');
  assert.equal(engine.getMachineAt(ox + 2, oz), undefined, 'Undo must remove newly built straight belt');
});

test('Suggest Optimal Ghosts detects spaghetti/broken spans and Ghost Mode queues visible construction ghosts', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // Build a winding detoured belt between two pinned drill/inserter anchors
  // Anchor 1: Belt at (ox, oz) fed by inserter from chest
  // Anchor 2: Belt at (ox+5, oz) feeding inserter into chest
  const detour: Array<[number, number, 0 | 1 | 2 | 3]> = [
    [ox, oz, 2],
    [ox, oz + 1, 2],
    [ox, oz + 2, 1],
    [ox + 1, oz + 2, 1],
    [ox + 2, oz + 2, 1],
    [ox + 3, oz + 2, 1],
    [ox + 4, oz + 2, 1],
    [ox + 5, oz + 2, 0],
    [ox + 5, oz + 1, 0],
    [ox + 5, oz, 1],
  ];
  for (const [gx, gz, dir] of detour) {
    assert.equal(engine.placeMachine('transport_belt', gx, gz, dir).ok, true);
  }
  assert.equal(engine.placeMachine('wooden_chest', ox, oz - 2, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox, oz - 1, 2).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 5, oz - 1, 0).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 5, oz - 2, 0).ok, true);

  engine.inspectTileAt(ox + 2, oz + 2);
  const hl = engine.getActiveBeltNetworkHighlight();
  const sug = suggestOptimalBeltNetworkGhosts(
    engine as unknown as Parameters<typeof suggestOptimalBeltNetworkGhosts>[0],
    hl,
    { tierMode: 'transport_belt' }
  );
  assert.ok(sug && sug.valid, 'Optimizer should suggest cleaner straight replacement ghosts');
  assert.ok(sug.savingsTiles >= 4, 'Straightening 10-tile detour to 6 tiles saves 4 tiles');
  assert.ok(sug.savingsTurns >= 2);

  // Test Ghost Mode commit & direct click-to-materialize
  engine.freeBuildMode = false;
  // Clear pocket transport belts so even non-ghost mode would fall back to ghosts
  const have = engine.getPocketItemCount('transport_belt');
  if (have > 0) engine.consumePocketItem('transport_belt', have);

  // Regression guard: pressing Enter without Shift (`forceGhostOverride = false`) must still respect enabled Ghost Mode
  engine.addPocketItem('transport_belt', 10);
  engine.setBeltPlannerMode('route');
  engine.setBeltPlannerOptions({ tierMode: 'transport_belt', ghostMode: true });
  engine.setBeltPlannerStartAt(ox, oz + 5);
  const ghostPrev = engine.lockBeltPlannerEndAt(ox + 3, oz + 5);
  assert.ok(ghostPrev && ghostPrev.valid && ghostPrev.isGhostPlan);

  const gCommit = engine.commitBeltPlannerPreview(false);
  assert.equal(gCommit.ok, true);
  assert.equal(gCommit.placedCount, 0, 'Ghost Mode must not place solid belts on normal Enter');
  assert.equal(gCommit.ghostCount, 4);
  assert.equal(engine.botNetwork.pendingGhosts.length, 4);

  // Click a pending ghost tile to materialize it from pocket stock
  assert.equal(engine.materializeBeltGhostAt(ox, oz + 5), true);
  assert.ok(engine.getMachineAt(ox, oz + 5));
  assert.equal(engine.botNetwork.pendingGhosts.length, 3);
});

test('Area Cleanup & Auto-Repair detects unused disconnected belts (with item guard) and fixes all 4 broken belt orientations atomically', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // 1. Unused disconnected cluster (empty) -> should be removed
  assert.equal(engine.placeMachine('transport_belt', ox, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 1, oz, 1).ok, true);

  // 2. Unused disconnected belt carrying items -> protected when keepBeltsWithItems=true, removed when false
  assert.equal(engine.placeMachine('transport_belt', ox + 4, oz, 1).ok, true);
  engine.getMachineAt(ox + 4, oz)!.beltItems.push({ uid: 500, item: 'coal', progress: 0.5, lane: 0 });

  // 3. Working line with mid-line WRONG DIRECTION (head-on collision) + BROKEN CORNER TURN
  //    (ox, oz+3) E -> (ox+1, oz+3) W [BROKEN: should be E] -> (ox+2, oz+3) E -> (ox+3, oz+3) E [BROKEN TURN: should be S]
  //                                                                            -> (ox+3, oz+4) S -> inserter -> chest
  assert.equal(engine.placeMachine('wooden_chest', ox - 2, oz + 3, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox - 1, oz + 3, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox, oz + 3, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 1, oz + 3, 3).ok, true); // wrong_direction (W instead of E)
  engine.getMachineAt(ox + 1, oz + 3)!.beltItems.push({ uid: 501, item: 'iron_ore', progress: 0.5, lane: 0 });
  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz + 3, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 3, 1).ok, true); // broken_turn (E instead of S)
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 4, 2).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 3, oz + 5, 2).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 3, oz + 6, 0).ok, true);

  // 4. Unpaired backwards underground tunnel hood
  //    (ox+7, oz+3) facing E, paired candidate at (ox+10, oz+3) facing W [should be E]
  assert.equal(engine.placeMachine('underground_belt', ox + 7, oz + 3, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', ox + 10, oz + 3, 3).ok, true);

  // 5. Reversed flow chain running FROM consumer INTO producer output
  //    Producer chest at (ox+13, oz+8) + output inserter at (ox+12, oz+8) facing West -> drops onto (ox+11, oz+8)
  //    Chain (ox+9, oz+8) E -> (ox+10, oz+8) E -> (ox+11, oz+8) E (running backwards into producer!)
  assert.equal(engine.placeMachine('wooden_chest', ox + 13, oz + 8, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 12, oz + 8, 3).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 9, oz + 8, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 10, oz + 8, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 11, oz + 8, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 8, oz + 8, 3).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 7, oz + 8, 0).ok, true);

  // Analyze area with default safety (`keepBeltsWithItems: true`)
  const preview = engine.analyzeBeltCleanupInBox(ox - 1, oz - 1, ox + 13, oz + 9);
  const byCoord = new Map(preview.findings.map((f) => [`${f.gx},${f.gz}`, f]));

  assert.equal(byCoord.get(`${ox},${oz}`)?.kind, 'unused_disconnected');
  assert.equal(byCoord.get(`${ox + 1},${oz}`)?.kind, 'unused_disconnected');
  assert.equal(byCoord.get(`${ox + 4},${oz}`)?.kind, 'unused_disconnected');
  assert.equal(byCoord.get(`${ox + 4},${oz}`)?.hasItems, true);
  assert.equal(
    isCleanupFindingActionable(byCoord.get(`${ox + 4},${oz}`)!, preview),
    false,
    'Disconnected belt carrying items must be protected when keepBeltsWithItems is true'
  );
  assert.equal(preview.summary.protectedWithItems, 1);

  assert.equal(byCoord.get(`${ox + 1},${oz + 3}`)?.kind, 'wrong_direction');
  assert.equal(byCoord.get(`${ox + 1},${oz + 3}`)?.suggestedDir, 1);

  assert.equal(byCoord.get(`${ox + 3},${oz + 3}`)?.kind, 'broken_turn');
  assert.equal(byCoord.get(`${ox + 3},${oz + 3}`)?.suggestedDir, 2);

  const ugFix = byCoord.get(`${ox + 10},${oz + 3}`);
  assert.equal(ugFix?.kind, 'unpaired_tunnel');
  assert.equal(ugFix?.suggestedDir, 1);

  assert.equal(byCoord.get(`${ox + 11},${oz + 8}`)?.kind, 'reversed_flow');
  assert.equal(byCoord.get(`${ox + 11},${oz + 8}`)?.suggestedDir, 3);

  // Commit cleanup & verify:
  // - Unused empty belts removed, item-carrying unused belt preserved
  // - Broken belts rotated in place WITHOUT losing items on them
  // - Unpaired tunnel now pairs properly!
  const res = engine.commitBeltCleanupPreview();
  assert.equal(res.ok, true);
  assert.equal(res.removedCount, 2);
  assert.ok(res.fixedCount >= 5);

  assert.equal(engine.getMachineAt(ox, oz), undefined);
  assert.equal(engine.getMachineAt(ox + 1, oz), undefined);
  assert.ok(engine.getMachineAt(ox + 4, oz), 'Item-bearing belt kept by safety guard');
  assert.equal(engine.getMachineAt(ox + 1, oz + 3)?.dir, 1);
  assert.equal(
    engine.getMachineAt(ox + 1, oz + 3)?.beltItems.length,
    1,
    'In-place belt repair must preserve items on the belt'
  );
  assert.equal(engine.getMachineAt(ox + 3, oz + 3)?.dir, 2);
  assert.equal(engine.getMachineAt(ox + 10, oz + 3)?.dir, 1);
  assert.equal(
    engine.getTunnelPartner(engine.getMachineAt(ox + 7, oz + 3)!)?.id,
    engine.getMachineAt(ox + 10, oz + 3)!.id,
    'Repaired underground tunnel hood should now pair with its entrance'
  );
  assert.equal(engine.getMachineAt(ox + 11, oz + 8)?.dir, 3);

  // Single Undo restores everything cleanly
  const undone = engine.undoLastAction();
  assert.equal(undone.ok, true);
  assert.ok(engine.getMachineAt(ox, oz), 'Undo restores removed disconnected belt');
  assert.equal(engine.getMachineAt(ox + 1, oz + 3)?.dir, 3, 'Undo restores original broken direction');
  assert.equal(engine.getMachineAt(ox + 10, oz + 3)?.dir, 3, 'Undo restores original tunnel direction');

  // Verify polygon/lasso selection works identically
  const poly = analyzeBeltCleanupArea(
    engine as unknown as Parameters<typeof analyzeBeltCleanupArea>[0],
    {
      kind: 'polygon',
      points: [
        { gx: ox - 1, gz: oz - 1 },
        { gx: ox + 3, gz: oz - 1 },
        { gx: ox + 3, gz: oz + 2 },
        { gx: ox - 1, gz: oz + 2 },
      ],
    },
    { keepBeltsWithItems: false }
  );
  assert.equal(poly.summary.actionableRemovals, 2);
});

test('Capypedia includes searchable Intelligent Belt Planner help guide entry', async () => {
  const {
    buildCapytorioPediaCatalog,
    getCapytorioPediaEntry,
    CAPYPEDIA_BELT_PLANNER_ENTRY_ID,
    CAPYPEDIA_PERFORMANCE_ENTRY_ID,
  } = await import('../core/CapytorioPedia');

  const catalog = buildCapytorioPediaCatalog();
  const entry = getCapytorioPediaEntry(CAPYPEDIA_BELT_PLANNER_ENTRY_ID);
  assert.ok(entry, 'Belt Planner help entry must be registered in Capypedia catalog');
  assert.equal(entry.category, 'guide');
  assert.ok((entry.guideSections?.length ?? 0) >= 4, 'Guide should document modes, colors, routing, optimization, and cleanup');
  assert.ok(entry.searchText.includes('belt planner'));
  assert.ok(entry.searchText.includes('cleanup'));
  assert.ok(entry.searchText.includes('optimal'));

  // Preserve pinned TutorialCatalog ordering invariant (Performance stays before Belt Planner)
  const perfIdx = catalog.findIndex((e) => e.id === CAPYPEDIA_PERFORMANCE_ENTRY_ID);
  const beltIdx = catalog.findIndex((e) => e.id === CAPYPEDIA_BELT_PLANNER_ENTRY_ID);
  assert.ok(perfIdx >= 0 && beltIdx > perfIdx, 'Belt Planner guide should appear after Performance guide');
});

test('Belt Planner UX upgrades: Machine Trace Belts, Chain & Reset, Optimize clean + Tier Upgrade, and Surface/Spur cleanup', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // Build a clean straight Producer -> Belts -> Consumer line plus a dead-end spur hanging off the middle
  assert.equal(engine.placeMachine('wooden_chest', ox, oz, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 1, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 4, oz, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 5, oz, 1).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 6, oz, 0).ok, true);
  // Put an item on belt (ox+3, oz) to verify tier upgrade preserves belt items
  engine.getMachineAt(ox + 3, oz)!.beltItems.push({ uid: 901, item: 'iron_plate', progress: 0.4, lane: 0 });

  // Dead-end spur branching South off (ox+3, oz): empty 2-tile stub
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 1, 2).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 2, 2).ok, true);

  // 1. Machine-side Trace Belts from the Producer chest (without clicking a belt first)
  const infoBefore = engine.inspectTileAt(ox, oz);
  assert.equal(infoBefore?.machine?.canTraceBelts, true, 'Chest with inserter -> belt must offer Trace Belts');
  const traced = engine.traceBeltNetworkFromInspectedMachine();
  assert.ok(traced && traced.active, 'traceBeltNetworkFromInspectedMachine should activate 3D highlight');
  assert.ok(traced.counts.belts >= 3);
  const infoAfter = engine.inspectTileAt(ox, oz);
  assert.ok(infoAfter?.machine?.beltNetwork, 'Inspected machine should display traced beltNetwork summary');

  // 2. Optimize mode on an already clean straight line reports optimizeStatus === 'clean' & upgradeable belts
  engine.inspectTileAt(ox + 2, oz);
  engine.setBeltPlannerMode('optimize');
  const optSnap = engine.getBeltPlannerUiSnapshot();
  assert.equal(optSnap.optimizeStatus, 'clean', 'Clean belt network must show Optimal · 0 issues status');
  assert.equal(optSnap.upgradeTargetTier, 'fast_transport_belt');
  assert.ok(optSnap.upgradeableNetworkCount >= 3);

  // 3. One-click Network Tier Upgrade (Yellow -> Red) preserves belt items & inspectedKey across Undo/Redo
  const upRes = engine.upgradeActiveBeltNetworkTier('fast_transport_belt');
  assert.equal(upRes.ok, true);
  assert.ok(upRes.upgradedCount >= 3);
  assert.equal(engine.getMachineAt(ox + 2, oz)?.variantItemId, 'fast_transport_belt');
  assert.equal(engine.getMachineAt(ox + 3, oz)?.variantItemId, 'fast_transport_belt');
  assert.equal(
    engine.getActiveBeltNetworkHighlight().active,
    true,
    'Tier upgrade must keep inspected belt highlight active'
  );
  assert.equal(
    engine.getMachineAt(ox + 3, oz)?.beltItems.length,
    1,
    'Tier upgrade must preserve items riding on the upgraded belt'
  );
  const undoUp = engine.undoLastAction();
  assert.equal(undoUp.ok, true);
  assert.equal(engine.getMachineAt(ox + 2, oz)?.variantItemId, 'transport_belt');
  const redoUp = engine.redoLastAction();
  assert.equal(redoUp.ok, true);
  assert.equal(engine.getMachineAt(ox + 2, oz)?.variantItemId, 'fast_transport_belt');
  engine.undoLastAction();

  // 4. Dead-end Spur pruning + Surface scan: peels the 2-tile spur without touching the live trunk
  //    (even when the live trunk contains a wrong_direction belt scheduled for repair!)
  engine.setBeltPlannerMode('cleanup');
  engine.setBeltPlannerOptions({ pruneDeadEndSpurs: false });
  const surfNoSpurs = engine.analyzeBeltCleanupSurface();
  assert.equal(
    surfNoSpurs.findings.some((f) => f.gx === ox + 3 && f.gz === oz + 2),
    false,
    'Dead-end spur attached to live line should be untouched when pruneDeadEndSpurs is false'
  );
  engine.setBeltPlannerOptions({ pruneDeadEndSpurs: true });
  const surfWithSpurs = engine.activeBeltCleanupPreview!;
  assert.ok(
    surfWithSpurs.findings.some((f) => f.gx === ox + 3 && f.gz === oz + 1 && f.kind === 'unused_spur') &&
      surfWithSpurs.findings.some((f) => f.gx === ox + 3 && f.gz === oz + 2 && f.kind === 'unused_spur'),
    'Enabling pruneDeadEndSpurs should live-reanalyze and flag both dead-end spur tiles'
  );
  assert.equal(
    surfWithSpurs.findings.some((f) => f.gz === oz),
    false,
    'Live trunk belts between producer and consumer must NEVER be flagged as spurs'
  );
  const spurCommit = engine.commitBeltCleanupPreview();
  assert.equal(spurCommit.ok, true);
  assert.equal(spurCommit.removedCount, 2);
  assert.equal(engine.getMachineAt(ox + 3, oz + 2), undefined);
  assert.ok(engine.getMachineAt(ox + 3, oz), 'Live trunk belt remains intact');

  // Regression guard: a live trunk with a single wrong_direction belt + pruneDeadEndSpurs=true
  // must repair the broken belt and NEVER delete adjacent live trunk belts as unused_spur!
  assert.equal(engine.placeMachine('wooden_chest', ox, oz + 10, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 1, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 4, oz + 10, 3).ok, true); // wrong_direction!
  assert.equal(engine.placeMachine('transport_belt', ox + 5, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 6, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 7, oz + 10, 1).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 8, oz + 10, 0).ok, true);

  engine.setBeltPlannerOptions({ pruneDeadEndSpurs: true });
  const brokenTrunkPreview = engine.analyzeBeltCleanupInBox(ox + 1, oz + 9, ox + 7, oz + 11);
  const brokenTrunkByCoord = new Map(brokenTrunkPreview.findings.map((f) => [`${f.gx},${f.gz}`, f]));
  assert.equal(brokenTrunkByCoord.get(`${ox + 4},${oz + 10}`)?.kind, 'wrong_direction');
  assert.equal(
    brokenTrunkPreview.findings.some((f) => f.kind === 'unused_spur' || f.kind === 'unused_disconnected'),
    false,
    'Live trunk belts surrounding a wrong_direction repair must NEVER be pruned as spurs'
  );

  // 5. Route Chain mode & Reset Start
  engine.setBeltPlannerMode('route');
  engine.setBeltPlannerOptions({ chainMode: true, tierMode: 'transport_belt' });
  engine.setBeltPlannerStartAt(ox, oz + 6);
  const locked = engine.lockBeltPlannerEndAt(ox + 4, oz + 6);
  assert.ok(locked && locked.valid);
  const chainCommit = engine.commitBeltPlannerPreview();
  assert.equal(chainCommit.ok, true);
  assert.ok(
    engine.beltPlannerStartSnap &&
      engine.beltPlannerStartSnap.gx === ox + 4 &&
      engine.beltPlannerStartSnap.gz === oz + 6,
    'Chain mode must advance Start snap to the previous End tile after Apply'
  );
  engine.resetBeltPlannerStart();
  assert.equal(engine.beltPlannerStartSnap, null, 'Reset Start must clear the anchored Start tile');
});

test('Inspecting a building and tracing Belts highlights BOTH input and output belt networks together', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  // Input network (West): Producer chest -> inserter -> 3 ore belts -> input inserter -> Furnace (2x2 at ox+6, oz)
  assert.equal(engine.placeMachine('wooden_chest', ox, oz, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 1, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 4, oz, 1).ok, true);
  engine.getMachineAt(ox + 3, oz)!.beltItems.push({ uid: 1201, item: 'iron_ore', progress: 0.5, lane: 0 });
  assert.equal(engine.placeMachine('inserter', ox + 5, oz, 1).ok, true);

  // Stone Furnace (2x2 occupying ox+6..ox+7, oz..oz+1)
  assert.equal(engine.placeMachine('stone_furnace', ox + 6, oz, 0).ok, true);

  // Separate Output network (East): Furnace -> output inserter -> 3 plate belts -> consumer inserter -> chest
  assert.equal(engine.placeMachine('inserter', ox + 8, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 9, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 10, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 11, oz, 1).ok, true);
  engine.getMachineAt(ox + 10, oz)!.beltItems.push({ uid: 1202, item: 'iron_plate', progress: 0.5, lane: 0 });
  assert.equal(engine.placeMachine('inserter', ox + 12, oz, 1).ok, true);
  assert.equal(engine.placeMachine('wooden_chest', ox + 13, oz, 0).ok, true);

  // Inspect the Furnace and tap Belts
  const info = engine.inspectTileAt(ox + 6, oz);
  assert.equal(info.machine?.canTraceBelts, true);
  const hl = engine.traceBeltNetworkFromInspectedMachine();
  assert.ok(hl && hl.active);

  const coords = new Set(hl.beltTiles.map((t) => `${t.gx},${t.gz}`));
  // Both INPUT belts (ox+2..ox+4) AND OUTPUT belts (ox+9..ox+11) must be highlighted simultaneously!
  assert.equal(coords.has(`${ox + 2},${oz}`), true, 'Input belt network must be highlighted');
  assert.equal(coords.has(`${ox + 4},${oz}`), true, 'Input belt adjacent to inserter must be highlighted');
  assert.equal(coords.has(`${ox + 9},${oz}`), true, 'Output belt adjacent to inserter must be highlighted');
  assert.equal(coords.has(`${ox + 11},${oz}`), true, 'Output belt network must be highlighted');
  assert.equal(hl.counts.belts, 6, 'Should include all 3 input + 3 output belts');
  assert.ok(hl.detectedItems.includes('iron_ore') && hl.detectedItems.includes('iron_plate'));

  // Item filter pill isolates ONLY the selected input or output network (both connected and all_map)
  const onlyPlates = engine.setBeltNetworkFilterItem('iron_plate');
  const plateCoords = new Set(onlyPlates.beltTiles.map((t) => `${t.gx},${t.gz}`));
  assert.equal(plateCoords.has(`${ox + 10},${oz}`), true, 'Filtered output plate belt should stay highlighted');
  assert.equal(plateCoords.has(`${ox + 3},${oz}`), false, 'Unrelated input ore belt should be filtered out');
  assert.equal(plateCoords.has(`${ox + 4},${oz}`), false, 'Empty input seed must not leak into iron_plate filter');

  const allMapPlates = engine.setBeltNetworkScope('all_map');
  const allMapPlateCoords = new Set(allMapPlates.beltTiles.map((t) => `${t.gx},${t.gz}`));
  assert.equal(allMapPlateCoords.has(`${ox + 10},${oz}`), true);
  assert.equal(
    allMapPlateCoords.has(`${ox + 4},${oz}`),
    false,
    'Empty input seed must not leak into all_map iron_plate filter'
  );
  engine.setBeltNetworkScope('connected');

  // Clearing filter restores both input + output networks
  const allAgain = engine.setBeltNetworkFilterItem(null);
  assert.equal(allAgain.counts.belts, 6);

  // Upgrading traced belts and then Undoing/Redoing must keep the machine trace active (re-bound to new IDs)
  const upTraced = engine.upgradeActiveBeltNetworkTier('fast_transport_belt');
  assert.equal(upTraced.ok, true);
  assert.equal(engine.getActiveBeltNetworkHighlight().counts.belts, 6);
  assert.equal(engine.undoLastAction().ok, true);
  assert.equal(
    engine.getActiveBeltNetworkHighlight().counts.belts,
    6,
    'Undo after tier upgrade must preserve active machine-traced input & output highlight'
  );
  assert.equal(engine.redoLastAction().ok, true);
  assert.equal(
    engine.getActiveBeltNetworkHighlight().counts.belts,
    6,
    'Redo after tier upgrade must preserve active machine-traced input & output highlight'
  );

  // Tapping Belts a second time on the same machine toggles the trace off cleanly
  const toggledOff = engine.traceBeltNetworkFromInspectedMachine();
  assert.equal(toggledOff?.active, false, 'Second tap on Belts should toggle highlight off');
});

test('Unselected / Move mode (selectedTool = none) preserves inspected building & traced belt highlight and prevents belt reorient drags', async () => {
  const { resolveCapytorioCanvasPointerMode } = await import('../CapytorioStateGuard');
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine);

  assert.equal(engine.placeMachine('transport_belt', ox + 2, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 4, oz, 1).ok, true);
  assert.equal(engine.placeMachine('stone_furnace', ox + 5, oz, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', ox + 7, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 8, oz, 1).ok, true);

  engine.inspectTileAt(ox + 5, oz);
  const traced = engine.traceBeltNetworkFromInspectedMachine();
  assert.ok(traced && traced.active && traced.counts.belts === 3);

  // Switching to Unselected / Move mode ('none') resets pipette and preserves inspectedKey + traced belt highlight
  engine.inspectPipetteMode = true;
  assert.equal(engine.equipPlaceableTool('none', false), true);
  assert.equal(engine.selectedTool, 'none');
  assert.equal(engine.inspectPipetteMode, false);
  assert.equal(engine.inspectedKey, `${ox + 5},${oz}`, 'Entering Move mode must keep inspected building');
  assert.equal(
    engine.getActiveBeltNetworkHighlight().counts.belts,
    3,
    'Entering Move mode must preserve active input+output belt network highlight'
  );

  // Touch & mouse drags starting on a belt while Unselected / Move must always walk/pan (never reorient)
  assert.equal(
    resolveCapytorioCanvasPointerMode({
      pointerType: 'touch',
      button: 0,
      cameraMode: 'oblique',
      selectedTool: 'none',
      isSmartDragTool: false,
      isLinearBuildTool: false,
      isSurfaceTileTool: false,
      touchBuildDragEnabled: true,
      canStartBeltReorient: true,
      hasActiveRailPreview: false,
      hasDemolishableAtCursor: false,
      isUfoAirFlightActive: false,
      isDrivingVehicleOrTrain: false,
      mouselookEnabled: true,
    }),
    'joystick_move',
    'Unselected / Move touch drag over a belt must always move via joystick'
  );
});

test('PR 1.3: replaceExisting never demolishes adjacent parallel bus lanes (L-1)', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine, 16, 10);

  // Lane A (north, z=oz): two disconnected segments separated by a 1-tile gap at ox+2
  assert.equal(engine.placeMachine('transport_belt', ox, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 1, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  assert.equal(engine.placeMachine('transport_belt', ox + 4, oz, 1).ok, true);

  // Lane B (adjacent parallel bus lane, z=oz+1): continuous eastbound bus carrying copper_plate
  const laneBIds: number[] = [];
  for (let i = 0; i <= 4; i++) {
    assert.equal(engine.placeMachine('transport_belt', ox + i, oz + 1, 1).ok, true);
    const m = engine.getMachineAt(ox + i, oz + 1)!;
    m.beltItems.push({ uid: 500 + i, item: 'copper_plate', progress: 0.5, lane: 0 });
    laneBIds.push(m.id);
  }

  engine.setBeltPlannerMode('route');
  engine.setBeltPlannerOptions({ tierMode: 'transport_belt', replaceExisting: true });
  engine.setBeltPlannerStartAt(ox, oz);
  const preview = engine.lockBeltPlannerEndAt(ox + 4, oz);
  assert.ok(preview && preview.valid);

  for (const bid of laneBIds) {
    assert.equal(
      preview.removeMachineIds.includes(bid),
      false,
      `Adjacent parallel bus belt id=${bid} must NEVER be marked for removal by replaceExisting`
    );
  }
  const commit = engine.commitBeltPlannerPreview();
  assert.equal(commit.ok, true);
  for (let i = 0; i <= 4; i++) {
    assert.ok(engine.getMachineAt(ox + i, oz + 1), `Parallel bus tile (${ox + i},${oz + 1}) must survive intact`);
  }
});

test('PR 1.3: Belt planner never turns perpendicularly directly into an underground entrance (L-4, L-16)', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine, 18, 12);

  // Start at (ox+1, oz+1) heading South, turn East toward (ox+10, oz+4) across a furnace barrier at x=ox+5
  assert.equal(engine.placeMachine('stone_furnace', ox + 5, oz + 3, 0).ok, true);
  assert.equal(engine.placeMachine('stone_furnace', ox + 5, oz + 5, 0).ok, true);
  // Also place a parallel eastbound bus at z=oz+2 to exercise the 0.88 parallel-bus step cost (L-16)
  for (let i = 2; i <= 9; i++) {
    if (i === 5 || i === 6) continue;
    assert.equal(engine.placeMachine('transport_belt', ox + i, oz + 2, 1).ok, true);
  }

  const startSnap = resolveBeltEndpointSnap(
    engine as unknown as Parameters<typeof resolveBeltEndpointSnap>[0],
    ox + 4,
    oz + 1,
    'start'
  );
  const endSnap = resolveBeltEndpointSnap(
    engine as unknown as Parameters<typeof resolveBeltEndpointSnap>[0],
    ox + 9,
    oz + 4,
    'end',
    startSnap
  );
  const preview = planBeltRoute(
    engine as unknown as Parameters<typeof planBeltRoute>[0],
    startSnap,
    endSnap,
    { tierMode: 'transport_belt', allowTunnels: true, elbowBias: 'z' }
  );
  assert.equal(preview.valid, true);
  for (let i = 1; i < preview.pieces.length; i++) {
    const p = preview.pieces[i];
    if (p.isTunnel && p.tunnelRole === 'input') {
      const prev = preview.pieces[i - 1];
      assert.equal(
        prev.dir,
        p.dir,
        `Underground entrance at (${p.gx},${p.gz}) dir=${p.dir} must be approached straight, not turned from dir=${prev.dir}`
      );
    }
  }
});

test('PR 1.3: Belt analyzer matches engine connectivity for output-tunnel rear bulkheads, tunnels, and splitters (L-5)', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine, 18, 12);

  // Build paired eastbound tunnel: input at (ox+1, oz) -> output at (ox+4, oz)
  assert.equal(engine.placeMachine('underground_belt', ox + 1, oz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', ox + 4, oz, 1).ok, true);
  // Place surface belt directly behind the OUTPUT tunnel's closed rear bulkhead at (ox+3, oz) facing East
  assert.equal(engine.placeMachine('transport_belt', ox + 3, oz, 1).ok, true);
  const rearBelt = engine.getMachineAt(ox + 3, oz)!;
  const outTunnel = engine.getMachineAt(ox + 4, oz)!;
  assert.equal(engine.getTunnelRole(outTunnel), 'output');

  const hlRear = analyzeBeltNetwork(
    engine as unknown as Parameters<typeof analyzeBeltNetwork>[0],
    rearBelt,
    'connected',
    null
  );
  assert.equal(
    hlRear.beltMachineIds.includes(outTunnel.id),
    false,
    'Belt pointing into closed rear bulkhead of an output tunnel must NOT connect in analyzer'
  );

  // Output tunnel feeding into an opposing output tunnel / opposing belt must NOT connect
  assert.equal(engine.placeMachine('underground_belt', ox + 5, oz, 3).ok, true); // West-facing tunnel
  const oppTunnel = engine.getMachineAt(ox + 5, oz)!;
  const hlOut = analyzeBeltNetwork(
    engine as unknown as Parameters<typeof analyzeBeltNetwork>[0],
    outTunnel,
    'connected',
    null
  );
  assert.equal(
    hlOut.beltMachineIds.includes(oppTunnel.id),
    false,
    'Output tunnel must NOT connect head-on into an opposing tunnel'
  );

  // Splitter facing East at (ox+2, oz+4) (occupies (ox+2,oz+4) and (ox+2,oz+5); exits at ox+3,oz+4 and ox+3,oz+5)
  assert.equal(engine.placeMachine('splitter', ox + 2, oz + 4, 1).ok, true);
  // Opposing splitter facing West directly at its exit at (ox+3, oz+4)
  assert.equal(engine.placeMachine('splitter', ox + 3, oz + 4, 3).ok, true);
  const spA = engine.getMachineAt(ox + 2, oz + 4)!;
  const spB = engine.getMachineAt(ox + 3, oz + 4)!;
  const hlSp = analyzeBeltNetwork(
    engine as unknown as Parameters<typeof analyzeBeltNetwork>[0],
    spA,
    'connected',
    null
  );
  assert.equal(
    hlSp.beltMachineIds.includes(spB.id),
    false,
    'Splitter must NOT connect head-on into an opposing splitter exit'
  );
});

test('PR 1.3: Smart-drag respects isTunnelSpanSafe (L-7) and records undo for underground direction fixes (L-17)', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine, 18, 12);

  // Place an existing eastbound underground pair from (ox+4, oz) to (ox+7, oz)
  assert.equal(engine.placeMachine('underground_belt', ox + 4, oz, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', ox + 7, oz, 1).ok, true);
  const existingIn = engine.getMachineAt(ox + 4, oz)!;
  const existingOut = engine.getMachineAt(ox + 7, oz)!;
  assert.equal(engine.getTunnelPartner(existingIn)?.id, existingOut.id);

  // Start a smart belt drag at (ox+2, oz) -> (ox+3, oz) -> jump over (ox+4, oz) to (ox+5, oz)
  // Because (ox+4, oz) is a collinear same-tier same-direction tunnel, smart-drag auto-jump MUST NOT interleave!
  engine.selectedDir = 1;
  const beltSession = engine.createSmartBeltDragSession('transport_belt', ox + 2, oz);
  engine.stepSmartBeltDrag(beltSession, ox + 3, oz);
  engine.stepSmartBeltDrag(beltSession, ox + 5, oz);
  assert.notEqual(
    engine.getMachineAt(ox + 3, oz)?.type,
    'tunnel',
    'Smart-drag auto-jump must not place an interleaving collinear underground belt over an existing pair'
  );
  assert.equal(
    engine.getTunnelPartner(existingIn)?.id,
    existingOut.id,
    'Existing underground pair must stay intact after blocked smart-drag auto-jump'
  );

  // L-17: Underground belt drag direction alignment records undo history cleanly
  const ugSession = engine.createSmartUndergroundBeltDragSession('underground_belt', ox + 2, oz + 4)!;
  engine.selectedDir = 0; // North initially, drag East -> aligns to dir=1
  const stepRes = engine.stepSmartUndergroundBeltDrag(ugSession, ox + 5, oz + 4);
  assert.equal(stepRes.changed, true);
  const placedEntry = engine.getMachineAt(ox + 2, oz + 4);
  const placedExit = engine.getMachineAt(ox + 5, oz + 4);
  assert.ok(placedEntry && placedEntry.type === 'tunnel' && placedEntry.dir === 1);
  assert.ok(placedExit && placedExit.type === 'tunnel' && placedExit.dir === 1);

  // Undo should cleanly revert actions without leaving orphaned aligned tunnels
  let safety = 0;
  while (engine.getMachineAt(ox + 2, oz + 4) && safety++ < 10) {
    const u = engine.undoLastAction();
    if (!u.ok) break;
  }
  assert.equal(engine.getMachineAt(ox + 2, oz + 4), undefined, 'Undo must cleanly revert underground smart-drag');
});

test('PR 2.2 (L-11): previewBeltPlannerEndAt memoizes identical hover inputs and invalidates on move/topology/options/pocket changes', () => {
  const engine = createCleanEngine();
  const { ox, oz } = findDryOrigin(engine, 20, 14);
  engine.freeBuildMode = false;
  engine.addPocketItem('transport_belt', 50);
  engine.addPocketItem('underground_belt', 20);
  engine.addPocketItem('wooden_chest', 5);

  engine.setBeltPlannerMode('route');
  assert.ok(engine.setBeltPlannerStartAt(ox + 1, oz + 2));

  // 1. Identical hover queries return the exact cached preview reference (zero A* re-run)
  const p1 = engine.previewBeltPlannerEndAt(ox + 9, oz + 2);
  const p2 = engine.previewBeltPlannerEndAt(ox + 9, oz + 2);
  assert.ok(p1, 'Expected a valid belt planner route preview');
  assert.strictEqual(p1, p2, 'Repeated hover on identical tile/state must return cached preview object');

  // 2. Cursor move invalidates cache and reuses module-scoped scratch buffers cleanly
  const p3 = engine.previewBeltPlannerEndAt(ox + 9, oz + 5);
  assert.ok(p3);
  assert.notStrictEqual(p3, p1, 'Moving cursor to a new tile must compute a fresh preview');
  const p3Cached = engine.previewBeltPlannerEndAt(ox + 9, oz + 5);
  assert.strictEqual(p3, p3Cached, 'Second hover on new tile must hit cache');

  // 3. Topology revision bump (placing an obstacle machine) invalidates preview cache
  assert.equal(engine.placeMachine('wooden_chest', ox + 5, oz + 5, 0).ok, true);
  const pAfterObstacle = engine.previewBeltPlannerEndAt(ox + 9, oz + 5);
  assert.ok(pAfterObstacle);
  assert.notStrictEqual(pAfterObstacle, p3, 'Topology change must invalidate belt planner hover cache');

  // 4. Planner option toggle (ghost mode) invalidates cache
  engine.setBeltPlannerOptions({ ghostMode: true });
  const pAfterGhost = engine.previewBeltPlannerEndAt(ox + 9, oz + 5);
  assert.ok(pAfterGhost);
  assert.notStrictEqual(pAfterGhost, pAfterObstacle, 'Planner option change must invalidate hover cache');

  // 5. Pocket belt inventory count change invalidates cache (affects ghost vs buildable cost)
  const haveBelts = engine.getPocketItemCount('transport_belt');
  if (haveBelts > 0) engine.consumePocketItem('transport_belt', haveBelts);
  const pAfterPocket = engine.previewBeltPlannerEndAt(ox + 9, oz + 5);
  assert.ok(pAfterPocket);
  assert.notStrictEqual(pAfterPocket, pAfterGhost, 'Belt inventory change must invalidate hover cache');

  // 6. Review regression: preview(A) -> lock(B) -> preview(A, allowWhileLocked=true) keeps beltPlannerEndSnap synced with A
  const tileAx = ox + 8;
  const tileAz = oz + 3;
  const tileBx = ox + 10;
  const tileBz = oz + 6;
  const prevA = engine.previewBeltPlannerEndAt(tileAx, tileAz);
  assert.ok(prevA);
  const lockedB = engine.lockBeltPlannerEndAt(tileBx, tileBz);
  assert.ok(lockedB);
  assert.equal(engine.beltPlannerEndSnap?.gx, tileBx);
  assert.equal(engine.beltPlannerEndSnap?.gz, tileBz);
  const prevAAgain = engine.previewBeltPlannerEndAt(tileAx, tileAz, undefined, true);
  assert.ok(prevAAgain);
  assert.equal(
    engine.beltPlannerEndSnap?.gx,
    tileAx,
    'beltPlannerEndSnap must stay synced with tile A after re-previewing over locked tile B'
  );
  assert.equal(
    engine.beltPlannerEndSnap?.gz,
    tileAz,
    'beltPlannerEndSnap.gz must stay synced with tile A after re-previewing over locked tile B'
  );
});

test('PR 3.1: CapytorioMinHeap primitives (NumericMinHeap, IndexedMinHeap, ObjectMinHeap) preserve min-order, grow, decrease-key & reset cleanly', () => {
  // 1. NumericMinHeap: growth past initial capacity + min-order + reset reuse
  const numHeap = new NumericMinHeap(16);
  for (let i = 40; i >= 1; i--) {
    numHeap.push(i * 10, (i * 17) % 41);
  }
  assert.equal(numHeap.size, 40);
  let prevScore = -Infinity;
  let poppedCount = 0;
  while (numHeap.size > 0) {
    const id = numHeap.pop();
    const score = ((id / 10) * 17) % 41;
    assert.ok(score >= prevScore, 'NumericMinHeap must pop in non-decreasing score order');
    prevScore = score;
    poppedCount++;
  }
  assert.equal(poppedCount, 40);
  assert.equal(numHeap.pop(), -1);
  numHeap.push(99, 5);
  numHeap.reset();
  assert.equal(numHeap.size, 0);
  assert.equal(numHeap.pop(), -1);

  // 2. IndexedMinHeap: in-place O(log n) decreaseKey + pushOrDecrease + reset
  const scores = new Float32Array(32);
  const idxHeap = new IndexedMinHeap(32, scores);
  scores[3] = 20;
  scores[7] = 15;
  scores[11] = 25;
  scores[2] = 10;
  idxHeap.push(3);
  idxHeap.push(7);
  idxHeap.push(11);
  idxHeap.push(2);
  // Decrease cell 11 from 25 -> 1 so it must surface to root immediately
  idxHeap.pushOrDecrease(11, true, 1);
  assert.equal(idxHeap.pop(), 11);
  assert.equal(idxHeap.pop(), 2);
  idxHeap.decreaseKey(3, 5);
  assert.equal(idxHeap.pop(), 3);
  assert.equal(idxHeap.pop(), 7);
  assert.equal(idxHeap.pop(), -1);

  // 3. ObjectMinHeap: dynamic growth + min-order + reset reuse
  const objHeap = new ObjectMinHeap<{ id: number; f: number }>(16);
  for (let i = 0; i < 35; i++) {
    const f = ((i * 29) % 35) + 0.5;
    objHeap.push({ id: i, f }, f);
  }
  let prevObjF = -Infinity;
  while (objHeap.size > 0) {
    const top = objHeap.pop()!;
    assert.ok(top.f >= prevObjF, 'ObjectMinHeap must pop in non-decreasing score order');
    prevObjF = top.f;
  }
  assert.equal(objHeap.pop(), undefined);
  objHeap.push({ id: 1, f: 2 }, 2);
  objHeap.reset();
  assert.equal(objHeap.size, 0);
  assert.equal(objHeap.pop(), undefined);
});

test('PR 3.1 (L-20): CapytorioBeltTiers provides canonical tier specs, underground spans, and variant fallbacks', () => {
  assert.equal(CAPYTORIO_BELT_TIER_SPECS.length, 4);
  assert.equal(getBeltTierSpecById('unknown_item'), null);
  assert.equal(resolveBeltTierSpecById(undefined).beltToolId, 'transport_belt');
  assert.equal(getBeltTierSpecByIndex(-5).tierIndex, 0);
  assert.equal(getBeltTierSpecByIndex(99).tierIndex, 3);

  assert.equal(getBeltTierIndex('transport_belt'), 0);
  assert.equal(getBeltTierIndex('fast_underground_belt'), 1);
  assert.equal(getBeltTierIndex('express_splitter'), 2);
  assert.equal(getBeltTierIndex('turbo_transport_belt'), 3);

  assert.equal(getBeltTierMaxCenterSpan('underground_belt'), 5);
  assert.equal(getBeltTierMaxCenterSpan('fast_transport_belt'), 7);
  assert.equal(getBeltTierMaxCenterSpan('express_underground_belt'), 9);
  assert.equal(getBeltTierMaxCenterSpan('turbo_splitter'), 11);
  assert.equal(getBeltTierMaxCenterSpan(undefined), 5);

  assert.equal(resolveUndergroundVariantItemId(undefined), 'underground_belt');
  assert.equal(resolveUndergroundVariantItemId('fast_transport_belt'), 'fast_underground_belt');
  assert.equal(resolveUndergroundVariantItemId('turbo_underground_belt'), 'turbo_underground_belt');

  assert.equal(resolveTransportMachineToolId({ type: 'belt' }), 'transport_belt');
  assert.equal(resolveTransportMachineToolId({ type: 'tunnel' }), 'underground_belt');
  assert.equal(resolveTransportMachineToolId({ type: 'splitter' }), 'splitter');
  assert.equal(
    resolveTransportMachineToolId({ type: 'tunnel', variantItemId: 'express_underground_belt' }),
    'express_underground_belt'
  );

  assert.equal(mapTransportMachineToTierTool('tunnel', 'fast_transport_belt'), 'fast_underground_belt');
  assert.equal(mapTransportMachineToTierTool('splitter', 'turbo_transport_belt'), 'turbo_splitter');
  assert.equal(mapTransportMachineToTierTool('belt', 'express_transport_belt'), 'express_transport_belt');
});

test('Smart belt drag never converts a curved corner belt into a sideloaded underground entrance', () => {
  const engine = createCleanEngine();
  engine.freeBuildMode = true;
  const { ox, oz } = findDryOrigin(engine);

  // Place a 1x1 chest obstacle directly East of the L-turn corner at (ox+1, oz+2)
  assert.equal(engine.placeMachine('wooden_chest', ox + 2, oz + 2, 0).ok, true);

  // Drag SOUTH from (ox+1, oz) -> (ox+1, oz+2), then turn EAST across the obstacle to (ox+3, oz+2)
  engine.selectedDir = 2;
  const session = engine.createSmartBeltDragSession('transport_belt', ox + 1, oz, true);
  assert.ok(session, 'Smart belt drag session must initialize');
  engine.stepSmartBeltDrag(session!, ox + 1, oz + 1);
  engine.stepSmartBeltDrag(session!, ox + 1, oz + 2);
  engine.stepSmartBeltDrag(session!, ox + 3, oz + 2);

  // Corner tile (ox+1, oz+2) receives a perpendicular South-facing belt from (ox+1, oz+1),
  // so it MUST remain a plain surface belt — never converted into a sideloaded East tunnel entrance!
  const cornerM = engine.getMachineAt(ox + 1, oz + 2);
  assert.ok(cornerM, 'Corner tile must have a belt');
  assert.notEqual(
    cornerM!.type,
    'tunnel',
    'Smart belt drag must NEVER convert a corner belt with a perpendicular feeder into an underground tunnel entrance'
  );
});





