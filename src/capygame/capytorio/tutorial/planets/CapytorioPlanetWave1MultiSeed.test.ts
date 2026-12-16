import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ensureCapytorioCatalogLoaded, TECH_BY_ID } from '../../core/CapytorioData';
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
import { CapytorioTutorialDirectorBar } from '../../ui/CapytorioTutorialDirectorBar';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import type { PlanetTutorialHost, StarterTutorialHost } from '../CapytorioTutorialRunnerCore';
import { CapytorioLavaTutorialRunner } from './lava/CapytorioLavaTutorialRunner';
import { CapytorioZappyTutorialRunner } from './zappy/CapytorioZappyTutorialRunner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function createHeadlessStarterHost(): StarterTutorialHost {
  return { getHeroLocalPos: () => ({ x: 0, z: 0 }) };
}

function createLavaEngine(seed: number): {
  engine: CapytorioFactoryEngine;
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
  engine.attachVulcanusModule(new CapytorioLavaWorldKernel());
  return {
    engine,
    planetHost: {
      planetId: 'lava_world',
      getActivePlanetId: () => 'lava_world',
      placeOverlayTile: (gx, gz, tileId) =>
        engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok,
    },
  };
}

function createZappyEngine(seed: number): {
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
  kernel.setStormTimeSec(90);
  return {
    engine,
    kernel,
    planetHost: {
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
    },
  };
}

function countOutputItem(engine: CapytorioFactoryEngine, itemId: string): number {
  let total = 0;
  for (const m of engine.getMachineListReadonly()) {
    total += m.outputBuffer[itemId] ?? 0;
    if (m.holdingItem === itemId) total += 1;
  }
  return total;
}

function assertNoSolidOreOverlap(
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

function assertZeroDryOnLiquid(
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

function assertZeroFluidMixing(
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

function runRunnerToCompletion(
  engine: CapytorioFactoryEngine,
  runner: CapytorioLavaTutorialRunner | CapytorioZappyTutorialRunner,
  maxSimSeconds: number,
  dt: number = 0.1
): void {
  runner.setSpeed(4);
  runner.start();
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

function assertNoLongUnbranchedSurfacePipes(
  engine: CapytorioFactoryEngine,
  label: string,
  maxRunLimit = 4
): void {
  const pipes = engine.getMachineListReadonly().filter((m) => m.variantItemId === 'pipe');
  const byCoord = new Map<string, (typeof pipes)[number]>();
  for (const p of pipes) byCoord.set(`${p.gx},${p.gz}`, p);
  const isFluidNeighbor = (gx: number, gz: number): boolean => {
    const nb = engine.getMachineAt(gx, gz);
    if (!nb) return false;
    return (
      nb.variantItemId === 'pipe' ||
      nb.variantItemId === 'pipe_to_ground' ||
      (Array.isArray(nb.fluidBoxes) && nb.fluidBoxes.length > 0)
    );
  };
  let maxRun = 0;
  for (const p of pipes) {
    if (!byCoord.has(`${p.gx - 1},${p.gz}`)) {
      let run = 0;
      let x = p.gx;
      while (byCoord.has(`${x},${p.gz}`)) {
        if (!isFluidNeighbor(x, p.gz - 1) && !isFluidNeighbor(x, p.gz + 1)) {
          run++;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
        x++;
      }
    }
    if (!byCoord.has(`${p.gx},${p.gz - 1}`)) {
      let run = 0;
      let z = p.gz;
      while (byCoord.has(`${p.gx},${z}`)) {
        if (!isFluidNeighbor(p.gx - 1, z) && !isFluidNeighbor(p.gx + 1, z)) {
          run++;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
        z++;
      }
    }
  }
  assert.ok(
    maxRun <= maxRunLimit,
    `${label}: found ${maxRun} consecutive unbranched surface pipes (expected <= ${maxRunLimit})`
  );
}

function runLavaMultiSeedTest(seed: number): void {
  const { engine, planetHost } = createLavaEngine(seed);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  try {
    runRunnerToCompletion(engine, runner, 260, 0.1);
    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Lava World seed ${seed} failed: status=${snap.status} blocked=${snap.blockedReason} detail=${snap.actionDetail}`
    );
    simulateEngineUntil(
      engine,
      () => countOutputItem(engine, 'metallurgic_science_pack') > 0,
      260
    );
    assert.ok(
      countOutputItem(engine, 'metallurgic_science_pack') > 0,
      `Lava World seed ${seed} produced 0 metallurgic_science_pack`
    );
    assertNoSolidOreOverlap(engine, `Lava seed ${seed}`);
    assertNoLongUnbranchedSurfacePipes(engine, `Lava seed ${seed}`);
    assertZeroDryOnLiquid(engine, `Lava seed ${seed}`, new Set(['lava', 'lava-hot']));
    assertZeroFluidMixing(
      engine,
      ['lava', 'sulfuric_acid', 'steam', 'molten_iron', 'molten_copper'],
      `Lava seed ${seed}`
    );
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
}

function runZappyMultiSeedTest(seed: number, fullLightningStrikeAudit: boolean): void {
  const { engine, kernel, planetHost } = createZappyEngine(seed);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioZappyTutorialRunner(engine, host, planetHost);
  try {
    runRunnerToCompletion(engine, runner, 520, 0.1);
    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Zappy World seed ${seed} failed: status=${snap.status} blocked=${snap.blockedReason} detail=${snap.actionDetail}`
    );
    simulateEngineUntil(
      engine,
      () => countOutputItem(engine, 'electromagnetic_science_pack') > 0,
      520
    );
    assert.ok(
      countOutputItem(engine, 'electromagnetic_science_pack') > 0,
      `Zappy World seed ${seed} produced 0 electromagnetic_science_pack`
    );
    assertNoSolidOreOverlap(engine, `Zappy seed ${seed}`, true);
    assertNoLongUnbranchedSurfacePipes(engine, `Zappy seed ${seed}`);
    assertZeroDryOnLiquid(
      engine,
      `Zappy seed ${seed}`,
      new Set(['oil-ocean-shallow', 'oil-ocean-deep', 'heavy_oil'])
    );
    assertZeroFluidMixing(
      engine,
      ['heavy_oil', 'water', 'light_oil', 'holmium_solution', 'electrolyte'],
      `Zappy seed ${seed}`
    );
    if (fullLightningStrikeAudit) {
      for (const m of engine.getMachineListReadonly()) {
        if (m.variantItemId === 'lightning_rod' || m.variantItemId === 'lightning_collector') {
          continue;
        }
        const strike = kernel.triggerLightningStrikeAt(engine, m.gx, m.gz);
        assert.ok(
          strike.protectedByMachineId !== null && strike.stunnedMachineId === null,
          `Seed ${seed} strike on ${m.variantItemId} at (${m.gx},${m.gz}) was unprotected`
        );
      }
    }
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
}

const ZAPPY_SEED1337_CHECKPOINT_SCHEMA_VERSION = 'capytorio-zappy-seed1337-cp-v1';

interface SerializedZappyCheckpoint {
  schemaVersion: string;
  saveJson: string;
}

let cachedZappySeed1337Completed: SerializedZappyCheckpoint | null = null;

function loadDiskZappyCheckpoint(name: string): SerializedZappyCheckpoint | null {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return null;
  try {
    const raw = fs.readFileSync(path.join(dir, `${name}.json`), 'utf8');
    const parsed = JSON.parse(raw) as Partial<SerializedZappyCheckpoint>;
    if (
      parsed &&
      parsed.schemaVersion === ZAPPY_SEED1337_CHECKPOINT_SCHEMA_VERSION &&
      typeof parsed.saveJson === 'string'
    ) {
      return parsed as SerializedZappyCheckpoint;
    }
  } catch {
    // Cache miss, stale schemaVersion, or concurrent shard hasn't finished writing yet
  }
  return null;
}

function saveDiskZappyCheckpoint(name: string, cp: SerializedZappyCheckpoint): void {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = path.join(dir, `${name}.${process.pid}.${Date.now()}.tmp`);
    const finalPath = path.join(dir, `${name}.json`);
    fs.writeFileSync(tmpPath, JSON.stringify(cp), 'utf8');
    fs.renameSync(tmpPath, finalPath);
  } catch {
    // Non-fatal: concurrent shard race or read-only tmpdir
  }
}

import {
  loadSharedPlanetCheckpoint,
  saveSharedPlanetCheckpoint,
  simulateEngineUntil,
} from '../CapytorioTutorialTestHelpers';

function cloneZappySeed1337Completed(): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioZappyWorldKernel;
  planetHost: PlanetTutorialHost;
} {
  if (!cachedZappySeed1337Completed) {
    cachedZappySeed1337Completed = loadDiskZappyCheckpoint('zappy-seed1337-completed');
    if (!cachedZappySeed1337Completed) {
      const shared = loadSharedPlanetCheckpoint('zappy_world', 1337);
      if (shared) {
        cachedZappySeed1337Completed = {
          schemaVersion: ZAPPY_SEED1337_CHECKPOINT_SCHEMA_VERSION,
          saveJson: shared.saveJson,
        };
      }
    }
  }
  if (!cachedZappySeed1337Completed) {
    const { engine, planetHost } = createZappyEngine(1337);
    const host = createHeadlessStarterHost();
    const runner = new CapytorioZappyTutorialRunner(engine, host, planetHost);
    try {
      runRunnerToCompletion(engine, runner, 520, 0.1);
      assert.equal(
        runner.getStatus(),
        'completed',
        'Checkpoint Zappy seed 1337 must complete cleanly'
      );
      simulateEngineUntil(
        engine,
        () => countOutputItem(engine, 'electromagnetic_science_pack') > 0,
        520
      );
      const emCount = countOutputItem(engine, 'electromagnetic_science_pack');
      assert.ok(
        emCount > 0,
        'Checkpoint Zappy seed 1337 must have live electromagnetic_science_pack output'
      );
      const recyclers = engine
        .getMachineListReadonly()
        .filter((m) => m.variantItemId === 'recycler');
      assert.ok(
        recyclers.length >= 5,
        `Checkpoint Zappy seed 1337 must have >= 5 recyclers, got ${recyclers.length}`
      );
      assertZeroFluidMixing(
        engine,
        ['heavy_oil', 'water', 'light_oil', 'holmium_solution', 'electrolyte'],
        'Checkpoint Zappy seed 1337'
      );
      const saveJson = JSON.stringify(engine.serialize());
      cachedZappySeed1337Completed = {
        schemaVersion: ZAPPY_SEED1337_CHECKPOINT_SCHEMA_VERSION,
        saveJson,
      };
      saveDiskZappyCheckpoint('zappy-seed1337-completed', cachedZappySeed1337Completed);
      saveSharedPlanetCheckpoint('zappy_world', { saveJson, scienceCount: emCount }, 1337);
    } finally {
      runner.stop();
    }
  }
  const cloned = createZappyEngine(1337);
  cloned.engine.hydrate(JSON.parse(cachedZappySeed1337Completed.saveJson));
  cloned.engine.freeBuildMode = false;
  cloned.engine.ufoDockedOnLandingPad = false;
  cloned.kernel.setStormTimeSec(90);
  return cloned;
}

test('F13-T1-03a: Lava World multi-seed adaptation on seed 42', () => {
  runLavaMultiSeedTest(42);
});

test('F13-T1-03b: Lava World multi-seed adaptation on seed 2026', () => {
  runLavaMultiSeedTest(2026);
});

test('F13-T1-03c: Lava World multi-seed adaptation on seed 424242 (far lava shore d=127t)', () => {
  runLavaMultiSeedTest(424242);
});

test('F13-T1-04 & F13-T2-04: Lava World seed 1337 full 120s steady-state stone-drain & survival power soak', () => {
  const { engine, planetHost } = createLavaEngine(1337);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  let runner2: CapytorioLavaTutorialRunner | null = null;
  try {
    runRunnerToCompletion(engine, runner, 240, 0.1);
    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed');
    simulateEngineUntil(
      engine,
      () => countOutputItem(engine, 'metallurgic_science_pack') > 0 && engine.powerSupplyMw > 0,
      240
    );
    const lavaSciCount = countOutputItem(engine, 'metallurgic_science_pack');
    assert.ok(lavaSciCount > 0);
    saveSharedPlanetCheckpoint(
      'lava_world',
      { saveJson: JSON.stringify(engine.serialize()), scienceCount: lavaSciCount },
      1337
    );
    const steamTurbine = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'steam_turbine');
    assert.ok(steamTurbine, 'Expected steam_turbine');
    const turbineSteam = engine.fluidNetwork
      .getMachineFluidSnapshots(steamTurbine.id)
      .find((b) => b.fluidId === 'steam' && b.amount > 0);
    assert.ok(turbineSteam && engine.powerSupplyMw > 0, 'Expected steam_turbine generating > 0 MW from live steam');
    const html = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: snap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.ok(html.includes('Metallurgic') && html.includes('Solar 400%') && html.includes('Foundries 4'));

    engine.freeBuildMode = false;
    engine.ufoDockedOnLandingPad = false;
    for (let i = 0; i < 600; i++) engine.step(0.1);
    const midPacks = countOutputItem(engine, 'metallurgic_science_pack');
    for (let i = 0; i < 600; i++) engine.step(0.1);
    const endPacks = countOutputItem(engine, 'metallurgic_science_pack');
    assert.ok(endPacks > midPacks, `Expected growth during second 60s (mid=${midPacks}, end=${endPacks})`);
    assert.ok(engine.powerEfficiency >= 0.99, `Expected powerEfficiency >= 0.99, got ${engine.powerEfficiency}`);
    for (const m of engine.getMachineListReadonly()) {
      if (m.recipeId === 'molten_iron_from_lava' || m.recipeId === 'molten_copper_from_lava') {
        assert.ok((m.outputBuffer['stone'] ?? 0) < 45);
      }
    }

    // F13-T1-05 live idempotent re-run on completed factory
    const countBefore = engine.getMachineListReadonly().length;
    runner2 = new CapytorioLavaTutorialRunner(engine, host, planetHost);
    runRunnerToCompletion(engine, runner2, 10, 0.1);
    assert.equal(runner2.getStatus(), 'completed');
    assert.equal(engine.getMachineListReadonly().length, countBefore);
  } finally {
    runner.stop();
    runner2?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F14-T1-04: Zappy World seed 1337 full 180s storm harvest & calm-phase accumulator survival', () => {
  let runner2: CapytorioZappyTutorialRunner | null = null;
  try {
    const { engine, kernel, planetHost } = cloneZappySeed1337Completed();
    // F14-T1-05 live idempotent re-run + completed DirectorBar markup on hydrated completed factory
    const countBefore = engine.getMachineListReadonly().length;
    runner2 = new CapytorioZappyTutorialRunner(engine, createHeadlessStarterHost(), planetHost);
    runRunnerToCompletion(engine, runner2, 10, 0.1);
    const rerunSnap = runner2.getSnapshot();
    assert.equal(rerunSnap.status, 'completed');
    assert.equal(engine.getMachineListReadonly().length, countBefore);
    const html = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: rerunSnap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.ok(html.includes('Electromagnetic') && html.includes('Shield 100%'));
    runner2.stop();

    engine.freeBuildMode = false;
    engine.ufoDockedOnLandingPad = false;
    kernel.setStormTimeSec(90);
    const harvestedBefore = kernel.getTelemetry().totalEnergyHarvestedMj;
    const startPacks = countOutputItem(engine, 'electromagnetic_science_pack');
    let minCalmPowerEff = 1.0;
    for (let step = 0; step < 1800; step++) {
      engine.step(0.1);
      if (step === 899) {
        assert.ok(
          kernel.getTelemetry().totalEnergyHarvestedMj > harvestedBefore,
          'Expected lightning energy harvested during 90s active storm phase'
        );
      }
      if (step >= 900 && engine.powerEfficiency < minCalmPowerEff) {
        minCalmPowerEff = engine.powerEfficiency;
      }
    }
    const endPacks = countOutputItem(engine, 'electromagnetic_science_pack');
    assert.ok(
      endPacks > startPacks,
      `Expected sustained electromagnetic_science_pack production across 180s storm/calm cycle (start=${startPacks}, end=${endPacks})`
    );
    assert.ok(minCalmPowerEff >= 0.99, `Expected calm powerEfficiency >= 0.99, got ${minCalmPowerEff}`);
    assert.equal(kernel.getTelemetry().totalUnprotectedStuns, 0);
  } finally {
    runner2?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F14-T2-01: Zappy World seed 1337 prolonged 500-scrap surge anti-deadlock soak', () => {
  try {
    const { engine, kernel } = cloneZappySeed1337Completed();
    const recyclers = engine.getMachineListReadonly().filter((m) => m.variantItemId === 'recycler');
    assert.ok(recyclers.length >= 5, `Expected >= 5 recyclers, got ${recyclers.length}`);
    const primaryRecyclers = recyclers.slice(0, 2);
    kernel.setStormTimeSec(90);
    let scrapRemaining = 500;
    let midPacks = 0;
    let minCalmPowerEff = 1.0;
    for (let step = 0; step < 1800; step++) {
      if (scrapRemaining > 0 && step % 13 === 0) {
        for (const pr of primaryRecyclers) {
          if (scrapRemaining > 0 && (pr.inputBuffer['scrap'] ?? 0) < 10) {
            const add = Math.min(2, scrapRemaining);
            pr.inputBuffer['scrap'] = (pr.inputBuffer['scrap'] ?? 0) + add;
            scrapRemaining -= add;
          }
        }
      }
      engine.step(0.1);
      if (step === 899) {
        midPacks = countOutputItem(engine, 'electromagnetic_science_pack');
      }
      if (step >= 900 && engine.powerEfficiency < minCalmPowerEff) {
        minCalmPowerEff = engine.powerEfficiency;
      }
    }
    const endPacks = countOutputItem(engine, 'electromagnetic_science_pack');
    assert.equal(scrapRemaining, 0, 'All 500 surge scrap should have been ingested by primary recyclers');
    assert.ok(
      endPacks > midPacks,
      `Expected electromagnetic_science_pack to strictly increase during second 90s of 500-scrap surge (mid=${midPacks}, end=${endPacks})`
    );
    assert.ok(minCalmPowerEff >= 0.99, `Expected calm powerEfficiency >= 0.99, got ${minCalmPowerEff}`);
    for (const pr of primaryRecyclers) {
      assert.notEqual(engine.inspectTileAt(pr.gx, pr.gz)?.machine?.status, 'Full');
    }
    assert.equal(kernel.getTelemetry().totalUnprotectedStuns, 0);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F14-T1-03a & F14-T2-02: Zappy World multi-seed island adaptation & full lightning audit on seed 42', () => {
  runZappyMultiSeedTest(42, true);
});

test('F14-T1-03b: Zappy World multi-seed island adaptation on seed 2026', () => {
  runZappyMultiSeedTest(2026, false);
});

test('F14-T1-03c: Zappy World multi-seed island adaptation on seed 13371337 (15x15 max square)', () => {
  runZappyMultiSeedTest(13371337, false);
});

test('F13-T2-05: Lava World mid-run abort/reset and seed 42 serialize/hydrate 30s crafting continuity', () => {
  const { engine, planetHost } = createLavaEngine(42);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  let runnerFresh: CapytorioLavaTutorialRunner | null = null;
  try {
    // Part A: Mid-run abort halfway through placement -> stop() + blank reset leaves 0 machines
    runner.setSpeed(4);
    runner.start();
    for (let i = 0; i < 12 && runner.getStatus() === 'running'; i++) {
      runner.tick(0.25);
      if (runner.getSnapshot().machinesPlaced >= 20) break;
    }
    assert.ok(
      runner.getSnapshot().machinesPlaced >= 10,
      `Expected mid-run placement progress before abort, got ${runner.getSnapshot().machinesPlaced}`
    );
    runner.stop();
    assert.equal(runner.getStatus(), 'idle');
    engine.resetToBlankStarterField();
    assert.equal(engine.getMachineListReadonly().length, 0);
    // resetToBlankStarterField() clears unlockedTechs; restore planetary tech unlocks for Part B fresh run
    for (const tid of TECH_BY_ID.keys()) engine.unlockedTechs.add(tid);

    // Part B: Fresh seed 42 completion -> serialize -> hydrate into fresh engine -> 30s live crafting continuity
    runnerFresh = new CapytorioLavaTutorialRunner(engine, host, planetHost);
    runRunnerToCompletion(engine, runnerFresh, 260, 0.1);
    assert.equal(
      runnerFresh.getStatus(),
      'completed',
      `Lava World seed 42 fresh run failed: ${runnerFresh.getSnapshot().blockedReason}`
    );
    simulateEngineUntil(
      engine,
      () => countOutputItem(engine, 'metallurgic_science_pack') > 0,
      260
    );
    assert.ok(
      countOutputItem(engine, 'metallurgic_science_pack') > 0,
      'Expected metallurgic_science_pack > 0 before serialization'
    );
    const machineCountBefore = engine.getMachineListReadonly().length;
    const serialized = engine.serialize();
    runnerFresh.stop();

    const fresh = createLavaEngine(42);
    fresh.engine.hydrate(serialized);
    fresh.engine.freeBuildMode = false;
    fresh.engine.ufoDockedOnLandingPad = false;
    assert.equal(
      fresh.engine.getMachineListReadonly().length,
      machineCountBefore,
      'Hydrated Lava World engine must restore exact machine count with zero orphaned entities'
    );
    const beforePacks = countOutputItem(fresh.engine, 'metallurgic_science_pack');
    for (let i = 0; i < 300; i++) {
      fresh.engine.step(0.1);
    }
    const afterPacks = countOutputItem(fresh.engine, 'metallurgic_science_pack');
    assert.ok(
      afterPacks > beforePacks,
      `Expected hydrated Lava World seed 42 factory to grow metallurgic_science_pack over 30s (before=${beforePacks}, after=${afterPacks})`
    );
    assert.ok(
      fresh.engine.powerEfficiency >= 0.99,
      `Expected hydrated Lava World powerEfficiency >= 0.99, got ${fresh.engine.powerEfficiency}`
    );
  } finally {
    runner.stop();
    runnerFresh?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});
