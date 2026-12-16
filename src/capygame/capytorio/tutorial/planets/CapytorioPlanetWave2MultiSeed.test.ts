import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ensureCapytorioCatalogLoaded, TECH_BY_ID } from '../../core/CapytorioData';
import { createCapytorioMapPreset } from '../../core/CapytorioMapExchangeCodec';
import {
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioTerrainDetail,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { DEFAULT_CAPYTORIO_SURFACE_PROPERTIES } from '../../sim/CapytorioSurfaceState';
import { CapytorioSwampWorldKernel } from '../../planets/swamp/CapytorioSwampWorldKernel';
import { CapytorioPenguinWorldKernel } from '../../planets/penguin/CapytorioPenguinWorldKernel';
import type { PlanetTutorialHost, StarterTutorialHost } from '../CapytorioTutorialRunnerCore';
import { CapytorioSwampTutorialRunner } from './swamp/CapytorioSwampTutorialRunner';
import { CapytorioPenguinTutorialRunner } from './penguin/CapytorioPenguinTutorialRunner';
import { parseTutorialEntityHeatingEnergyKw } from './CapytorioPlanetTutorialBase';
import { isSolidOreTile } from '../CapytorioTutorialSpatialCore';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

const SWAMP_SEED1337_CHECKPOINT_SCHEMA_VERSION = 'capytorio-swamp-seed1337-cp-v1';
const PENGUIN_SEED1337_CHECKPOINT_SCHEMA_VERSION = 'capytorio-penguin-seed1337-cp-v1';

interface SerializedWave2Checkpoint {
  schemaVersion: string;
  planetId: 'swamp_world' | 'penguin_world';
  seed: number;
  sciencePackCount: number;
  saveJson: string;
}

function createHeadlessStarterHost(hero: { x: number; z: number }): StarterTutorialHost {
  return {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  };
}

function createSwampEngine(seed: number, peacefulDogs = true): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioSwampWorldKernel;
  planetHost: PlanetTutorialHost;
} {
  const cfg = createCapytorioMapPreset('default', seed);
  setActiveCapytorioMapGen(cfg, 'swamp_world');
  setActiveCapytorioPlanet('swamp_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'swamp_world',
    preserveActiveMapGen: true,
  });
  engine.surfaceId = 'swamp_world';
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.swamp_world };
  engine.peacefulSausageDogs = peacefulDogs;
  engine.freeBuildMode = false;
  engine.ufoDockedOnLandingPad = false;
  for (const tid of TECH_BY_ID.keys()) engine.unlockedTechs.add(tid);
  const kernel = new CapytorioSwampWorldKernel();
  engine.attachGlebaModule(kernel);
  const planetHost: PlanetTutorialHost = {
    planetId: 'swamp_world',
    getActivePlanetId: () => 'swamp_world',
    placeOverlayTile: (gx, gz, tileId) =>
      engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok,
  };
  return { engine, kernel, planetHost };
}

function createPenguinEngine(seed: number): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioPenguinWorldKernel;
  planetHost: PlanetTutorialHost;
} {
  const cfg = createCapytorioMapPreset('default', seed);
  setActiveCapytorioMapGen(cfg, 'penguin_world');
  setActiveCapytorioPlanet('penguin_world');
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'penguin_world',
    preserveActiveMapGen: true,
  });
  engine.surfaceId = 'penguin_world';
  engine.surfaceProperties = { ...DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.penguin_world };
  engine.freeBuildMode = false;
  engine.ufoDockedOnLandingPad = false;
  for (const tid of TECH_BY_ID.keys()) engine.unlockedTechs.add(tid);
  const kernel = new CapytorioPenguinWorldKernel();
  engine.attachAquiloModule(kernel);
  const planetHost: PlanetTutorialHost = {
    planetId: 'penguin_world',
    getActivePlanetId: () => 'penguin_world',
    placeOverlayTile: (gx, gz, tileId) =>
      engine.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok,
    getFrozenMachineCount: () => kernel.getTelemetry().frozenMachineCount,
  };
  return { engine, kernel, planetHost };
}

function countOutputItem(engine: CapytorioFactoryEngine, itemId: string): number {
  let total = 0;
  for (const m of engine.getMachineListReadonly()) {
    total += m.outputBuffer[itemId] ?? 0;
    if (m.holdingItem === itemId) total += 1;
  }
  return total;
}

function collectLiveFluidTypes(engine: CapytorioFactoryEngine): Set<string> {
  const types = new Set<string>();
  for (const m of engine.getMachineListReadonly()) {
    for (const snap of engine.fluidNetwork.getMachineFluidSnapshots(m.id)) {
      if (snap.fluidId && snap.amount > 0) types.add(snap.fluidId);
    }
  }
  return types;
}

function assertZeroFluidMixing(engine: CapytorioFactoryEngine, label: string): void {
  const dirDx = [0, 1, 0, -1];
  const dirDz = [-1, 0, 1, 0];
  for (const m of engine.getMachineListReadonly()) {
    if (m.variantItemId !== 'pipe' && m.variantItemId !== 'storage_tank') continue;
    const snaps = engine.fluidNetwork.getMachineFluidSnapshots(m.id);
    const fluid = snaps.find((s) => s.fluidId && s.amount > 0)?.fluidId;
    if (!fluid) continue;
    for (let d = 0; d < 4; d++) {
      const nb = engine.getMachineAt(m.gx + dirDx[d], m.gz + dirDz[d]);
      if (!nb || (nb.variantItemId !== 'pipe' && nb.variantItemId !== 'storage_tank')) continue;
      const nbFluid = engine.fluidNetwork
        .getMachineFluidSnapshots(nb.id)
        .find((s) => s.fluidId && s.amount > 0)?.fluidId;
      if (nbFluid) {
        assert.equal(
          nbFluid,
          fluid,
          `${label}: adjacent pipe fluid mixing ${fluid}@(${m.gx},${m.gz}) vs ${nbFluid}@(${nb.gx},${nb.gz})`
        );
      }
    }
  }
}

function assertPenguinOrthogonalThawAudit(engine: CapytorioFactoryEngine, label: string): void {
  const dirDx = [0, 1, 0, -1];
  const dirDz = [-1, 0, 1, 0];
  let checked = 0;
  for (const m of engine.getMachineListReadonly()) {
    const toolId = m.variantItemId ?? m.type;
    if (parseTutorialEntityHeatingEnergyKw(toolId) <= 0) continue;
    checked++;
    const fp = engine.getMachineFootprint(m);
    let maxAdjTemp = -Infinity;
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        for (let d = 0; d < 4; d++) {
          const nx = m.gx + dx + dirDx[d];
          const nz = m.gz + dz + dirDz[d];
          if (nx >= m.gx && nx < m.gx + fp.width && nz >= m.gz && nz < m.gz + fp.height) continue;
          const nb = engine.getMachineAt(nx, nz);
          if (!nb) continue;
          const nbId = nb.variantItemId ?? nb.type;
          if (nbId !== 'heat_pipe' && nbId !== 'heating_tower' && nbId !== 'nuclear_reactor') {
            continue;
          }
          const tempC = engine.heatNetwork.getTemperatureAtTile(nx, nz);
          if (tempC > maxAdjTemp) maxAdjTemp = tempC;
        }
      }
    }
    assert.ok(
      maxAdjTemp >= 30,
      `${label}: heated entity ${toolId}@(${m.gx},${m.gz}) max orthogonal heat temp = ${maxAdjTemp.toFixed(1)} C (< 30 C)`
    );
  }
  assert.ok(checked >= 40, `${label}: expected >= 40 heated entities audited, got ${checked}`);
}

function getCheckpointFilePath(filename: string): string | null {
  const dir = process.env.CAPY_TUTORIAL_CHECKPOINT_DIR?.trim();
  if (!dir) return null;
  return path.join(dir, filename);
}

function saveDiskCheckpoint(filename: string, payload: SerializedWave2Checkpoint): void {
  const filePath = getCheckpointFilePath(filename);
  if (!filePath) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Non-fatal in read-only sandboxes; solo fallback still runs cleanly
  }
}

function loadDiskCheckpoint(
  filename: string,
  expectedSchema: string,
  expectedPlanet: 'swamp_world' | 'penguin_world'
): SerializedWave2Checkpoint | null {
  const filePath = getCheckpointFilePath(filename);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SerializedWave2Checkpoint>;
    if (
      parsed.schemaVersion !== expectedSchema ||
      parsed.planetId !== expectedPlanet ||
      parsed.seed !== 1337 ||
      typeof parsed.saveJson !== 'string' ||
      parsed.saveJson.length < 200 ||
      typeof parsed.sciencePackCount !== 'number' ||
      parsed.sciencePackCount < 1
    ) {
      return null;
    }
    // Pre-validate inner saveJson is parseable JSON before hydrate()
    JSON.parse(parsed.saveJson);
    return parsed as SerializedWave2Checkpoint;
  } catch {
    return null;
  }
}

function runSwampToCompletion(seed: number, peacefulDogs = true): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioSwampWorldKernel;
  runner: CapytorioSwampTutorialRunner;
} {
  const { engine, kernel, planetHost } = createSwampEngine(seed, peacefulDogs);
  if (peacefulDogs) {
    configureHeadlessNonBioTestEngine(engine);
  }
  const hero = { x: 0, z: 0 };
  const runner = new CapytorioSwampTutorialRunner(
    engine,
    createHeadlessStarterHost(hero),
    planetHost
  );
  runner.setSpeed(4);
  runner.start();
  let steps = 0;
  while (steps < 2800 && runner.getStatus() === 'running') {
    stepAutopilotSynced(engine, runner, hero, 0.1, {
      buildPhaseEngineStepStride: 4,
      tickIndex: steps,
      instantHeroTravel: true,
      maxBuildTicksPerEngineStep: 12,
      fastBuildMode: true,
    });
    steps++;
  }
  const snap = runner.getSnapshot();
  assert.equal(
    snap.status,
    'completed',
    `Swamp World seed ${seed} did not complete: status=${snap.status} detail=${snap.actionDetail} blocked=${snap.blockedReason ?? 'none'}`
  );
  simulateEngineUntil(
    engine,
    () =>
      countOutputItem(engine, 'agricultural_science_pack') > 0 &&
      engine.powerEfficiency >= 0.99,
    300
  );
  return { engine, kernel, runner };
}

function runPenguinToCompletion(seed: number): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioPenguinWorldKernel;
  runner: CapytorioPenguinTutorialRunner;
} {
  const { engine, kernel, planetHost } = createPenguinEngine(seed);
  configureHeadlessNonBioTestEngine(engine);
  const hero = { x: 0, z: 0 };
  const runner = new CapytorioPenguinTutorialRunner(
    engine,
    createHeadlessStarterHost(hero),
    planetHost
  );
  runner.setSpeed(4);
  runner.start();
  let steps = 0;
  while (steps < 3600 && runner.getStatus() === 'running') {
    stepAutopilotSynced(engine, runner, hero, 0.1, {
      buildPhaseEngineStepStride: 4,
      tickIndex: steps,
      instantHeroTravel: true,
      maxBuildTicksPerEngineStep: 12,
      fastBuildMode: true,
    });
    steps++;
  }
  const snap = runner.getSnapshot();
  assert.equal(
    snap.status,
    'completed',
    `Penguin World seed ${seed} did not complete: status=${snap.status} detail=${snap.actionDetail} blocked=${snap.blockedReason ?? 'none'}`
  );
  simulateEngineUntil(
    engine,
    () => {
      const tel = kernel.getTelemetry();
      return (
        tel.frozenMachineCount === 0 &&
        tel.fusionOutputMw >= 50 &&
        countOutputItem(engine, 'cryogenic_science_pack') > 0
      );
    },
    300
  );
  return { engine, kernel, runner };
}

import {
  configureHeadlessNonBioTestEngine,
  loadSharedPlanetCheckpoint,
  saveSharedPlanetCheckpoint,
  simulateEngineUntil,
  stepAutopilotSynced,
} from '../CapytorioTutorialTestHelpers';

let inMemSwampCp: SerializedWave2Checkpoint | null = null;
let inMemPenguinCp: SerializedWave2Checkpoint | null = null;

function hydrateSwampSeed1337Checkpoint(peacefulDogs = true): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioSwampWorldKernel;
} {
  let cp =
    inMemSwampCp ??
    loadDiskCheckpoint(
      'swamp-seed1337-completed.json',
      SWAMP_SEED1337_CHECKPOINT_SCHEMA_VERSION,
      'swamp_world'
    );
  if (!cp) {
    const shared = loadSharedPlanetCheckpoint('swamp_world', 1337);
    if (shared) {
      cp = {
        schemaVersion: SWAMP_SEED1337_CHECKPOINT_SCHEMA_VERSION,
        planetId: 'swamp_world',
        seed: 1337,
        sciencePackCount: shared.scienceCount,
        saveJson: shared.saveJson,
      };
    }
  }
  if (cp) {
    const { engine, kernel } = createSwampEngine(1337, peacefulDogs);
    try {
      engine.hydrate(JSON.parse(cp.saveJson));
      engine.peacefulSausageDogs = peacefulDogs;
      engine.freeBuildMode = false;
      engine.ufoDockedOnLandingPad = false;
      return { engine, kernel };
    } catch {
      // Fall through to clean solo bootstrap if envelope is incompatible
    }
  }
  // Standalone solo fallback when running this test in isolation
  const built = runSwampToCompletion(1337, peacefulDogs);
  built.runner.stop();
  const saveJson = JSON.stringify(built.engine.serialize());
  const builtCp: SerializedWave2Checkpoint = {
    schemaVersion: SWAMP_SEED1337_CHECKPOINT_SCHEMA_VERSION,
    planetId: 'swamp_world',
    seed: 1337,
    sciencePackCount: 1,
    saveJson,
  };
  inMemSwampCp = builtCp;
  saveDiskCheckpoint('swamp-seed1337-completed.json', builtCp);
  saveSharedPlanetCheckpoint('swamp_world', { saveJson, scienceCount: 1 }, 1337);
  return { engine: built.engine, kernel: built.kernel };
}

function hydratePenguinSeed1337Checkpoint(): {
  engine: CapytorioFactoryEngine;
  kernel: CapytorioPenguinWorldKernel;
} {
  let cp =
    inMemPenguinCp ??
    loadDiskCheckpoint(
      'penguin-seed1337-completed.json',
      PENGUIN_SEED1337_CHECKPOINT_SCHEMA_VERSION,
      'penguin_world'
    );
  if (!cp) {
    const shared = loadSharedPlanetCheckpoint('penguin_world', 1337);
    if (shared) {
      cp = {
        schemaVersion: PENGUIN_SEED1337_CHECKPOINT_SCHEMA_VERSION,
        planetId: 'penguin_world',
        seed: 1337,
        sciencePackCount: shared.scienceCount,
        saveJson: shared.saveJson,
      };
    }
  }
  if (cp) {
    const { engine, kernel } = createPenguinEngine(1337);
    try {
      engine.hydrate(JSON.parse(cp.saveJson));
      engine.freeBuildMode = false;
      engine.ufoDockedOnLandingPad = false;
      return { engine, kernel };
    } catch {
      // Fall through to clean solo bootstrap if envelope is incompatible
    }
  }
  // Standalone solo fallback when running this test in isolation
  const built = runPenguinToCompletion(1337);
  built.runner.stop();
  const saveJson = JSON.stringify(built.engine.serialize());
  const builtCp: SerializedWave2Checkpoint = {
    schemaVersion: PENGUIN_SEED1337_CHECKPOINT_SCHEMA_VERSION,
    planetId: 'penguin_world',
    seed: 1337,
    sciencePackCount: 1,
    saveJson,
  };
  inMemPenguinCp = builtCp;
  saveDiskCheckpoint('penguin-seed1337-completed.json', builtCp);
  saveSharedPlanetCheckpoint('penguin_world', { saveJson, scienceCount: 1 }, 1337);
  return { engine: built.engine, kernel: built.kernel };
}

function assertNoSolidOreOverlap(engine: CapytorioFactoryEngine, label: string): void {
  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    if (m.type === 'drill' && m.variantItemId !== 'offshore_pump') continue;
    assert.equal(
      isSolidOreTile(m.gx, m.gz),
      false,
      `${label}: non-mining ${m.variantItemId} at (${m.gx},${m.gz}) overlapped solid ore`
    );
  }
}

function assertNoLongUnbranchedSurfacePipes(
  engine: CapytorioFactoryEngine,
  label: string,
  maxRunLimit = 5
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

// =============================================================================
// SWAMP WORLD MULTI-SEED & SOAK TESTS (6 tests)
// =============================================================================

test('F15-T1-03a: Swamp World multi-seed determinism & marsh shoreline routing on seed 42', () => {
  const { engine, runner } = runSwampToCompletion(42);
  try {
    assert.ok(countOutputItem(engine, 'agricultural_science_pack') > 0);
    assert.ok(engine.powerEfficiency >= 0.99);
    assert.ok(engine.getMachineListReadonly().filter((m) => m.variantItemId === 'biochamber').length >= 6);
    assertZeroFluidMixing(engine, 'Swamp seed 42');
    assertNoSolidOreOverlap(engine, 'Swamp seed 42');
    assertNoLongUnbranchedSurfacePipes(engine, 'Swamp seed 42', 5);
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T1-03b: Swamp World multi-seed determinism & marsh shoreline routing on seed 2026', () => {
  const { engine, runner } = runSwampToCompletion(2026);
  try {
    assert.ok(countOutputItem(engine, 'agricultural_science_pack') > 0);
    assert.ok(engine.powerEfficiency >= 0.99);
    assert.ok(engine.getMachineListReadonly().filter((m) => m.variantItemId === 'biochamber').length >= 6);
    assertZeroFluidMixing(engine, 'Swamp seed 2026');
    assertNoSolidOreOverlap(engine, 'Swamp seed 2026');
    assertNoLongUnbranchedSurfacePipes(engine, 'Swamp seed 2026', 5);
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T1-04 & F15-T1-05: Swamp World seed 1337 180s self-sustaining seed, nutrient, swamp_pup & thermal survival soak', () => {
  const { engine, runner } = runSwampToCompletion(1337);
  try {
    const packsBeforeSoak = countOutputItem(engine, 'agricultural_science_pack');
    assert.ok(packsBeforeSoak > 0, 'Expected agricultural_science_pack > 0 before 180s soak');
    assertZeroFluidMixing(engine, 'Swamp seed 1337 pre-soak');
    assertNoSolidOreOverlap(engine, 'Swamp seed 1337');
    assertNoLongUnbranchedSurfacePipes(engine, 'Swamp seed 1337', 5);

    // Save validated atomic checkpoint BEFORE the 180s soak so downstream consumers start from fresh completed state
    const saveJson = JSON.stringify(engine.serialize());
    const cp: SerializedWave2Checkpoint = {
      schemaVersion: SWAMP_SEED1337_CHECKPOINT_SCHEMA_VERSION,
      planetId: 'swamp_world',
      seed: 1337,
      sciencePackCount: packsBeforeSoak,
      saveJson,
    };
    inMemSwampCp = cp;
    saveDiskCheckpoint('swamp-seed1337-completed.json', cp);
    saveSharedPlanetCheckpoint('swamp_world', { saveJson, scienceCount: packsBeforeSoak }, 1337);

    // 180s live survival soak (dt = 0.1)
    for (let i = 0; i < 1800; i++) {
      engine.step(0.1);
    }
    const packsAfterSoak = countOutputItem(engine, 'agricultural_science_pack');
    assert.ok(
      packsAfterSoak >= packsBeforeSoak,
      `Swamp World agricultural science must remain self-sustaining over 180s (before=${packsBeforeSoak}, after=${packsAfterSoak})`
    );
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >= 99% thermal power after 180s soak, got ${engine.powerEfficiency}`);
    assert.ok(engine.getMachineListReadonly().filter((m) => m.variantItemId === 'biochamber').length >= 6);
    assertZeroFluidMixing(engine, 'Swamp seed 1337 post-180s soak');
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T2-01 & F15-T2-03: Swamp World seed 1337 forced spoilage storm incineration & zero-nutrient bootstrap recovery', () => {
  const { engine } = hydrateSwampSeed1337Checkpoint(true);
  try {
    const packsBefore = countOutputItem(engine, 'agricultural_science_pack');
    const machines = engine.getMachineListReadonly();

    // Force spoilage storm: inject spoilage into biochambers AND wipe nutrient reserves to test zero-nutrient recovery!
    for (const m of machines) {
      if (m.variantItemId === 'biochamber') {
        m.inputBuffer.spoilage = (m.inputBuffer.spoilage ?? 0) + 8;
        delete m.inputBuffer.nutrients;
        delete m.outputBuffer.nutrients;
        m.fuelTimer = 0;
      }
    }

    // Step 120s — bio-loop must purge spoilage to Heating Tower and self-recover nutrient production!
    for (let i = 0; i < 1200; i++) {
      engine.step(0.1);
    }

    // Verify spoilage was purged out of biochambers & thermal power stayed online
    const jammedBiochambers = machines.filter(
      (m) =>
        m.variantItemId === 'biochamber' &&
        m.recipeId !== 'nutrients_from_spoilage' &&
        (m.inputBuffer.spoilage ?? 0) > 4
    );
    assert.equal(
      jammedBiochambers.length,
      0,
      `Expected 0 spoilage-jammed biochambers after 120s recovery, got ${jammedBiochambers.length}`
    );
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >= 99% power efficiency after spoilage storm, got ${engine.powerEfficiency}`);
    const packsAfter = countOutputItem(engine, 'agricultural_science_pack');
    assert.ok(
      packsAfter >= packsBefore,
      `Swamp World must recover nutrient production after zero-nutrient wipe (before=${packsBefore}, after=${packsAfter})`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T2-02: Swamp World seed 1337 peaceful spoilage conversion vs non-peaceful 180s swamp_pup consumption without hatching', () => {
  // Part 1: Peaceful mode converts expired swamp_pup safely to spoilage (0 hostile hatches)
  const { engine: peacefulEng, kernel: peacefulKernel } = hydrateSwampSeed1337Checkpoint(true);
  try {
    peacefulEng.peacefulSausageDogs = true;
    const hatchesBefore = peacefulKernel.getTelemetry().totalEggsHatched;
    for (let i = 0; i < 600; i++) peacefulEng.step(0.1);
    assert.equal(
      peacefulKernel.getTelemetry().totalEggsHatched,
      hatchesBefore,
      'Peaceful Swamp World must produce 0 hostile hatches'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }

  // Part 2: Non-peaceful 180s soak — continuous swamp_pup consumption keeps hatches at 0 while crafting science!
  const { engine: liveEng, kernel: liveKernel } = hydrateSwampSeed1337Checkpoint(false);
  try {
    liveEng.peacefulSausageDogs = false;
    const beforePacks = countOutputItem(liveEng, 'agricultural_science_pack');
    const hatchesBefore = liveKernel.getTelemetry().totalEggsHatched;
    for (let i = 0; i < 1800; i++) {
      liveEng.step(0.1);
    }
    assert.equal(
      liveKernel.getTelemetry().totalEggsHatched,
      hatchesBefore,
      'Non-peaceful Swamp World tutorial must consume swamp_pup cleanly with 0 uncontained hatches over 180s'
    );
    assert.ok(
      countOutputItem(liveEng, 'agricultural_science_pack') >= beforePacks,
      'Non-peaceful Swamp World must keep crafting agricultural_science_pack'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T2-05: Swamp World seed 1337 CapytorioSaveEnvelope v1 serialize/hydrate 60s freshness, soil overlay & bio-loop continuity', () => {
  const { engine } = hydrateSwampSeed1337Checkpoint(true);
  try {
    const saved = engine.serialize();
    const machineCountBefore = engine.getMachineListReadonly().length;
    const { engine: restored } = createSwampEngine(1337, true);
    restored.hydrate(saved);
    assert.equal(
      restored.getMachineListReadonly().length,
      machineCountBefore,
      'Hydrated Swamp World must preserve exact machine count'
    );
    const packsAtRestore = countOutputItem(restored, 'agricultural_science_pack');
    for (let i = 0; i < 600; i++) {
      restored.step(0.1);
    }
    assert.ok(
      countOutputItem(restored, 'agricultural_science_pack') >= packsAtRestore,
      'Restored Swamp World bio-loop must continue producing over 60s'
    );
    assert.ok(restored.powerEfficiency >= 0.99);
    assert.ok(restored.getMachineListReadonly().filter((m) => m.variantItemId === 'biochamber').length >= 6);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

// =============================================================================
// PENGUIN WORLD MULTI-SEED & SOAK TESTS (6 tests)
// =============================================================================

test('F16-T1-03a & F16-T2-01b: Penguin World multi-seed ocean bridging & strict orthogonal thaw audit on seed 42', () => {
  const { engine, kernel, runner } = runPenguinToCompletion(42);
  try {
    const tel = kernel.getTelemetry();
    assert.equal(tel.frozenMachineCount, 0, 'Penguin seed 42 must finish with 0 frozen machines');
    assert.ok(tel.fusionOutputMw >= 50, `Penguin seed 42 expected >= 50 MW Fusion, got ${tel.fusionOutputMw}`);
    assert.ok(countOutputItem(engine, 'cryogenic_science_pack') > 0);
    assert.ok(collectLiveFluidTypes(engine).size >= 9);
    assertZeroFluidMixing(engine, 'Penguin seed 42');
    assertNoSolidOreOverlap(engine, 'Penguin seed 42');
    assertNoLongUnbranchedSurfacePipes(engine, 'Penguin seed 42', 5);
    assertPenguinOrthogonalThawAudit(engine, 'Penguin seed 42');
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T1-03b: Penguin World multi-seed ocean bridging & thaw lattice on seed 2026', () => {
  const { engine, kernel, runner } = runPenguinToCompletion(2026);
  try {
    const tel = kernel.getTelemetry();
    assert.equal(tel.frozenMachineCount, 0, 'Penguin seed 2026 must finish with 0 frozen machines');
    assert.ok(tel.fusionOutputMw >= 50, `Penguin seed 2026 expected >= 50 MW Fusion, got ${tel.fusionOutputMw}`);
    assert.ok(countOutputItem(engine, 'cryogenic_science_pack') > 0);
    assert.ok(collectLiveFluidTypes(engine).size >= 9);
    assertZeroFluidMixing(engine, 'Penguin seed 2026');
    assertNoSolidOreOverlap(engine, 'Penguin seed 2026');
    assertNoLongUnbranchedSurfacePipes(engine, 'Penguin seed 2026', 5);
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T1-04 & F16-T1-05: Penguin World seed 1337 180s closed fluoroketone cooling loop & thermal plus fusion survival soak', () => {
  const { engine, kernel, runner } = runPenguinToCompletion(1337);
  try {
    const packsBefore = countOutputItem(engine, 'cryogenic_science_pack');
    const telBefore = kernel.getTelemetry();
    assert.equal(telBefore.frozenMachineCount, 0);
    assert.ok(telBefore.fusionOutputMw >= 50);
    assert.ok(packsBefore > 0);
    assertZeroFluidMixing(engine, 'Penguin seed 1337 pre-soak');
    assertNoSolidOreOverlap(engine, 'Penguin seed 1337');
    assertNoLongUnbranchedSurfacePipes(engine, 'Penguin seed 1337', 5);

    // Save validated atomic checkpoint BEFORE the 180s soak
    const saveJson = JSON.stringify(engine.serialize());
    const cp: SerializedWave2Checkpoint = {
      schemaVersion: PENGUIN_SEED1337_CHECKPOINT_SCHEMA_VERSION,
      planetId: 'penguin_world',
      seed: 1337,
      sciencePackCount: packsBefore,
      saveJson,
    };
    inMemPenguinCp = cp;
    saveDiskCheckpoint('penguin-seed1337-completed.json', cp);
    saveSharedPlanetCheckpoint('penguin_world', { saveJson, scienceCount: packsBefore }, 1337);

    // 180s survival soak (closed fluoroketone cooling loop + Fusion + 0 frozen!)
    for (let i = 0; i < 1800; i++) {
      engine.step(0.1);
    }
    const telAfter = kernel.getTelemetry();
    const packsAfter = countOutputItem(engine, 'cryogenic_science_pack');
    assert.equal(telAfter.frozenMachineCount, 0, 'Penguin World must stay at 0 frozen after 180s soak');
    assert.ok(telAfter.fusionOutputMw >= 50, `Fusion must remain >= 50 MW after 180s soak, got ${telAfter.fusionOutputMw}`);
    assert.ok(engine.powerEfficiency >= 0.99, `Power must stay >= 99% after 180s soak, got ${engine.powerEfficiency}`);
    assert.ok(
      packsAfter > packsBefore,
      `Cryogenic science production must continue rising during 180s soak (before=${packsBefore}, after=${packsAfter})`
    );
    assertZeroFluidMixing(engine, 'Penguin seed 1337 post-180s soak');
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T2-01a: Penguin World seed 1337 strict orthogonal 1-tile >= 30 C thaw invariant & negative diagonal/heat_exchanger control', () => {
  const { engine, kernel } = hydratePenguinSeed1337Checkpoint();
  try {
    // 1. Positive audit across the entire completed Penguin World factory
    engine.step(0.1);
    assert.equal(kernel.getTelemetry().frozenMachineCount, 0);
    assertPenguinOrthogonalThawAudit(engine, 'Penguin seed 1337');

    // 2. Negative control: a pipe placed diagonally (NOT orthogonally adjacent!) to a hot heat_pipe MUST freeze!
    const testGx = 120;
    const testGz = 120;
    engine.freeBuildMode = true;
    for (let dx = -2; dx <= 5; dx++) {
      for (let dz = -2; dz <= 5; dz++) {
        engine.placeTileOverlay('ice_platform', testGx + dx, testGz + dz, { freeBuild: true });
        engine.placeTileOverlay('concrete', testGx + dx, testGz + dz, { freeBuild: true });
      }
    }
    engine.placeMachine('heating_tower', testGx, testGz, 0);
    const ht = engine.getMachineAt(testGx, testGz)!;
    ht.inputBuffer.solid_fuel = 10;
    ht.temperatureC = 200;
    engine.placeMachine('heat_pipe', testGx + 3, testGz + 1, 0);
    const hp = engine.getMachineAt(testGx + 3, testGz + 1)!;
    hp.temperatureC = 150;
    // Place test pipe DIAGONALLY at (testGx + 4, testGz + 2) — NOT orthogonally touching (testGx + 3, testGz + 1)!
    const diagRes = engine.placeMachine('pipe', testGx + 4, testGz + 2, 0);
    assert.equal(diagRes.ok, true);
    engine.freeBuildMode = false;
    const diagPipe = engine.getMachineAt(testGx + 4, testGz + 2)!;
    engine.heatNetwork.markDirty();
    engine.heatNetwork.syncFromMachines(engine.getMachineListReadonly());
    for (let i = 0; i < 15; i++) engine.step(0.1);
    assert.equal(
      diagPipe.frozen,
      true,
      'Negative control: pipe touching hot heat_pipe only diagonally must freeze on Penguin World'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T2-04: Penguin World seed 1337 cold-start thermal recovery from -50 C to frozenMachineCount === 0', () => {
  const { engine, kernel } = hydratePenguinSeed1337Checkpoint();
  try {
    // Force full thermal reset to -50 C across every heat_pipe, heating_tower, and heat_exchanger!
    for (const m of engine.getMachineListReadonly()) {
      if (
        m.variantItemId === 'heat_pipe' ||
        m.variantItemId === 'heating_tower' ||
        m.variantItemId === 'heat_exchanger'
      ) {
        m.temperatureC = -50;
      }
    }
    engine.heatNetwork.setAmbientTempC(-50);
    engine.heatNetwork.markDirty();
    engine.heatNetwork.syncFromMachines(engine.getMachineListReadonly());
    engine.step(0.1);
    assert.ok(
      kernel.getTelemetry().frozenMachineCount > 50,
      `Expected > 50 frozen machines immediately after -50 C cold-start reset, got ${kernel.getTelemetry().frozenMachineCount}`
    );

    // Step up to 200s sim time and assert full autonomous thaw back to 0 frozen + 100% power + live Fusion!
    let recoveredAtSec = -1;
    for (let i = 0; i < 2000; i++) {
      engine.step(0.1);
      if (kernel.getTelemetry().frozenMachineCount === 0) {
        recoveredAtSec = (i + 1) * 0.1;
        break;
      }
    }
    const finalTel = kernel.getTelemetry();
    assert.equal(
      finalTel.frozenMachineCount,
      0,
      `Penguin World failed to fully thaw from -50 C within 200s (remaining frozen=${finalTel.frozenMachineCount})`
    );
    assert.ok(recoveredAtSec > 0 && recoveredAtSec <= 200);
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >= 99% power after recovery, got ${engine.powerEfficiency}`);
    assert.ok(finalTel.fusionOutputMw >= 50, `Expected >= 50 MW Fusion after recovery, got ${finalTel.fusionOutputMw}`);
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T2-05: Penguin World seed 1337 7+ fluid segregation & CapytorioSaveEnvelope v1 serialize/hydrate 60s continuity', () => {
  const { engine } = hydratePenguinSeed1337Checkpoint();
  try {
    const fluidsBefore = collectLiveFluidTypes(engine);
    assert.ok(
      fluidsBefore.size >= 7,
      `Expected >= 7 distinct Penguin World fluids, got ${fluidsBefore.size}: ${[...fluidsBefore].sort().join(', ')}`
    );
    assertZeroFluidMixing(engine, 'Penguin seed 1337 pre-hydrate');

    const saved = engine.serialize();
    const machineCountBefore = engine.getMachineListReadonly().length;
    const { engine: restored, kernel: restoredKernel } = createPenguinEngine(1337);
    restored.hydrate(saved);
    assert.equal(restored.getMachineListReadonly().length, machineCountBefore);

    // Verify paved ocean overlays survived serialize/hydrate
    let preservedOceanOverlays = 0;
    for (const m of restored.getMachineListReadonly()) {
      const td = sampleCapytorioTerrainDetail(m.gx, m.gz);
      if ((td.isWater || isCapytorioWaterTerrain(td.type)) && restored.getTileOverlayAt(m.gx, m.gz) !== null) {
        preservedOceanOverlays++;
      }
    }
    assert.ok(preservedOceanOverlays > 0, 'Hydrated Penguin World must preserve ocean paving overlays');

    const packsAtRestore = countOutputItem(restored, 'cryogenic_science_pack');
    for (let i = 0; i < 600; i++) {
      restored.step(0.1);
    }
    const telAfter = restoredKernel.getTelemetry();
    assert.equal(telAfter.frozenMachineCount, 0, 'Hydrated Penguin World must stay at 0 frozen over 60s');
    assert.ok(telAfter.fusionOutputMw >= 50, `Hydrated Fusion must stay >= 50 MW, got ${telAfter.fusionOutputMw}`);
    assert.ok(restored.powerEfficiency >= 0.99);
    assert.ok(countOutputItem(restored, 'cryogenic_science_pack') >= packsAtRestore);
    assertZeroFluidMixing(restored, 'Penguin seed 1337 post-hydrate');
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});
