import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  canMachineCraftRecipe,
  doesCapytorioMachineRequireElectricPower,
  ensureCapytorioCatalogLoaded,
  getCapytorioMachineBasePowerDemandMw,
  RECIPE_BY_ID,
  TECH_BY_ID,
} from '../../core/CapytorioData';
import { MAX_CAPYTORIO_UNDO_HISTORY } from '../../core/CapytorioSimConstants';
import { createCapytorioMapPreset } from '../../core/CapytorioMapExchangeCodec';
import {
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrainDetail,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from '../../sim/CapytorioSurfaceState';
import { CapytorioLavaWorldKernel } from '../../planets/lava/CapytorioLavaWorldKernel';
import { CapytorioZappyWorldKernel } from '../../planets/zappy/CapytorioZappyWorldKernel';
import { CapytorioTriggerTechs } from '../../core/CapytorioTriggerTechs';
import { CapytorioSausageDogSystem } from '../../dogs/CapytorioSausageDogSystem';
import { CAPYTORIO_TUTORIALS } from '../../../engine/TutorialCatalog';
import { CapytorioTutorialDirectorBar } from '../../ui/CapytorioTutorialDirectorBar';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import type {
  CapytorioPlanetAutopilotTutorialKind,
  PlanetTutorialHost,
  StarterTutorialHost,
  StarterTutorialPlanetTelemetry,
} from '../CapytorioTutorialRunnerCore';
import {
  CapytorioPlanetTutorialBase,
  type PlanetTutorialStepAction,
} from './CapytorioPlanetTutorialBase';
import { CapytorioLavaTutorialRunner } from './lava/CapytorioLavaTutorialRunner';
import { LAVA_WORLD_REQUIRED_TECHS } from './lava/CapytorioLavaTutorialPlanner';
import { CapytorioZappyTutorialRunner } from './zappy/CapytorioZappyTutorialRunner';
import { ZAPPY_WORLD_REQUIRED_TECHS } from './zappy/CapytorioZappyTutorialPlanner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

export function createHeadlessStarterHost(): StarterTutorialHost {
  const hero = { x: 0, z: 0 };
  return {
    getHeroLocalPos: () => ({ x: hero.x, z: hero.z }),
  };
}

export function createLavaEngine(seed: number): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioLavaWorldKernel;
  planetHost: PlanetTutorialHost;
} {
  const cfg = createCapytorioMapPreset('default', seed);
  setActiveCapytorioMapGen(cfg, 'lava_world');
  setActiveCapytorioPlanet('lava_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'lava_world',
    preserveActiveMapGen: true,
  });
  engine.surfaceId = 'lava_world';
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.lava_world };
  engine.peacefulSausageDogs = true;
  engine.freeBuildMode = false;
  engine.ufoDockedOnLandingPad = false;
  for (const tid of TECH_BY_ID.keys()) engine.unlockedTechs.add(tid);
  const kernel = new CapytorioLavaWorldKernel();
  engine.attachVulcanusModule(kernel);
  const planetHost: PlanetTutorialHost = {
    planetId: 'lava_world',
    getActivePlanetId: () => 'lava_world',
    placeOverlayTile: (gx, gz, tileId) =>
      engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok,
  };
  return { engine, kernel, planetHost };
}

export function createZappyEngine(seed: number): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioZappyWorldKernel;
  planetHost: PlanetTutorialHost;
} {
  const cfg = createCapytorioMapPreset('default', seed);
  setActiveCapytorioMapGen(cfg, 'zappy_world');
  setActiveCapytorioPlanet('zappy_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'zappy_world',
    preserveActiveMapGen: true,
  });
  engine.surfaceId = 'zappy_world';
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.zappy_world };
  engine.freeBuildMode = false;
  engine.ufoDockedOnLandingPad = false;
  for (const tid of TECH_BY_ID.keys()) engine.unlockedTechs.add(tid);
  const kernel = new CapytorioZappyWorldKernel();
  engine.attachFulgoraModule(kernel);
  // Start right at lightning storm onset so accumulators charge immediately for live verification
  kernel.setStormTimeSec(90);
  const planetHost: PlanetTutorialHost = {
    planetId: 'zappy_world',
    getActivePlanetId: () => 'zappy_world',
    isTileLightningProtected: (gx, gz) => kernel.isTileLightningProtected(engine, gx, gz),
    getStormPhase: () => {
      const tel = kernel.getTelemetry();
      return {
        stormActive: tel.stormActive,
        stormTimeSec: tel.stormTimeSec,
        totalEnergyHarvestedMj: tel.totalEnergyHarvestedMj,
      };
    },
  };
  return { engine, kernel, planetHost };
}

export function countOutputItem(engine: CapytorioFactoryEngine, itemId: string): number {
  let total = 0;
  for (const m of engine.getMachineListReadonly()) {
    total += m.outputBuffer[itemId] ?? 0;
    if (m.holdingItem === itemId) {
      total += 1;
    }
  }
  return total;
}

export function assertNoSolidOreOverlap(
  engine: CapytorioFactoryEngine,
  label: string,
  allowCollectionBelts = false
): void {
  for (const m of engine.getMachineListReadonly()) {
    if (m.type === 'drill') continue;
    if (allowCollectionBelts && (m.type === 'belt' || m.type === 'tunnel')) continue;
    const fp = engine.getMachineFootprint(m);
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        const res = sampleCapytorioBaseResource(m.gx + dx, m.gz + dz);
        assert.equal(
          Boolean(res && res.initialAmount > 0 && !isCapytorioPlanetaryFluidVent(res.resource)),
          false,
          `${label}: non-miner ${m.variantItemId} at (${m.gx},${m.gz}) overlapped solid ore ${res?.resource}`
        );
      }
    }
  }
}

export function assertZeroDryOnLiquid(
  engine: CapytorioFactoryEngine,
  label: string,
  liquidSet: ReadonlySet<string>
): void {
  for (const m of engine.getMachineListReadonly()) {
    const fp = engine.getMachineFootprint(m);
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        const ov = engine.getTileOverlayAt(m.gx + dx, m.gz + dz);
        if (ov !== null) continue;
        const det = sampleCapytorioTerrainDetail(m.gx + dx, m.gz + dz);
        const onLiquid =
          det.isWater ||
          isCapytorioWaterTerrain(det.type) ||
          (det.factorioTileName ? liquidSet.has(det.factorioTileName) : false) ||
          (det.liquidKind ? liquidSet.has(det.liquidKind) : false) ||
          liquidSet.has(det.type);
        assert.equal(
          onLiquid,
          false,
          `${label}: building ${m.variantItemId} at (${m.gx},${m.gz}) placed on liquid ${det.factorioTileName ?? det.type}`
        );
      }
    }
  }
}

export function assertZeroFluidMixing(
  engine: CapytorioFactoryEngine,
  expectedFluids: readonly string[],
  label: string
): void {
  engine.ensureFluidNetworkSynced();
  const fluidToSegments = new Map<string, Set<number>>();
  const segmentToFluids = new Map<number, Set<string>>();
  const checkedSegIds = new Set<number>();

  for (const m of engine.getMachineListReadonly()) {
    const snaps = engine.fluidNetwork.getMachineFluidSnapshots(m.id);
    for (let bi = 0; bi < snaps.length; bi++) {
      const box = snaps[bi];
      const seg = engine.fluidNetwork.getSegmentById(box.segmentId);
      if (seg && !checkedSegIds.has(box.segmentId)) {
        checkedSegIds.add(box.segmentId);
        assert.equal(
          seg.overExtent,
          false,
          `${label}: fluid segment ${box.segmentId} (${seg.fluidId}) exceeded 320-tile extent limit`
        );
      }
      const activeFluid = seg?.fluidId ?? box.fluidId;
      if (activeFluid && box.filterFluidId) {
        assert.equal(
          activeFluid,
          box.filterFluidId,
          `${label}: fluid mixing on ${m.variantItemId}(${m.recipeId}) at (${m.gx},${m.gz}): segment has ${activeFluid}, expected ${box.filterFluidId}`
        );
      }
      // Record active fluid OR connected multi-box recipe-filtered fluid manifold (e.g. instant-consumed water)
      const effectiveFluid =
        activeFluid ?? (box.filterFluidId && seg && seg.boxCount >= 2 ? box.filterFluidId : null);
      if (effectiveFluid) {
        let segs = fluidToSegments.get(effectiveFluid);
        if (!segs) {
          segs = new Set<number>();
          fluidToSegments.set(effectiveFluid, segs);
        }
        segs.add(box.segmentId);

        let fls = segmentToFluids.get(box.segmentId);
        if (!fls) {
          fls = new Set<string>();
          segmentToFluids.set(box.segmentId, fls);
        }
        fls.add(effectiveFluid);
      }
    }
  }

  for (const [segId, fls] of segmentToFluids.entries()) {
    assert.equal(
      fls.size,
      1,
      `${label}: fluid segment ${segId} mixed multiple fluids: ${[...fls].join(', ')}`
    );
  }

  for (const f of expectedFluids) {
    assert.ok(
      fluidToSegments.has(f),
      `${label}: expected active fluid network for ${f} (seen: ${[...fluidToSegments.keys()].join(', ')})`
    );
  }
}

export function runRunnerToCompletion(
  engine: CapytorioFactoryEngine,
  runner: CapytorioLavaTutorialRunner | CapytorioZappyTutorialRunner,
  maxSimSeconds: number,
  dt: number = 0.1
): void {
  runner.setSpeed(4);
  runner.start();
  // Fast-forward placement phase (each tick places 1 action) without burning physics ticks before the factory is wired,
  // then run full authentic dt=0.1s physics during live production verification!
  for (let p = 0; p < 120; p++) {
    const snap = runner.getSnapshot();
    if (snap.status !== 'running' || snap.phaseIndex >= snap.phaseCount - 1) break;
    runner.tick(0.25);
  }
  const maxSteps = Math.ceil(maxSimSeconds / dt);
  for (let i = 0; i < maxSteps; i++) {
    runner.tick(dt);
    engine.step(dt);
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked') break;
  }
}

// ============================================================================
// Engine Bug Regressions (Recycler craft-item trigger & inspect status)
// ============================================================================

test('Engine Regression: Recycler salvage emits craft-item trigger unlocking holmium_processing in survival mode', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'zappy_world');
  setActiveCapytorioPlanet('zappy_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'zappy_world',
    preserveActiveMapGen: true,
  });
  try {
    engine.surfaceId = 'zappy_world';
    engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.zappy_world };
    engine.freeBuildMode = false;
    engine.unlockedTechs.clear();
    engine.unlockedTechs.add('recycling');
    const triggers = new CapytorioTriggerTechs();
    engine.triggerTechs = triggers;

    engine.freeBuildMode = true;
    const placeRes = engine.placeMachine('recycler', 2, 2, 0);
    assert.equal(placeRes.ok, true, `Failed to place recycler: ${placeRes.reason}`);
    const rec = placeRes.machine!;
    engine.placeMachine('solar_panel', 8, 2, 0);
    engine.placeMachine('solar_panel', 11, 2, 0);
    engine.placeMachine('solar_panel', 8, 5, 0);
    engine.placeMachine('solar_panel', 11, 5, 0);
    engine.placeMachine('substation', 5, 2, 0);
    engine.freeBuildMode = false;

    // Feed scrap continuously until holmium_ore (1% per scrap) salvages and unlocks holmium_processing
    let unlockedViaRecycler = false;
    for (let step = 0; step < 12000; step++) {
      if ((rec.inputBuffer['scrap'] ?? 0) < 10) {
        rec.inputBuffer['scrap'] = 50;
      }
      for (const k of Object.keys(rec.outputBuffer)) {
        if (k !== 'holmium_ore') delete rec.outputBuffer[k];
      }
      engine.step(0.1);
      if (engine.unlockedTechs.has('holmium_processing')) {
        unlockedViaRecycler = true;
        break;
      }
    }
    assert.equal(
      unlockedViaRecycler,
      true,
      'Recycling scrap into holmium_ore must emit craft-item trigger and unlock holmium_processing'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Engine Regression: Recycler inspect status reports Working (not Full) with all 12 scrap outputs partially filled', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'zappy_world');
  setActiveCapytorioPlanet('zappy_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'zappy_world',
    preserveActiveMapGen: true,
  });
  try {
    engine.freeBuildMode = true;
    const res = engine.placeMachine('recycler', 2, 2, 0);
    assert.equal(res.ok, true);
    const rec = res.machine!;
    engine.placeMachine('solar_panel', 8, 2, 0);
    engine.placeMachine('solar_panel', 11, 2, 0);
    engine.placeMachine('substation', 5, 2, 0);
    rec.inputBuffer['scrap'] = 20;
    const twelveOutputs = [
      'iron_gear_wheel',
      'solid_fuel',
      'concrete',
      'ice',
      'steel_plate',
      'battery',
      'stone',
      'advanced_circuit',
      'copper_cable',
      'processing_unit',
      'low_density_structure',
      'holmium_ore',
    ];
    for (const id of twelveOutputs) {
      rec.outputBuffer[id] = 10;
    }
    engine.step(0.1);
    const info = engine.inspectTileAt(rec.gx, rec.gz);
    assert.ok(info?.machine, 'Expected inspectTileAt to return recycler info');
    assert.notEqual(
      info.machine.status,
      'Full',
      'Recycler with 10 of each of 12 scrap products must NOT report Full'
    );
    assert.equal(info.machine.status, 'Working');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

// ============================================================================
// Feature #13 — Lava World Autopilot Tutorial (Fast CI Suite)
// ============================================================================

test('F13-T1-01: Lava World tutorial catalog entry & clean-room metadata', () => {
  const entry = CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_lava_world_autopilot');
  assert.ok(entry, 'Expected capytorio_lava_world_autopilot in CAPYTORIO_TUTORIALS');
  assert.equal(entry.launchTarget, 'capytorio_lava_world_autopilot');
  assert.ok(entry.steps.length >= 3, `Expected >= 3 steps, got ${entry.steps.length}`);
  assert.match(entry.title, /Lava World/i);
});

test('F13-T1-02/05 & F13-T2-01/02: Lava World seed 1337 placement, big_mining_drill enforcement, 5-fluid segregation, DirectorBar, undo/resume & idempotent adoption', () => {
  const { engine, planetHost } = createLavaEngine(1337);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  try {
    // F13-T1-02 & Batched Undo/Resume smoke (full > MAX_CAPYTORIO_UNDO_HISTORY saturation is tested by dedicated Test 11)
    runner.setSpeed(4);
    runner.start();
    let lastBatchPlaced = 0;
    for (let i = 0; i < 8 && runner.getStatus() === 'running'; i++) {
      const beforeCount = engine.machines.size;
      runner.tick(0.25);
      const afterCount = engine.machines.size;
      assert.equal(engine.isInHistoryBatch(), false);
      if (afterCount > beforeCount) {
        lastBatchPlaced = afterCount - beforeCount;
        break;
      }
    }
    assert.ok(lastBatchPlaced > 0, 'Expected initial Lava World step to place >= 1 machine');
    const countBeforeUndo = engine.machines.size;
    const lavaUndo = runner.undoLastStep();
    assert.equal(lavaUndo.ok, true);
    assert.ok(lavaUndo.changedCount > 0);
    assert.equal(engine.machines.size, countBeforeUndo - lastBatchPlaced);

    // Resume and complete all placement phases (full live multi-stage production & 120s soak run in CapytorioPlanetWave1MultiSeed.test.ts)
    runner.resume();
    for (let p = 0; p < 120; p++) {
      const s = runner.getSnapshot();
      if (s.status !== 'running' || s.phaseIndex >= s.phaseCount - 1) break;
      runner.tick(0.25);
    }
    for (let i = 0; i < 10; i++) {
      engine.step(0.1);
    }
    const snap = runner.getSnapshot();
    assert.ok(
      snap.status === 'completed' || snap.status === 'running',
      `Lava World seed 1337 placement phase failed: status=${snap.status} phase=${snap.phaseTitle} detail=${snap.actionDetail} blocked=${snap.blockedReason}`
    );
    assert.equal(
      snap.phaseIndex,
      snap.phaseCount - 1,
      `Expected Lava World placement to reach final phase (${snap.phaseCount - 1}), got ${snap.phaseIndex}`
    );

    const machines = engine.getMachineListReadonly();
    const variants = new Set(machines.map((m) => m.variantItemId));
    assert.ok(variants.has('offshore_pump'), 'Missing lava offshore_pump');
    assert.ok(variants.has('pumpjack'), 'Missing sulfuric_acid pumpjack');
    assert.ok(variants.has('big_mining_drill'), 'Missing tungsten big_mining_drill');
    assert.ok(variants.has('electric_mining_drill'), 'Missing calcite/coal electric_mining_drill');
    assert.ok(variants.has('chemical_plant'), 'Missing chemical_plant');
    assert.ok(variants.has('steam_turbine'), 'Missing steam_turbine');
    assert.ok(variants.has('solar_panel'), 'Missing solar_panel');
    const foundries = machines.filter((m) => m.variantItemId === 'foundry');
    assert.ok(foundries.length >= 4, `Expected >= 4 Foundries, got ${foundries.length}`);

    const foundryRecipes = new Set(foundries.map((f) => f.recipeId));
    assert.ok(foundryRecipes.has('molten_iron_from_lava'));
    assert.ok(foundryRecipes.has('molten_copper_from_lava'));
    assert.ok(foundryRecipes.has('tungsten_plate'));
    assert.ok(foundryRecipes.has('metallurgic_science_pack'));

    // DirectorBar live planet telemetry markup check
    assert.ok(snap.planet, 'Expected snapshot.planet telemetry');
    assert.equal(snap.planet.planetId, 'lava_world');
    assert.equal(snap.planet.sciencePackLabel, 'Metallurgic');
    assert.equal(snap.planet.solarPct, 400);
    assert.ok((snap.planet.foundryCount ?? 0) >= 4);
    const html = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: snap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.ok(html.includes('data-testid="autopilot-planet-strip"'));
    assert.ok(html.includes('Metallurgic'));
    assert.ok(html.includes('Solar 400%'));
    assert.ok(html.includes('Foundries 4'));

    // F13-T2-01: Strict big_mining_drill enforcement on tungsten_ore (electric_mining_drill rejected in survival)
    let verifiedTungstenTile: { gx: number; gz: number } | null = null;
    let tungstenBigDrillCount = 0;
    for (const m of machines) {
      if (m.type !== 'drill') continue;
      const fp = engine.getMachineFootprint(m);
      let touchesTungsten = false;
      for (let dz = 0; dz < fp.height; dz++) {
        for (let dx = 0; dx < fp.width; dx++) {
          const res = sampleCapytorioBaseResource(m.gx + dx, m.gz + dz);
          if (res && res.resource === 'tungsten_ore' && res.initialAmount > 0) {
            touchesTungsten = true;
            if (!verifiedTungstenTile) verifiedTungstenTile = { gx: m.gx + dx, gz: m.gz + dz };
          }
        }
      }
      if (touchesTungsten) {
        assert.equal(
          m.variantItemId,
          'big_mining_drill',
          `Every drill over tungsten_ore must be big_mining_drill, found ${m.variantItemId} at (${m.gx},${m.gz})`
        );
        tungstenBigDrillCount++;
      }
    }
    assert.ok(tungstenBigDrillCount >= 1, 'Expected >= 1 big_mining_drill on tungsten_ore');
    assert.ok(verifiedTungstenTile, 'Expected verified tungsten_ore tile under big_mining_drill');
    const tungstenAnchor: { gx: number; gz: number } = verifiedTungstenTile;
    engine.freeBuildMode = false;
    let rejectedElectricOnTungsten = false;
    for (let dz = -10; dz <= 10 && !rejectedElectricOnTungsten; dz++) {
      for (let dx = -10; dx <= 10 && !rejectedElectricOnTungsten; dx++) {
        const tx = tungstenAnchor.gx + dx;
        const tz = tungstenAnchor.gz + dz;
        const res = sampleCapytorioBaseResource(tx + 1, tz + 1);
        if (!res || res.resource !== 'tungsten_ore' || res.initialAmount <= 0) continue;
        let occupied = false;
        for (let oy = 0; oy < 3 && !occupied; oy++) {
          for (let ox = 0; ox < 3 && !occupied; ox++) {
            if (engine.getMachineAt(tx + ox, tz + oy)) occupied = true;
          }
        }
        if (occupied) continue;
        engine.addPocketItem('electric_mining_drill', 1);
        const attempt = engine.placeMachine('electric_mining_drill', tx, tz, 0);
        assert.equal(
          attempt.ok,
          false,
          `Expected electric_mining_drill on tungsten_ore at (${tx},${tz}) to be rejected`
        );
        rejectedElectricOnTungsten = true;
      }
    }
    assert.equal(
      rejectedElectricOnTungsten,
      true,
      'F13-T2-01: Must verify electric_mining_drill rejection on tungsten_ore'
    );

    // F13-T1-03 layout invariants & F13-T2-02 5 strictly disjoint fluid networks + acid_neutralisation >= 1000 steam headroom
    assertNoSolidOreOverlap(engine, 'Lava seed 1337');
    assertZeroDryOnLiquid(engine, 'Lava seed 1337', new Set(['lava', 'lava-hot']));
    assertZeroFluidMixing(
      engine,
      ['lava', 'sulfuric_acid', 'steam', 'molten_iron', 'molten_copper'],
      'Lava seed 1337'
    );
    const acidPlant = machines.find((m) => m.recipeId === 'acid_neutralisation');
    assert.ok(acidPlant, 'Expected acid_neutralisation chemical_plant');
    const acidSteamBox = engine.fluidNetwork
      .getMachineFluidSnapshots(acidPlant.id)
      .find((b) => b.filterFluidId === 'steam' || b.fluidId === 'steam');
    assert.ok(acidSteamBox, 'Expected steam output fluid box on acid_neutralisation plant');
    const steamSeg = engine.fluidNetwork.getSegmentById(acidSteamBox.segmentId);
    assert.ok(
      steamSeg && steamSeg.capacity >= 1000,
      `Expected >= 1000 steam segment capacity (buffered by storage_tank), got ${steamSeg?.capacity}`
    );

    // Wave A: Stone Overflow Recyclers must connect to the main Lava Foundry electric grid (<= 9-tile pole reach) and actively void stone in a closed loop
    const stoneRecyclers = machines.filter((m) => m.variantItemId === 'recycler');
    assert.ok(stoneRecyclers.length >= 1, 'Expected at least 1 Stone Overflow Recycler on Lava World Pad B');
    const mainFoundryNetId = foundries[0].powerNetworkId ?? 0;
    assert.ok(mainFoundryNetId > 0, 'Foundries must belong to a live electric network');
    for (const rec of stoneRecyclers) {
      assert.equal(
        rec.powerNetworkId,
        mainFoundryNetId,
        `Stone Overflow Recycler at (${rec.gx},${rec.gz}) must share main Lava electric network #${mainFoundryNetId}`
      );
      assert.ok(
        (rec.powerSatisfaction01 ?? 0) > 0,
        `Stone Overflow Recycler at (${rec.gx},${rec.gz}) must receive live power (got ${rec.powerSatisfaction01})`
      );
      rec.inputBuffer.stone = (rec.inputBuffer.stone ?? 0) + 40;
    }
    const stoneBefore = stoneRecyclers.reduce(
      (sum, rec) => sum + (rec.inputBuffer.stone ?? 0) + (rec.outputBuffer.stone ?? 0),
      0
    );
    for (let s = 0; s < 60; s++) engine.step(0.1);
    const stoneAfter = stoneRecyclers.reduce(
      (sum, rec) => sum + (rec.inputBuffer.stone ?? 0) + (rec.outputBuffer.stone ?? 0),
      0
    );
    assert.ok(
      stoneAfter < stoneBefore,
      `Stone Overflow Recyclers must actively void stone without stalling (before=${stoneBefore}, after=${stoneAfter})`
    );

    // Wave B: Lava World must stage a powered, efficiency-moduled export Rocket Silo
    const lavaSilo = machines.find((m) => m.variantItemId === 'rocket_silo');
    assert.ok(lavaSilo, 'Lava World tutorial must stage an export rocket_silo for Metallurgic Science');
    assert.equal(
      lavaSilo.powerNetworkId,
      mainFoundryNetId,
      'Lava export rocket_silo must share the main Foundry electric network'
    );
    assert.ok(
      (lavaSilo.modules?.length ?? 0) >= 3,
      `Lava export rocket_silo must install efficiency modules (found ${lavaSilo.modules?.length ?? 0})`
    );

    // F13-T1-05: Idempotent re-run adoption (0 duplicate machines)
    const countBefore = engine.getMachineListReadonly().length;
    const runner2 = new CapytorioLavaTutorialRunner(engine, host, planetHost);
    runner2.setSpeed(4);
    runner2.start();
    for (let p = 0; p < 40; p++) {
      const s = runner2.getSnapshot();
      if (s.status !== 'running' || s.phaseIndex >= s.phaseCount - 1) break;
      runner2.tick(0.25);
    }
    assert.equal(
      engine.getMachineListReadonly().length,
      countBefore,
      'Re-running Lava World tutorial must adopt existing factory with 0 duplicate machines'
    );
    runner2.stop();
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F13-T2-03: Off-planet surface rejection, wrong-surface runner guard & zero-tech free building on Lava World', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const capysEngine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  const host = createHeadlessStarterHost();
  const wrongRunner = new CapytorioLavaTutorialRunner(capysEngine, host, {
    planetId: 'lava_world',
  });
  try {
    capysEngine.freeBuildMode = true;
    const fRes = capysEngine.placeMachine('foundry', 4, 4, 0, 'metallurgic_science_pack');
    if (fRes.ok && fRes.machine) {
      assert.notEqual(
        fRes.machine.recipeId,
        'metallurgic_science_pack',
        'capys_world (1000 hPa) must reject metallurgic_science_pack (4000 hPa)'
      );
    }
    const snap = wrongRunner.start();
    assert.equal(snap.status, 'blocked');
    assert.ok(snap.blockedReason && snap.blockedReason.length > 0);
  } finally {
    wrongRunner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }

  const { engine, planetHost } = createLavaEngine(1337);
  const zeroTechRunner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  try {
    engine.freeBuildMode = false;
    engine.unlockedTechs.clear();
    zeroTechRunner.setSpeed(4);
    const snap = zeroTechRunner.start();
    assert.equal(snap.status, 'running');
    assert.equal(snap.planet?.awaitingTech, false);
    for (let i = 0; i < 40; i++) {
      zeroTechRunner.tick(0.2);
    }
    assert.ok(
      engine.getMachineListReadonly().length > 0,
      'Lava World tutorial must build freely on a zero-tech save'
    );
    assert.equal(
      engine.unlockedTechs.size,
      0,
      'Lava World tutorial must leave unlockedTechs completely untouched'
    );
    assert.equal(engine.freeBuildMode, false);
  } finally {
    zeroTechRunner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

// ============================================================================
// Feature #14 — Zappy World Autopilot Tutorial (Fast CI Suite)
// ============================================================================

test('F14-T1-01: Zappy World tutorial catalog entry & clean-room metadata', () => {
  const entry = CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_zappy_world_autopilot');
  assert.ok(entry, 'Expected capytorio_zappy_world_autopilot in CAPYTORIO_TUTORIALS');
  assert.equal(entry.launchTarget, 'capytorio_zappy_world_autopilot');
  assert.ok(entry.steps.length >= 3, `Expected >= 3 steps, got ${entry.steps.length}`);
  assert.match(entry.title, /Zappy World/i);
});

test('F14-T1-02/05 & F14-T2-02/03/04: Zappy World seed 1337 placement, 100% lightning shield, 5 fluids, recipe gating, DirectorBar & idempotent adoption', () => {
  const { engine, kernel, planetHost } = createZappyEngine(1337);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioZappyTutorialRunner(engine, host, planetHost);
  try {
    // Complete all placement phases (full live multi-stage production, 180s storm/calm & 500-scrap surge soak run in CapytorioPlanetWave1MultiSeed.test.ts)
    runner.setSpeed(4);
    runner.start();
    for (let p = 0; p < 120; p++) {
      const s = runner.getSnapshot();
      if (s.status !== 'running' || s.phaseIndex >= s.phaseCount - 1) break;
      runner.tick(0.25);
    }
    for (let i = 0; i < 10; i++) {
      engine.step(0.1);
    }
    const snap = runner.getSnapshot();
    assert.ok(
      snap.status === 'completed' || snap.status === 'running',
      `Zappy World seed 1337 placement phase failed: status=${snap.status} phase=${snap.phaseTitle} detail=${snap.actionDetail} blocked=${snap.blockedReason}`
    );
    assert.equal(
      snap.phaseIndex,
      snap.phaseCount - 1,
      `Expected Zappy World placement to reach final phase (${snap.phaseCount - 1}), got ${snap.phaseIndex}`
    );

    const machines = engine.getMachineListReadonly();
    const variants = new Set(machines.map((m) => m.variantItemId));
    assert.ok(variants.has('electric_mining_drill'), 'Missing scrap electric_mining_drill');
    assert.ok(variants.has('offshore_pump'), 'Missing heavy_oil offshore_pump');
    assert.ok(variants.has('lightning_rod'), 'Missing lightning_rod');
    assert.ok(variants.has('accumulator'), 'Missing accumulator storm bank');
    const recyclers = machines.filter((m) => m.variantItemId === 'recycler');
    assert.ok(
      recyclers.length >= 5,
      `Expected >= 5 recyclers (primary+secondary+void), got ${recyclers.length}`
    );
    assert.ok(variants.has('chemical_plant'), 'Missing chemical_plant');
    assert.ok(variants.has('electromagnetic_plant'), 'Missing 4x4 electromagnetic_plant');

    // F14-T2-03: Accumulator strictly in assembling_machine_*, NEVER electromagnetic_plant; EM science in electromagnetic_plant
    const accRec = RECIPE_BY_ID.get('accumulator');
    assert.ok(accRec);
    assert.equal(canMachineCraftRecipe('electromagnetic_plant', accRec), false);
    let foundAccAsm = false;
    let foundEmSci = false;
    for (const m of machines) {
      if (m.recipeId === 'accumulator') {
        assert.ok(
          m.variantItemId === 'assembling_machine_2' || m.variantItemId === 'assembling_machine_3',
          `Expected accumulator in assembling_machine_*, got ${m.variantItemId}`
        );
        foundAccAsm = true;
      }
      if (m.recipeId === 'electromagnetic_science_pack') {
        assert.equal(m.variantItemId, 'electromagnetic_plant');
        foundEmSci = true;
      }
    }
    assert.ok(foundAccAsm && foundEmSci);

    // DirectorBar live planet telemetry markup check
    assert.ok(snap.planet);
    assert.equal(snap.planet.planetId, 'zappy_world');
    assert.equal(snap.planet.sciencePackLabel, 'Electromagnetic');
    assert.equal(snap.planet.lightningProtectedPct, 100);
    const html = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: snap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.ok(html.includes('data-testid="autopilot-planet-strip"'));
    assert.ok(html.includes('Electromagnetic'));
    assert.ok(html.includes('Shield 100%'));

    // Layout & 5-fluid segregation audits (F14-T1-03 & F14-T2-04)
    assertNoSolidOreOverlap(engine, 'Zappy seed 1337', true);
    assertZeroDryOnLiquid(
      engine,
      'Zappy seed 1337',
      new Set(['oil-ocean-shallow', 'oil-ocean-deep', 'heavy_oil'])
    );
    assertZeroFluidMixing(
      engine,
      ['heavy_oil', 'water', 'light_oil', 'holmium_solution', 'electrolyte'],
      'Zappy seed 1337'
    );

    // F14-T2-02: 100% multi-tile lightning protection audit via live triggerLightningStrikeAt
    for (const m of machines) {
      if (m.variantItemId === 'lightning_rod' || m.variantItemId === 'lightning_collector') continue;
      const fp = engine.getMachineFootprint(m);
      for (let ox = 0; ox < fp.width; ox++) {
        for (let oz = 0; oz < fp.height; oz++) {
          assert.equal(
            kernel.isTileLightningProtected(engine, m.gx + ox, m.gz + oz),
            true,
            `Tile (${m.gx + ox},${m.gz + oz}) of ${m.variantItemId} is NOT lightning protected`
          );
        }
      }
      const strike = kernel.triggerLightningStrikeAt(engine, m.gx, m.gz);
      assert.ok(
        strike.protectedByMachineId !== null && strike.stunnedMachineId === null,
        `Strike on ${m.variantItemId} at (${m.gx},${m.gz}) was NOT protected (stunned=${strike.stunnedMachineId})`
      );
    }
    assert.equal(kernel.getTelemetry().totalUnprotectedStuns, 0, 'Expected 0 lightning stuns');

    // Wave B: Zappy World must stage a lightning-shielded, efficiency-moduled export Rocket Silo
    const zappySilo = machines.find((m) => m.variantItemId === 'rocket_silo');
    assert.ok(zappySilo, 'Zappy World tutorial must stage an export rocket_silo for Electromagnetic Science');
    assert.ok(
      (zappySilo.modules?.length ?? 0) >= 3,
      `Zappy export rocket_silo must install 3x efficiency_module_2 (found ${zappySilo.modules?.length ?? 0})`
    );

    // F14-T1-05: Idempotent re-run adoption (0 duplicate machines)
    const countBefore = engine.getMachineListReadonly().length;
    const runner2 = new CapytorioZappyTutorialRunner(engine, host, planetHost);
    runner2.setSpeed(4);
    runner2.start();
    for (let p = 0; p < 40; p++) {
      const s = runner2.getSnapshot();
      if (s.status !== 'running' || s.phaseIndex >= s.phaseCount - 1) break;
      runner2.tick(0.25);
    }
    assert.equal(
      engine.getMachineListReadonly().length,
      countBefore,
      'Re-running Zappy World tutorial must adopt existing factory with 0 duplicate machines'
    );
    runner2.stop();
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F14-T2-03 & F14-T2-05: Zappy World wrong-planet guard, capys_world magnetic-field rejection, zero-enemy invariant & zero-tech free building', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const capysEngine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  const host = createHeadlessStarterHost();
  const wrongRunner = new CapytorioZappyTutorialRunner(capysEngine, host, {
    planetId: 'zappy_world',
  });
  try {
    capysEngine.freeBuildMode = true;
    const emRes = capysEngine.placeMachine(
      'electromagnetic_plant',
      4,
      4,
      0,
      'electromagnetic_science_pack'
    );
    if (emRes.ok && emRes.machine) {
      assert.notEqual(
        emRes.machine.recipeId,
        'electromagnetic_science_pack',
        'capys_world must reject electromagnetic_science_pack (requires 99% magnetic field)'
      );
    }
    const snap = wrongRunner.start();
    assert.equal(snap.status, 'blocked');
    assert.ok(snap.blockedReason && snap.blockedReason.length > 0);
  } finally {
    wrongRunner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }

  const { engine, planetHost } = createZappyEngine(1337);
  const dogSystem = new CapytorioSausageDogSystem();
  engine.attachSausageDogModule(dogSystem);
  const zeroTechRunner = new CapytorioZappyTutorialRunner(engine, host, planetHost);
  try {
    assert.equal(engine.surfaceProperties.enemyFaction, null);
    engine.step(1.0);
    assert.equal(dogSystem.getActiveDogs().length, 0);
    assert.equal(dogSystem.getKennels().length, 0);

    engine.freeBuildMode = false;
    engine.unlockedTechs.clear();
    zeroTechRunner.setSpeed(4);
    const snap = zeroTechRunner.start();
    assert.equal(snap.status, 'running');
    assert.equal(snap.planet?.awaitingTech, false);
    for (let i = 0; i < 40; i++) {
      zeroTechRunner.tick(0.2);
    }
    assert.ok(
      engine.getMachineListReadonly().length > 0,
      'Zappy World tutorial must build freely on a zero-tech save'
    );
    assert.equal(
      engine.unlockedTechs.size,
      0,
      'Zappy World tutorial must leave unlockedTechs completely untouched'
    );
    assert.equal(engine.freeBuildMode, false);
  } finally {
    zeroTechRunner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Regression: CapytorioData getCapytorioMachineBasePowerDemandMw preserves fusion_reactor 10.0 MW demand and 0 MW for non-demand generators', () => {
  assert.equal(
    getCapytorioMachineBasePowerDemandMw({ type: 'generator', variantItemId: 'fusion_reactor' }),
    10.0,
    'fusion_reactor must draw 10.0 MW electric power'
  );
  assert.equal(
    doesCapytorioMachineRequireElectricPower({ type: 'generator', variantItemId: 'fusion_reactor' }),
    true
  );

  for (const variantItemId of [
    'steam_engine',
    'steam_turbine',
    'fusion_generator',
    'solar_panel',
    'accumulator',
    'nuclear_reactor',
    undefined,
  ]) {
    assert.equal(
      getCapytorioMachineBasePowerDemandMw({ type: 'generator', variantItemId }),
      0,
      `generator variant ${String(variantItemId)} must have 0 MW electric demand`
    );
  }

  // Passive logistics/boilers stay 0 MW while active machines retain exact base demand
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'belt', variantItemId: 'express_transport_belt' }), 0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'boiler', variantItemId: 'heating_tower' }), 0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'foundry' }), 2.5);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'assembler', variantItemId: 'electromagnetic_plant' }), 2.0);
  assert.equal(getCapytorioMachineBasePowerDemandMw({ type: 'furnace', variantItemId: 'recycler' }), 0.18);
});

test('Regression: CapytorioSpoilageSystem spoils spoilable fuel in steam_engine while zero-inventory entities fast-return safely and idle scrap recycler is not falsely Full', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  try {
    engine.freeBuildMode = true;
    engine.peacefulSausageDogs = true;
    const steamGenRes = engine.placeMachine('steam_engine', 4, 4, 0);
    assert.equal(steamGenRes.ok, true);
    const steamGen = steamGenRes.machine!;
    // Keep fuelTimer active so lotus_jelly stays in inputBuffer long enough to spoil
    steamGen.fuelTimer = 120;
    steamGen.inputBuffer['lotus_jelly'] = 5;
    engine.spoilageSystem.blendMachineInputFreshness(steamGen.id, 'lotus_jelly', 0, 5, 0.005);

    // Zero-inventory infrastructure & fuel-free generators fast-return cleanly without errors
    for (const [toolId, gx, gz] of [
      ['pipe', 10, 4],
      ['solar_panel', 12, 4],
      ['accumulator', 16, 4],
      ['fusion_generator', 20, 4],
      ['small_electric_pole', 26, 4],
      ['lightning_rod', 28, 4],
    ] as const) {
      assert.equal(engine.placeMachine(toolId, gx, gz, 0).ok, true);
    }

    for (let i = 0; i < 20; i++) {
      engine.step(0.25);
    }
    assert.equal(
      steamGen.inputBuffer['lotus_jelly'] ?? 0,
      0,
      'lotus_jelly inside steam_engine inputBuffer must spoil instead of being skipped'
    );
    assert.ok(
      (steamGen.inputBuffer['spoilage'] ?? 0) >= 5,
      `Expected >= 5 spoilage in steam_engine inputBuffer, got ${steamGen.inputBuffer['spoilage'] ?? 0}`
    );

    // Idle powered recycler with 12 partial scrap output stacks & empty inputBuffer must report Idle (not Full),
    // and must accurately report Full once any output stack hits its stack cap
    assert.equal(engine.placeMachine('substation', 8, 10, 0).ok, true);
    assert.equal(engine.placeMachine('solar_panel', 11, 10, 0).ok, true);
    const recRes = engine.placeMachine('recycler', 4, 10, 0);
    assert.equal(recRes.ok, true);
    const rec = recRes.machine!;
    engine.step(0.1);
    for (const item of [
      'iron_gear_wheel',
      'solid_fuel',
      'concrete',
      'ice',
      'steel_plate',
      'battery',
      'stone',
      'advanced_circuit',
      'copper_cable',
      'processing_unit',
      'low_density_structure',
      'holmium_ore',
    ] as const) {
      rec.outputBuffer[item] = 2;
    }
    assert.equal(
      engine.inspectTileAt(rec.gx, rec.gz)?.machine?.status,
      'Idle',
      'Powered recycler with empty inputBuffer and 12 partial output stacks must report Idle'
    );
    rec.outputBuffer['iron_gear_wheel'] = 100;
    assert.equal(
      engine.inspectTileAt(rec.gx, rec.gz)?.machine?.status,
      'Full',
      'Recycler with a stack at full stack cap must accurately report Full'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Regression: CapytorioPlanetTutorialBase batches step history and undoLastStep cleanly removes machines even on pre-saturated undoStack', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  engine.surfaceId = 'lava_world';
  engine.freeBuildMode = true;
  engine.peacefulSausageDogs = true;

  class BatchUndoTestRunner extends CapytorioPlanetTutorialBase {
    private readonly batchCoords: Array<Array<{ gx: number; gz: number }>> = [];
    protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
      return 'lava_world';
    }
    protected getPhaseTitles(): readonly string[] {
      return ['Batch Undo Test'];
    }
    protected getPhaseSummaries(): readonly string[] {
      return ['Verify batched step undo across > MAX_CAPYTORIO_UNDO_HISTORY placements'];
    }
    protected getRequiredTechIds(): readonly string[] {
      return [];
    }
    protected getTechGateTitle(): string {
      return 'Batch Undo';
    }
    protected buildPlanAndActions(): { ok: boolean; actions: PlanetTutorialStepAction[] } {
      this.batchCoords.length = 0;
      const actions: PlanetTutorialStepAction[] = [];
      // 4 batches x 30 dry tiles = 120 > MAX_CAPYTORIO_UNDO_HISTORY (100) individual machines
      const dryTiles: Array<{ gx: number; gz: number }> = [];
      for (let gz = -25; gz <= 25 && dryTiles.length < 120; gz++) {
        for (let gx = -25; gx <= 25 && dryTiles.length < 120; gx++) {
          if (Math.abs(gx) <= 4 && Math.abs(gz) <= 4) continue;
          const det = sampleCapytorioTerrainDetail(gx, gz);
          if (det.isWater || isCapytorioWaterTerrain(det.type)) continue;
          dryTiles.push({ gx, gz });
        }
      }
      for (let b = 0; b < 4; b++) {
        this.batchCoords.push(dryTiles.slice(b * 30, (b + 1) * 30));
        actions.push({
          kind: 'custom',
          phaseIndex: 0,
          label: `Batch ${b + 1}`,
          thought: `Place batch ${b + 1}`,
          customTag: `batch_${b}`,
        });
      }
      return { ok: true, actions };
    }
    protected override executeCustomAction(action: PlanetTutorialStepAction): { ok: boolean } {
      const idx = Number((action.customTag ?? '').replace('batch_', ''));
      const coords = this.batchCoords[idx] ?? [];
      for (const c of coords) {
        const res = this.engine.placeMachine('transport_belt', c.gx, c.gz, 1);
        if (res.ok) this.machinesPlaced++;
      }
      return { ok: true };
    }
    protected checkVerificationComplete(): { complete: boolean } {
      return { complete: true };
    }
    protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
      return {
        planetId: 'lava_world',
        awaitingTech: false,
        techGateTitle: 'Batch Undo',
        autoQueuePrereqsActive: false,
        sciencePackLabel: 'Metallurgic',
        sciencePackCount: 0,
      };
    }
  }

  const host = createHeadlessStarterHost();
  const runner = new BatchUndoTestRunner(engine, host, { planetId: 'lava_world' });
  try {
    runner.setSpeed(4);
    runner.start();
    const placedPerBatch: number[] = [];
    for (let b = 0; b < 4; b++) {
      const pre = engine.machines.size;
      runner.tick(0.1);
      assert.equal(engine.isInHistoryBatch(), false, 'History batch must always close via try/finally');
      placedPerBatch.push(engine.machines.size - pre);
    }
    const totalPlaced = placedPerBatch.reduce((a, c) => a + c, 0);
    assert.ok(totalPlaced > MAX_CAPYTORIO_UNDO_HISTORY, `Expected > ${MAX_CAPYTORIO_UNDO_HISTORY} placed, got ${totalPlaced}`);
    assert.equal(engine.getUndoCount(), 4, '4 batched steps must produce exactly 4 undoStack entries');

    // Undo batch 4 cleanly
    const countPreUndo = engine.machines.size;
    const undo4 = runner.undoLastStep();
    assert.equal(undo4.ok, true);
    assert.equal(undo4.changedCount, placedPerBatch[3]);
    assert.equal(engine.machines.size, countPreUndo - placedPerBatch[3]);

    // Pre-saturate undoStack to MAX_CAPYTORIO_UNDO_HISTORY on a single remote tile, then re-run batch 4 and undo it!
    let dummy: { gx: number; gz: number } | null = null;
    for (let gx = -40; gx <= 40 && !dummy; gx += 2) {
      if (engine.getMachineAt(gx, -40)) continue;
      if (engine.placeMachine('transport_belt', gx, -40, 1).ok) {
        engine.demolishAt(gx, -40);
        dummy = { gx, gz: -40 };
      }
    }
    assert.ok(dummy, 'Expected dry tile for undo saturation');
    while (engine.getUndoCount() < MAX_CAPYTORIO_UNDO_HISTORY) {
      engine.placeMachine('transport_belt', dummy.gx, dummy.gz, 1);
      engine.demolishAt(dummy.gx, dummy.gz);
    }
    assert.equal(engine.getUndoCount(), MAX_CAPYTORIO_UNDO_HISTORY);

    const preSat = engine.machines.size;
    runner.tick(0.1); // re-places batch 4 while undoStack is already saturated at 100
    assert.equal(engine.machines.size, preSat + placedPerBatch[3]);

    const satUndo = runner.undoLastStep();
    assert.equal(satUndo.ok, true);
    assert.equal(satUndo.changedCount, placedPerBatch[3]);
    assert.equal(engine.machines.size, preSat);
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }

  // Probe B Parts 2B & 2C regression: atomic rollback of partial placements when Step 2 either
  // throws OR returns { ok: false }, tested under BOTH unsaturated AND pre-saturated (100) undoStack.
  const modes: ReadonlyArray<'throw' | 'fail'> = ['throw', 'fail'];
  const satModes: ReadonlyArray<boolean> = [false, true];
  for (const preSaturated of satModes) {
    for (const mode of modes) {
      const cfgCase = createCapytorioMapPreset('default', 1337);
      setActiveCapytorioMapGen(cfgCase, 'capys_world');
      setActiveCapytorioPlanet('capys_world');
      const caseEngine = new CapytorioFactoryEngine(null, undefined, {
        surfaceId: 'capys_world',
        preserveActiveMapGen: true,
      });
      caseEngine.surfaceId = 'lava_world';
      caseEngine.freeBuildMode = true;
      caseEngine.peacefulSausageDogs = true;

      class PartialFailTestRunner extends CapytorioPlanetTutorialBase {
        private step1Coords: Array<{ gx: number; gz: number }> = [];
        private step2Coords: Array<{ gx: number; gz: number }> = [];
        protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
          return 'lava_world';
        }
        protected getPhaseTitles(): readonly string[] {
          return ['Atomic Rollback Test'];
        }
        protected getPhaseSummaries(): readonly string[] {
          return ['Verify atomic rollback on partial throw/fail'];
        }
        protected getRequiredTechIds(): readonly string[] {
          return [];
        }
        protected getTechGateTitle(): string {
          return 'Atomic Rollback';
        }
        protected buildPlanAndActions(): { ok: boolean; actions: PlanetTutorialStepAction[] } {
          const dry: Array<{ gx: number; gz: number }> = [];
          for (let gz = -20; gz <= 20 && dry.length < 15; gz++) {
            for (let gx = -20; gx <= 20 && dry.length < 15; gx++) {
              if (Math.abs(gx) <= 4 && Math.abs(gz) <= 4) continue;
              const det = sampleCapytorioTerrainDetail(gx, gz);
              if (det.isWater || isCapytorioWaterTerrain(det.type)) continue;
              dry.push({ gx, gz });
            }
          }
          this.step1Coords = dry.slice(0, 10);
          this.step2Coords = dry.slice(10, 15);
          return {
            ok: true,
            actions: [
              {
                kind: 'custom',
                phaseIndex: 0,
                label: 'Custom Batch 1',
                thought: 'Place 10 machines cleanly',
                customTag: 'step_1',
              },
              {
                kind: 'custom',
                phaseIndex: 0,
                label: 'Custom Batch 2 (Partial Fail)',
                thought: 'Place 5 machines then fail/throw',
                customTag: 'step_2',
              },
            ],
          };
        }
        protected override executeCustomAction(action: PlanetTutorialStepAction): {
          ok: boolean;
          reason?: string;
        } {
          if (action.customTag === 'step_1') {
            for (const c of this.step1Coords) {
              const r = this.engine.placeMachine('transport_belt', c.gx, c.gz, 1);
              if (r.ok) this.machinesPlaced++;
            }
            return { ok: true };
          }
          for (const c of this.step2Coords) {
            const r = this.engine.placeMachine('transport_belt', c.gx, c.gz, 1);
            if (r.ok) this.machinesPlaced++;
          }
          if (mode === 'throw') {
            throw new Error('Synthetic throwing step');
          }
          return { ok: false, reason: 'Synthetic partial fail' };
        }
        protected checkVerificationComplete(): { complete: boolean } {
          return { complete: true };
        }
        protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
          return {
            planetId: 'lava_world',
            awaitingTech: false,
            techGateTitle: 'Atomic Rollback',
            autoQueuePrereqsActive: false,
            sciencePackLabel: 'Metallurgic',
            sciencePackCount: 0,
          };
        }
      }

      const caseRunner = new PartialFailTestRunner(caseEngine, host, { planetId: 'lava_world' });
      try {
        if (preSaturated) {
          let dummy: { gx: number; gz: number } | null = null;
          for (let gx = -40; gx <= 40 && !dummy; gx += 2) {
            if (caseEngine.placeMachine('transport_belt', gx, -40, 1).ok) {
              caseEngine.demolishAt(gx, -40);
              dummy = { gx, gz: -40 };
            }
          }
          assert.ok(dummy, 'Expected dry tile for undo pre-saturation');
          while (caseEngine.getUndoCount() < MAX_CAPYTORIO_UNDO_HISTORY) {
            caseEngine.placeMachine('transport_belt', dummy.gx, dummy.gz, 1);
            caseEngine.demolishAt(dummy.gx, dummy.gz);
          }
          assert.equal(caseEngine.getUndoCount(), MAX_CAPYTORIO_UNDO_HISTORY);
        }

        caseRunner.setSpeed(4);
        caseRunner.start();
        caseRunner.tick(0.1); // Step 1: +10 machines
        assert.equal(caseEngine.isInHistoryBatch(), false);
        const step1Count = caseEngine.machines.size;
        assert.equal(step1Count, 10);
        assert.equal(caseRunner.getSnapshot().machinesPlaced, step1Count);

        if (mode === 'throw') {
          assert.throws(() => caseRunner.tick(0.1), /Synthetic throwing step/);
        } else {
          caseRunner.tick(0.1);
          assert.equal(caseRunner.getStatus(), 'blocked');
        }

        const label = `preSaturated=${preSaturated}, mode=${mode}`;
        assert.equal(caseEngine.isInHistoryBatch(), false, `${label}: history batch must close`);
        assert.equal(
          caseEngine.machines.size,
          step1Count,
          `${label}: partial +5 machines from Step 2 must be atomically rolled back`
        );
        assert.equal(
          caseRunner.getSnapshot().machinesPlaced,
          step1Count,
          `${label}: machinesPlaced must be restored after rollback`
        );
        assert.equal(caseRunner.canUndoStep(), true, `${label}: Step 1 must remain undoable`);

        const undo1 = caseRunner.undoLastStep();
        assert.equal(undo1.ok, true, `${label}: Step 1 undo must succeed`);
        assert.equal(undo1.label, 'Custom Batch 1', `${label}: undo must target Step 1`);
        assert.equal(undo1.changedCount, step1Count, `${label}: undo must remove all 10 Step 1 machines`);
        assert.equal(caseEngine.machines.size, 0, `${label}: 0 orphaned machines must remain`);
        assert.equal(caseRunner.canUndoStep(), false, `${label}: no steps left to undo`);

        const undo2 = caseRunner.undoLastStep();
        assert.equal(undo2.ok, false, `${label}: second undo must return ok=false`);
        assert.equal(undo2.changedCount, 0);
      } finally {
        caseRunner.stop();
        setActiveCapytorioPlanet('capys_world');
        resetActiveCapytorioMapGenToDefault();
      }
    }
  }
});

