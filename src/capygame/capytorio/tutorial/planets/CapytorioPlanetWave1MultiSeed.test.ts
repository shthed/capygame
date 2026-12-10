import { before, test } from 'node:test';
import assert from 'node:assert/strict';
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
    assert.ok(
      countOutputItem(engine, 'metallurgic_science_pack') > 0,
      `Lava World seed ${seed} produced 0 metallurgic_science_pack`
    );
    assertNoSolidOreOverlap(engine, `Lava seed ${seed}`);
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
    assert.ok(
      countOutputItem(engine, 'electromagnetic_science_pack') > 0,
      `Zappy World seed ${seed} produced 0 electromagnetic_science_pack`
    );
    assertNoSolidOreOverlap(engine, `Zappy seed ${seed}`, true);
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

test('F13-T1-03a: Lava World multi-seed adaptation on seed 42', () => {
  runLavaMultiSeedTest(42);
});

test('F13-T1-03b: Lava World multi-seed adaptation on seed 2026', () => {
  runLavaMultiSeedTest(2026);
});

test('F13-T1-03c: Lava World multi-seed adaptation on seed 424242 (far lava shore d=127t)', () => {
  runLavaMultiSeedTest(424242);
});

test('F13-T1-04 & F13-T2-01: Lava World seed 1337 full 120s steady-state stone-drain & power soak', () => {
  const { engine, planetHost } = createLavaEngine(1337);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioLavaTutorialRunner(engine, host, planetHost);
  try {
    runRunnerToCompletion(engine, runner, 240, 0.1);
    assert.equal(runner.getStatus(), 'completed');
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
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F14-T1-04 & F14-T2-01: Zappy World seed 1337 full 180s storm/calm + 500-scrap surge anti-deadlock soak', () => {
  const { engine, kernel, planetHost } = createZappyEngine(1337);
  const host = createHeadlessStarterHost();
  const runner = new CapytorioZappyTutorialRunner(engine, host, planetHost);
  try {
    runRunnerToCompletion(engine, runner, 520, 0.1);
    assert.equal(runner.getStatus(), 'completed');
    engine.freeBuildMode = false;
    engine.ufoDockedOnLandingPad = false;
    const recyclers = engine.getMachineListReadonly().filter((m) => m.variantItemId === 'recycler');
    const primaryRecyclers = recyclers.slice(0, 2);
    kernel.setStormTimeSec(90);
    const harvestedBefore = kernel.getTelemetry().totalEnergyHarvestedMj;
    const startPacks = countOutputItem(engine, 'electromagnetic_science_pack');
    let scrapRemaining = 500;
    let minCalmPowerEff = 1.0;
    for (let step = 0; step < 1800; step++) {
      if (scrapRemaining > 0 && step % 7 === 0) {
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
        assert.ok(kernel.getTelemetry().totalEnergyHarvestedMj > harvestedBefore);
      }
      if (step >= 900 && engine.powerEfficiency < minCalmPowerEff) {
        minCalmPowerEff = engine.powerEfficiency;
      }
    }
    const endPacks = countOutputItem(engine, 'electromagnetic_science_pack');
    assert.equal(scrapRemaining, 0);
    assert.ok(
      endPacks >= startPacks + 2,
      `Expected sustained electromagnetic_science_pack growth across 180s 500-scrap surge (start=${startPacks}, end=${endPacks})`
    );
    assert.ok(minCalmPowerEff >= 0.99, `Expected calm powerEfficiency >= 0.99, got ${minCalmPowerEff}`);
    for (const pr of primaryRecyclers) {
      assert.notEqual(engine.inspectTileAt(pr.gx, pr.gz)?.machine?.status, 'Full');
    }
    assert.equal(kernel.getTelemetry().totalUnprotectedStuns, 0);
  } finally {
    runner.stop();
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
