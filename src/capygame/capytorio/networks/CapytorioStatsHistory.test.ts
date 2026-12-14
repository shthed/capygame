import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CapytorioStatsHistory,
  ELECTRIC_CONSUMER_CATEGORIES,
  ELECTRIC_PRODUCER_CATEGORIES,
  STATS_RING_BUCKETS,
  STATS_WINDOW_IDS,
  createElectricTelemetryScratch,
} from './CapytorioStatsHistory';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../sim/CapytorioUniverseManager';
import {
  expandExternalSearchTerms,
  matchesExpandedSearchTerms,
} from '../core/CapytorioExternalIdCodec';

test('1. CapytorioStatsHistory samples 5s, 1m, 10m, 1h ring buffers with exact MW, MJ, items/min, and fluids/min math & wraparound', () => {
  const history = new CapytorioStatsHistory();
  const scratch = createElectricTelemetryScratch();

  scratch.totalProductionMw = 12.5;
  scratch.totalConsumptionMw = 10.0;
  scratch.totalMaxCapacityMw = 20.0;
  scratch.accumulatorChargeMj = 4.5;
  scratch.accumulatorCapacityMj = 10.0;
  scratch.satisfaction01 = 1.0;
  scratch.producerMw[0] = 6.0; // solar
  scratch.producerMw[1] = 4.0; // steam_engine
  scratch.producerMw[4] = 2.5; // landing_pad
  scratch.consumerMw[0] = 3.0; // drill
  scratch.consumerMw[1] = 5.0; // assembler
  scratch.consumerMw[3] = 2.0; // beeport

  // Advance 70 seconds in 1/60s ticks (4200 ticks), producing 2 iron_plate/s and 120 water/s
  const dt = 1 / 60;
  for (let tick = 0; tick < 70 * 60; tick++) {
    if (tick % 30 === 0) {
      history.recordItemProduced('iron_plate', 1); // 2/s = 120/min
      history.recordItemConsumed('iron_ore', 1); // 2/s = 120/min
    }
    history.recordFluidProduced('water', 2); // 120/s = 7200/min
    history.recordFluidConsumed('steam', 1); // 60/s = 3600/min
    history.stepTick(dt, scratch);
  }

  // All 4 windows exist and obey 60-bucket ring cap
  for (const winId of STATS_WINDOW_IDS) {
    const snap = history.getSnapshot(winId);
    assert.equal(snap.windowId, winId);
    assert.ok(snap.sampleCount <= STATS_RING_BUCKETS);
    assert.equal(snap.electric.producers.length, ELECTRIC_PRODUCER_CATEGORIES.length);
    assert.equal(snap.electric.consumers.length, ELECTRIC_CONSUMER_CATEGORIES.length);
  }

  // 1m window wrapped cleanly at 60 buckets after 70 seconds
  const snap1m = history.getSnapshot('1m');
  assert.equal(snap1m.sampleCount, 60);
  assert.ok(Math.abs(snap1m.electric.currentProductionMw - 12.5) < 1e-4);
  assert.ok(Math.abs(snap1m.electric.currentConsumptionMw - 10.0) < 1e-4);
  assert.ok(Math.abs(snap1m.electric.currentAccumulatorMj - 4.5) < 1e-4);
  assert.ok(Math.abs(snap1m.electric.productionMw[59] - 12.5) < 1e-3);
  assert.ok(Math.abs(snap1m.electric.consumptionMw[59] - 10.0) < 1e-3);
  assert.ok(Math.abs(snap1m.electric.accumulatorMj[59] - 4.5) < 1e-3);

  // Per-building-type averages match exact MW values
  const solarCat = snap1m.electric.producers.find((p) => p.id === 'solar')!;
  const asmCat = snap1m.electric.consumers.find((c) => c.id === 'assembler')!;
  assert.ok(Math.abs(solarCat.avgMw - 6.0) < 1e-3);
  assert.ok(Math.abs(asmCat.avgMw - 5.0) < 1e-3);

  // Exact items/min and fluids/min rates
  const ironPlate = snap1m.items.find((s) => s.id === 'iron_plate')!;
  const ironOre = snap1m.items.find((s) => s.id === 'iron_ore')!;
  const water = snap1m.fluids.find((s) => s.id === 'water')!;
  const steam = snap1m.fluids.find((s) => s.id === 'steam')!;
  assert.ok(ironPlate && Math.abs(ironPlate.avgProducedPerMin - 120) < 1.5);
  assert.ok(ironOre && Math.abs(ironOre.avgConsumedPerMin - 120) < 1.5);
  assert.ok(water && Math.abs(water.avgProducedPerMin - 7200) < 15);
  assert.ok(steam && Math.abs(steam.avgConsumedPerMin - 3600) < 10);

  // 10m window should have 7 filled 10s buckets; 1h window should have 1 filled 60s bucket
  assert.equal(history.getSnapshot('10m').sampleCount, 7);
  assert.equal(history.getSnapshot('1h').sampleCount, 1);

  // Chronological wraparound test: change MW to 25.0 for 5 more seconds -> tail of 5s window is 25.0
  scratch.totalProductionMw = 25.0;
  for (let tick = 0; tick < 5 * 60; tick++) {
    history.stepTick(dt, scratch);
  }
  const snap5s = history.getSnapshot('5s');
  assert.equal(snap5s.sampleCount, 60);
  assert.ok(Math.abs(snap5s.electric.productionMw[59] - 25.0) < 1e-3);
  assert.ok(Math.abs(snap5s.electric.productionMw[0] - 25.0) < 1e-3);

  // Steady-state series count never grows when re-recording existing IDs
  const observedBefore = history.getObservedSeriesCount();
  for (let i = 0; i < 600; i++) {
    history.recordItemProduced('iron_plate', 1);
    history.recordFluidProduced('water', 1);
    history.stepTick(dt, scratch);
  }
  assert.equal(history.getObservedSeriesCount(), observedBefore);

  // Reset clears all ring buffers cleanly
  history.reset();
  assert.equal(history.getObservedSeriesCount(), 0);
  assert.equal(history.getSnapshot('1m').sampleCount, 0);
});

test('2. CapytorioFactoryEngine records live electric category breakdown, crafting/smelting items, and fluid production/consumption', () => {
  const engine = new CapytorioFactoryEngine(null);
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  // Build powered electric machinery cleanly spaced apart
  const pole = engine.placeMachine('small_electric_pole', 4, 2, 0).machine!;
  const solar = engine.placeMachine('solar_panel', 6, 0, 0).machine!;
  const acc = engine.placeMachine('accumulator', 6, 4, 0).machine!;
  const pole2 = engine.placeMachine('small_electric_pole', 9, 3, 0).machine!;
  const asm = engine.placeMachine('assembling_machine_2', 10, 0, 0).machine!;
  const furnace = engine.placeMachine('electric_furnace', 10, 4, 0).machine!;
  assert.ok(pole && solar && acc && asm && furnace && pole2);

  // Also test boiler water -> steam fluid telemetry end-to-end
  const wPipe = engine.placeMachine('pipe', 14, 1, 0).machine!;
  const boiler = engine.placeMachine('boiler', 15, 0, 0).machine!;
  assert.ok(wPipe && boiler);
  boiler.inputBuffer.coal = 10;

  engine.setAssemblerRecipeAt(10, 0, 'iron_gear_wheel');
  asm.inputBuffer.iron_plate = 40;
  furnace.inputBuffer.iron_ore = 40;
  engine.ensureFluidNetworkSynced();
  const waterSegId = engine.fluidNetwork.getPrimarySegmentIdForMachine(wPipe.id);

  // Step 4 seconds of simulation
  for (let i = 0; i < 240; i++) {
    if (i % 6 === 0) {
      engine.fluidNetwork.pushFluidToSegment(waterSegId, 'water', 20, 15);
    }
    engine.step(1 / 60);
  }

  const snap5s = engine.getStatsHistorySnapshot('5s');
  assert.ok(snap5s.sampleCount >= 40, '5s ring buffer should fill during 4s sim');
  assert.ok(snap5s.electric.currentProductionMw > 0, 'Electric production MW must be recorded');
  assert.ok(snap5s.electric.currentConsumptionMw > 0, 'Electric consumption MW must be recorded');
  assert.ok(snap5s.electric.currentAccumulatorCapacityMj > 0, 'Accumulator capacity must be tracked');

  const asmCategory = snap5s.electric.consumers.find((c) => c.id === 'assembler')!;
  assert.ok(asmCategory.avgMw > 0, 'Assembler & Furnace consumption category must report >0 MW');

  const gearSeries = snap5s.items.find((s) => s.id === 'iron_gear_wheel');
  const plateSeries = snap5s.items.find((s) => s.id === 'iron_plate');
  const oreSeries = snap5s.items.find((s) => s.id === 'iron_ore');
  assert.ok(gearSeries && gearSeries.totalProduced > 0, 'Assembler must record iron_gear_wheel production');
  assert.ok(plateSeries && plateSeries.totalProduced > 0, 'Electric furnace must record iron_plate production');
  assert.ok(plateSeries && plateSeries.totalConsumed > 0, 'Assembler must record iron_plate consumption');
  assert.ok(oreSeries && oreSeries.totalConsumed > 0, 'Electric furnace must record iron_ore consumption');

  const waterSeries = snap5s.fluids.find((s) => s.id === 'water');
  const steamSeries = snap5s.fluids.find((s) => s.id === 'steam');
  assert.ok(waterSeries && waterSeries.totalConsumed > 0, 'Boiler must record water fluid consumption');
  assert.ok(steamSeries && steamSeries.totalProduced > 0, 'Boiler must record steam fluid production');

  // Verify session-transient telemetry does not bloat CapytorioSaveEnvelope v1
  const serialized = JSON.stringify(engine.serialize());
  assert.equal(serialized.includes('statsHistory'), false, 'Transient telemetry must not be written into saves');
});

test('3. Multi-surface isolation in CapytorioUniverseManager, ExternalIdCodec alias search & UI/Hotkey wiring', () => {
  const capysEngine = new CapytorioFactoryEngine(null);
  const lavaEngine = new CapytorioFactoryEngine(null);
  lavaEngine.surfaceId = 'lava_world';
  const universe = new CapytorioUniverseManager(capysEngine, 'capys_world');
  universe.registerSurface('lava_world', lavaEngine, false);
  assert.ok(capysEngine && lavaEngine);

  capysEngine.statsHistory.recordItemProduced('electronic_circuit', 30);
  lavaEngine.statsHistory.recordFluidProduced('lava', 600);

  const capysSnap = universe.getSurfaceStatsHistorySnapshot('capys_world', '1m')!;
  const lavaSnap = universe.getSurfaceStatsHistorySnapshot('lava_world', '1m')!;
  assert.ok(capysSnap.items.some((s) => s.id === 'electronic_circuit'));
  assert.equal(capysSnap.fluids.some((s) => s.id === 'lava'), false);
  assert.ok(lavaSnap.fluids.some((s) => s.id === 'lava'));
  assert.equal(lavaSnap.items.some((s) => s.id === 'electronic_circuit'), false);

  // ExternalIdCodec alias matching works for graphs search queries
  // lore-guard:allow-interop-fixture:start
  assert.equal(
    matchesExpandedSearchTerms('Beeports beeport logistics bee charging', expandExternalSearchTerms('roboport')),
    true
  );
  assert.equal(
    matchesExpandedSearchTerms('Electronic circuit electronic_circuit', expandExternalSearchTerms('electronic-circuit')),
    true
  );
  // lore-guard:allow-interop-fixture:end

  // Verify UI modal, clickable HUD MW satisfaction bar, scroll isolation, and [P]/Shift+Space hotkeys
  const root = process.cwd();
  const graphsSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioGraphsModal.tsx'),
    'utf8'
  );
  const hudSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/capytorio/ui/CapytorioHud.tsx'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.resolve(root, 'src/capygame/components/CapyGameView.tsx'),
    'utf8'
  );
  assert.ok(graphsSrc.includes('data-testid="capytorio-graphs-modal"'));
  assert.ok(graphsSrc.includes('onWheel={(e) => e.stopPropagation()}'));
  assert.ok(graphsSrc.includes('overscroll-contain touch-pan-y'));
  assert.ok(graphsSrc.includes('expandExternalSearchTerms'));
  assert.equal(hudSrc.includes('data-testid="capytorio-hud-power-bar"'), false);
  assert.ok(hudSrc.includes('LazyCapytorioGraphsModal'));
  assert.ok(viewSrc.includes('handleToggleCapytorioGraphs()'));
  assert.ok(viewSrc.includes("e.code === 'Space'"));
});

test('4. Space Platform conductive-hull electric telemetry and hydrate() session reset', () => {
  const platform = new CapytorioFactoryEngine(null);
  platform.resetToBlankStarterField();
  platform.surfaceId = 'space_platform_1';
  platform.freeBuildMode = true;

  // Space Platform uses conductive hull (no electric poles needed)
  const solar = platform.placeMachine('solar_panel', 5, 0, 0).machine!;
  const asm = platform.placeMachine('assembling_machine_2', 9, 0, 0).machine!;
  assert.ok(solar && asm);
  platform.setAssemblerRecipeAt(9, 0, 'iron_gear_wheel');
  asm.inputBuffer.iron_plate = 20;

  for (let i = 0; i < 60; i++) {
    platform.step(1 / 60);
  }

  const platSnap = platform.getStatsHistorySnapshot('5s');
  assert.ok(platSnap.sampleCount >= 8, 'Space Platform should populate 5s ring buffer');
  assert.ok(platSnap.electric.currentProductionMw > 0, 'Space Platform solar production MW must be recorded');
  assert.ok(platSnap.electric.currentConsumptionMw > 0, 'Space Platform assembler demand MW must be recorded');
  assert.ok(
    (platSnap.electric.producers.find((p) => p.id === 'solar')?.avgMw ?? 0) > 0,
    'Space Platform solar producer category must be >0 MW'
  );
  assert.ok(
    (platSnap.electric.consumers.find((c) => c.id === 'assembler')?.avgMw ?? 0) > 0,
    'Space Platform assembler consumer category must be >0 MW'
  );

  // Loading a save via hydrate() must reset prior-session statsHistory so graphs never leak across saves
  const saved = platform.serialize();
  platform.statsHistory.recordItemProduced('copper_plate', 50);
  assert.ok(platform.getStatsHistorySnapshot('5s').items.some((s) => s.id === 'copper_plate'));
  platform.hydrate(saved);
  const afterHydrate = platform.getStatsHistorySnapshot('5s');
  assert.equal(afterHydrate.sampleCount, 0, 'hydrate() must reset statsHistory ring buffers');
  assert.equal(afterHydrate.items.length, 0, 'hydrate() must clear prior-session item series');
});

