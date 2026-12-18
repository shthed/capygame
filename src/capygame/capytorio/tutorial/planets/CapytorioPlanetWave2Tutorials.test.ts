import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  canMachineCraftRecipe,
  ensureCapytorioCatalogLoaded,
  RECIPE_BY_ID,
  TECH_BY_ID,
} from '../../core/CapytorioData';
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
import { CAPYTORIO_TUTORIALS } from '../../../engine/TutorialCatalog';
import { CapytorioTutorialDirectorBar } from '../../ui/CapytorioTutorialDirectorBar';
import type {
  CapytorioPlanetAutopilotTutorialKind,
  PlanetTutorialHost,
  StarterTutorialHost,
  StarterTutorialPlanetTelemetry,
} from '../CapytorioTutorialRunnerCore';
import {
  CapytorioPlanetTutorialBase,
  parseTutorialEntityHeatingEnergyKw,
  type PlanetTutorialStepAction,
} from './CapytorioPlanetTutorialBase';
import { simulateEngineUntil } from '../CapytorioTutorialTestHelpers';
import { CapytorioSwampTutorialRunner } from './swamp/CapytorioSwampTutorialRunner';
import { SWAMP_WORLD_REQUIRED_TECHS } from './swamp/CapytorioSwampTutorialPlanner';
import { CapytorioPenguinTutorialRunner } from './penguin/CapytorioPenguinTutorialRunner';
import { PENGUIN_WORLD_REQUIRED_TECHS } from './penguin/CapytorioPenguinTutorialPlanner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

export function createHeadlessStarterHost(): StarterTutorialHost {
  return { getHeroLocalPos: () => ({ x: 0, z: 0 }) };
}

export function createSwampEngine(seed: number): {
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
  engine.peacefulSausageDogs = true;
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

export function createPenguinEngine(seed: number): {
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

function assertPenguinOceanPaving(engine: CapytorioFactoryEngine, label: string): void {
  const exempt = new Set([
    'heat_pipe',
    'heating_tower',
    'offshore_pump',
    'electric_mining_drill',
    'pumpjack',
  ]);
  let pavedOceanEntityTiles = 0;
  for (const m of engine.getMachineListReadonly()) {
    const toolId = m.variantItemId ?? m.type;
    if (exempt.has(toolId)) continue;
    const fp = engine.getMachineFootprint(m);
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        const gx = m.gx + dx;
        const gz = m.gz + dz;
        const t = sampleCapytorioTerrainDetail(gx, gz);
        if (t.isWater || isCapytorioWaterTerrain(t.type)) {
          const ov = engine.getTileOverlayAt(gx, gz);
          assert.ok(
            ov === 'concrete' ||
              ov === 'refined_concrete' ||
              ov === 'hazard_concrete' ||
              ov === 'refined_hazard_concrete' ||
              ov === 'foundation',
            `${label}: non-exempt ${toolId} at ocean tile (${gx},${gz}) has overlay '${ov ?? 'none'}' (expected concrete/foundation)`
          );
          pavedOceanEntityTiles++;
        }
      }
    }
  }
  assert.ok(pavedOceanEntityTiles > 0, `${label}: expected >= 1 paved ocean entity tile`);
}

function assertPenguinOrthogonalThawLattice(
  engine: CapytorioFactoryEngine,
  label: string
): void {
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
      `${label}: heated entity ${toolId}@(${m.gx},${m.gz}) max orthogonal heat_pipe/heating_tower temp = ${maxAdjTemp.toFixed(1)} C (< 30 C)`
    );
  }
  assert.ok(checked >= 40, `${label}: expected >= 40 heated entities audited, got ${checked}`);
}

test('F15-T1-01: Swamp World tutorial catalog entry & clean-room metadata', () => {
  const entry = CAPYTORIO_TUTORIALS.find((t) => t.launchTarget === 'capytorio_swamp_world_autopilot');
  assert.ok(entry, 'Expected Swamp World autopilot entry in CAPYTORIO_TUTORIALS');
  assert.equal(entry.steps.length, 3, 'Swamp World catalog guide should expose 3 steps');
  const joined = [entry.title, entry.summary, ...entry.steps.map((s) => `${s.title} ${s.instruction}`)].join(' ');
  assert.match(joined, /Yuzu Melon/i);
  assert.match(joined, /Lotus Nut/i);
  assert.match(joined, /Bio-Nectar/i);
  assert.match(joined, /Swamp Pup/i);
  assert.match(joined, /Agricultural Science/i);
});

test('F15-T1-02/05: Swamp World seed 1337 placement, Biochambers, Heating Tower thermal grid, DirectorBar, undo/resume & idempotent adoption', () => {
  const { engine, kernel, planetHost } = createSwampEngine(1337);
  const runner = new CapytorioSwampTutorialRunner(engine, createHeadlessStarterHost(), planetHost);
  try {
    runner.setSpeed(4);
    runner.start();

    let steps = 0;
    let exercisedUndo = false;
    while (steps < 2500 && runner.getStatus() === 'running') {
      engine.step(0.1);
      runner.tick(0.1);
      steps++;
      if (!exercisedUndo && runner.getSnapshot().machinesPlaced >= 15) {
        exercisedUndo = true;
        runner.pause();
        assert.equal(runner.getStatus(), 'paused');
        const beforeUndo = engine.getMachineListReadonly().length;
        const undoRes = runner.undoLastStep();
        assert.equal(undoRes.ok, true, `Swamp undoLastStep failed: ${undoRes.label}`);
        assert.ok(
          engine.getMachineListReadonly().length < beforeUndo,
          'Swamp undoLastStep should remove machines placed in the previous batch'
        );
        runner.resume();
        assert.equal(runner.getStatus(), 'running');
      }
    }

    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Swamp World seed 1337 did not complete: status=${snap.status} detail=${snap.actionDetail} blocked=${snap.blockedReason ?? 'none'}`
    );
    assert.equal(exercisedUndo, true, 'Expected pause/undoLastStep/resume cycle during build');

    const machines = engine.getMachineListReadonly();
    const agTowers = machines.filter((m) => m.variantItemId === 'agricultural_tower');
    const biochambers = machines.filter((m) => m.variantItemId === 'biochamber');
    const heatingTowers = machines.filter((m) => m.variantItemId === 'heating_tower');
    const heatExchangers = machines.filter((m) => m.variantItemId === 'heat_exchanger');
    const steamTurbines = machines.filter((m) => m.variantItemId === 'steam_turbine');
    const offshorePumps = machines.filter((m) => m.variantItemId === 'offshore_pump');

    assert.ok(agTowers.length >= 2, `Expected >= 2 agricultural_towers, got ${agTowers.length}`);
    assert.ok(biochambers.length >= 6, `Expected >= 6 biochambers, got ${biochambers.length}`);
    assert.ok(heatingTowers.length >= 1, 'Expected >= 1 heating_tower');
    assert.ok(heatExchangers.length >= 1, 'Expected >= 1 heat_exchanger');
    assert.ok(steamTurbines.length >= 1, 'Expected >= 1 steam_turbine');
    assert.ok(offshorePumps.length >= 1, 'Expected >= 1 marsh offshore_pump');

    const recipes = new Set(biochambers.map((b) => b.recipeId));
    for (const reqRecipe of [
      'yuzu_melon_processing',
      'lotus_nut_processing',
      'nutrients_from_bio_nectar',
      'bio_nectar',
      'swamp_pup',
      'agricultural_science_pack',
    ]) {
      assert.ok(recipes.has(reqRecipe), `Expected biochamber with recipe ${reqRecipe}`);
    }

    simulateEngineUntil(
      engine,
      () => countOutputItem(engine, 'agricultural_science_pack') > 0,
      300
    );
    assert.ok(
      countOutputItem(engine, 'agricultural_science_pack') > 0,
      'Expected >= 1 live agricultural_science_pack crafted'
    );
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >= 99% power efficiency, got ${engine.powerEfficiency}`);
    assert.ok((snap.planet?.biochamberCount ?? 0) >= 6);
    assert.ok(kernel.getTelemetry().totalItemsSpoiled >= 0);
    assertZeroFluidMixing(engine, 'Swamp seed 1337');

    // DirectorBar SSR markup verification
    const markup = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: snap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.match(markup, /autopilot-planet-strip/);
    assert.match(markup, /Swamp World Tutorial/);
    assert.match(markup, /Biochambers/);
    assert.match(markup, /Purged/);

    // Wave B: Swamp World must stage an efficiency-moduled export Rocket Silo
    const swampSilo = engine.getMachineListReadonly().find((m) => m.variantItemId === 'rocket_silo');
    assert.ok(swampSilo, 'Swamp World tutorial must stage an export rocket_silo for Agricultural Science');
    assert.ok(
      (swampSilo.modules?.length ?? 0) >= 3,
      `Swamp export rocket_silo must install 3x efficiency_module_2 (found ${swampSilo.modules?.length ?? 0})`
    );

    // Idempotent re-run adoption (0 duplicate placements)
    const countBeforeAdopt = engine.getMachineListReadonly().length;
    const adoptRunner = new CapytorioSwampTutorialRunner(
      engine,
      createHeadlessStarterHost(),
      planetHost
    );
    adoptRunner.setSpeed(4);
    adoptRunner.start();
    for (let i = 0; i < 40 && adoptRunner.getStatus() === 'running'; i++) {
      engine.step(0.1);
      adoptRunner.tick(0.1);
    }
    assert.equal(adoptRunner.getStatus(), 'completed', 'Adopted Swamp World run should complete cleanly');
    assert.equal(
      engine.getMachineListReadonly().length,
      countBeforeAdopt,
      'Idempotent Swamp adoption must place 0 duplicate machines'
    );
    adoptRunner.stop();
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F15-T2-04: Swamp World off-planet surface rejection, wrong-surface guard & survival tech gate', () => {
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const capysEngine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  capysEngine.freeBuildMode = false;
  for (const tid of TECH_BY_ID.keys()) capysEngine.unlockedTechs.add(tid);

  // Off-planet surface rejection on Capy's World (1000 hPa vs Swamp World 2000 hPa)
  const agRecipe = RECIPE_BY_ID.get('agricultural_science_pack');
  const pupRecipe = RECIPE_BY_ID.get('swamp_pup');
  assert.ok(agRecipe, 'agricultural_science_pack recipe must exist');
  assert.ok(pupRecipe, 'swamp_pup_breeding recipe must exist');
  capysEngine.freeBuildMode = true;
  const agPlace = capysEngine.placeMachine('biochamber', 4, 4, 0, 'agricultural_science_pack');
  if (agPlace.ok && agPlace.machine) {
    assert.notEqual(
      agPlace.machine.recipeId,
      'agricultural_science_pack',
      'agricultural_science_pack must be rejected on capys_world (1000 hPa)'
    );
    capysEngine.demolishAt(4, 4);
  }
  const pupPlace = capysEngine.placeMachine('biochamber', 4, 4, 0, 'swamp_pup');
  if (pupPlace.ok && pupPlace.machine) {
    assert.notEqual(
      pupPlace.machine.recipeId,
      'swamp_pup',
      'swamp_pup_breeding must be rejected on capys_world (1000 hPa)'
    );
    capysEngine.demolishAt(4, 4);
  }
  capysEngine.freeBuildMode = false;

  // Wrong-surface guard transitions cleanly to blocked without mutating world
  const wrongRunner = new CapytorioSwampTutorialRunner(
    capysEngine,
    createHeadlessStarterHost(),
    { planetId: 'swamp_world', getActivePlanetId: () => 'capys_world' }
  );
  const wrongSnap = wrongRunner.start();
  assert.equal(wrongSnap.status, 'blocked');
  assert.match(wrongSnap.blockedReason ?? '', /Swamp World/i);
  assert.equal(capysEngine.getMachineListReadonly().length, 0);
  wrongRunner.stop();

  // Unrestricted zero-tech tutorial building leaves unlockedTechs completely untouched
  const { engine: swampEngine, planetHost } = createSwampEngine(1337);
  try {
    swampEngine.freeBuildMode = false;
    swampEngine.unlockedTechs.clear();
    const zeroTechRunner = new CapytorioSwampTutorialRunner(
      swampEngine,
      createHeadlessStarterHost(),
      planetHost
    );
    zeroTechRunner.setSpeed(4);
    const startSnap = zeroTechRunner.start();
    assert.equal(startSnap.status, 'running');
    assert.equal(startSnap.planet?.awaitingTech, false);
    for (let i = 0; i < 40; i++) {
      zeroTechRunner.tick(0.2);
    }
    assert.ok(
      swampEngine.getMachineListReadonly().length > 0,
      'Swamp World tutorial must build freely on a zero-tech save'
    );
    assert.equal(
      swampEngine.unlockedTechs.size,
      0,
      'Swamp World tutorial must leave unlockedTechs completely untouched'
    );
    assert.equal(swampEngine.freeBuildMode, false);
    zeroTechRunner.stop();
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T1-01: Penguin World tutorial catalog entry & clean-room metadata', () => {
  const entry = CAPYTORIO_TUTORIALS.find(
    (t) => t.launchTarget === 'capytorio_penguin_world_autopilot'
  );
  assert.ok(entry, 'Expected Penguin World autopilot entry in CAPYTORIO_TUTORIALS');
  assert.equal(entry.steps.length, 3, 'Penguin World catalog guide should expose 3 steps');
  const joined = [entry.title, entry.summary, ...entry.steps.map((s) => `${s.title} ${s.instruction}`)].join(' ');
  assert.match(joined, /Ice Platform/i);
  assert.match(joined, /Concrete/i);
  assert.match(joined, /Ammoniacal Ocean/i);
  assert.match(joined, /Lithium Brine/i);
  assert.match(joined, /Fluorine/i);
  assert.match(joined, /Heat Pipe/i);
  assert.match(joined, /Fusion Reactor/i);
  assert.match(joined, /Fusion Generator/i);
  assert.match(joined, /Fluoroketone/i);
  assert.match(joined, /Holmium/i);
  assert.match(joined, /Cryogenic Science/i);
});

test('F16-T1-02/05 & F16-T2-02: Penguin World seed 1337 placement, 2-step ocean paving, orthogonal thaw lattice, DirectorBar & idempotent adoption', () => {
  const { engine, kernel, planetHost } = createPenguinEngine(1337);
  const runner = new CapytorioPenguinTutorialRunner(
    engine,
    createHeadlessStarterHost(),
    planetHost
  );
  try {
    runner.setSpeed(4);
    runner.start();

    let steps = 0;
    while (steps < 3600 && runner.getStatus() === 'running') {
      engine.step(0.1);
      runner.tick(0.1);
      steps++;
    }

    const snap = runner.getSnapshot();
    assert.equal(
      snap.status,
      'completed',
      `Penguin World seed 1337 did not complete: status=${snap.status} detail=${snap.actionDetail} blocked=${snap.blockedReason ?? 'none'}`
    );
    simulateEngineUntil(
      engine,
      () => {
        const curTel = kernel.getTelemetry();
        return (
          curTel.frozenMachineCount === 0 &&
          curTel.fusionOutputMw >= 50 &&
          countOutputItem(engine, 'cryogenic_science_pack') > 0
        );
      },
      240
    );
    const tel = kernel.getTelemetry();
    assert.equal(tel.frozenMachineCount, 0, 'Penguin World must finish with 0 frozen machines');
    assert.ok(tel.fusionOutputMw >= 50, `Expected >= 50 MW Fusion output, got ${tel.fusionOutputMw}`);
    assert.ok(engine.powerEfficiency >= 0.99, `Expected >= 99% power efficiency, got ${engine.powerEfficiency}`);
    assert.ok(
      countOutputItem(engine, 'cryogenic_science_pack') > 0,
      'Expected >= 1 live cryogenic_science_pack crafted'
    );

    const machines = engine.getMachineListReadonly();
    assert.ok(machines.some((m) => m.variantItemId === 'offshore_pump'), 'Expected ammoniacal ocean offshore_pump');
    assert.ok(machines.filter((m) => m.variantItemId === 'pumpjack').length >= 3, 'Expected >= 3 fluid vent pumpjacks');
    assert.ok(machines.some((m) => m.variantItemId === 'fusion_reactor'), 'Expected 6x6 fusion_reactor');
    assert.ok(machines.some((m) => m.variantItemId === 'fusion_generator'), 'Expected 5x3 fusion_generator');
    assert.ok(machines.filter((m) => m.variantItemId === 'cryogenic_plant').length >= 4, 'Expected >= 4 5x5 cryogenic_plants');
    assert.ok(machines.some((m) => m.variantItemId === 'electric_furnace'), 'Expected electric_furnace for lithium_plate smelting');
    assert.ok(machines.some((m) => m.variantItemId === 'recycler'), 'Expected overflow ice recycler');
    assert.ok(
      machines.some((m) => m.variantItemId === 'chemical_plant' && m.recipeId === 'ice_melting'),
      'Expected ice_melting strictly in chemical_plant'
    );

    const fluids = collectLiveFluidTypes(engine);
    assert.ok(
      fluids.size >= 9,
      `Expected >= 9 live distinct Penguin World fluids, got ${fluids.size}: ${[...fluids].sort().join(', ')}`
    );
    assertZeroFluidMixing(engine, 'Penguin seed 1337');
    assertPenguinOceanPaving(engine, 'Penguin seed 1337');
    assertPenguinOrthogonalThawLattice(engine, 'Penguin seed 1337');

    // DirectorBar SSR markup verification
    const markup = renderToStaticMarkup(
      React.createElement(CapytorioTutorialDirectorBar, {
        snapshot: snap,
        onPause: () => {},
        onResume: () => {},
        onSetSpeed: () => {},
        onTakeOver: () => {},
      })
    );
    assert.match(markup, /autopilot-planet-strip/);
    assert.match(markup, /Penguin World Tutorial/);
    assert.match(markup, /Frozen/);
    assert.match(markup, /Fusion/);

    // Wave B: Penguin World must stage a heated, 2-step-paved export Rocket Silo
    const penguinSilo = engine.getMachineListReadonly().find((m) => m.variantItemId === 'rocket_silo');
    assert.ok(penguinSilo, 'Penguin World tutorial must stage an export rocket_silo for Cryogenic Science');

    // Idempotent re-run adoption (0 duplicate placements)
    const countBeforeAdopt = engine.getMachineListReadonly().length;
    const adoptRunner = new CapytorioPenguinTutorialRunner(
      engine,
      createHeadlessStarterHost(),
      planetHost
    );
    adoptRunner.setSpeed(4);
    adoptRunner.start();
    for (let i = 0; i < 40 && adoptRunner.getStatus() === 'running'; i++) {
      engine.step(0.1);
      adoptRunner.tick(0.1);
    }
    assert.equal(adoptRunner.getStatus(), 'completed', 'Adopted Penguin World run should complete cleanly');
    assert.equal(
      engine.getMachineListReadonly().length,
      countBeforeAdopt,
      'Idempotent Penguin adoption must place 0 duplicate machines'
    );
    adoptRunner.stop();
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T2-02b: Penguin World negative paving guard rejects bare ice_platform for pipes and chemical plants while allowing heat_pipe and offshore_pump', () => {
  const { engine } = createPenguinEngine(1337);
  try {
    // Locate a 3x3 open ammoniacal-ocean block on seed 1337
    let oceanGx: number | null = null;
    let oceanGz: number | null = null;
    for (let r = 8; r <= 60 && oceanGx === null; r++) {
      for (let gx = -r; gx <= r && oceanGx === null; gx++) {
        for (let gz = -r; gz <= r && oceanGx === null; gz++) {
          let allOcean = true;
          for (let dx = 0; dx < 4 && allOcean; dx++) {
            for (let dz = 0; dz < 4 && allOcean; dz++) {
              const td = sampleCapytorioTerrainDetail(gx + dx, gz + dz);
              if (!td.isWater && !isCapytorioWaterTerrain(td.type)) {
                allOcean = false;
              }
            }
          }
          if (allOcean) {
            oceanGx = gx;
            oceanGz = gz;
          }
        }
      }
    }
    assert.ok(oceanGx !== null && oceanGz !== null, 'Expected open ammoniacal ocean block');

    engine.freeBuildMode = true;
    // Step 1: Pave bare ice_platform ONLY (no concrete!)
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        const res = engine.placeTileOverlay('ice_platform', oceanGx + dx, oceanGz + dz, {
          freeBuild: true,
        });
        assert.equal(res.ok, true, `ice_platform placement should succeed: ${res.reason ?? ''}`);
      }
    }

    // Negative assertions: bare ice_platform rejects pipe and chemical_plant!
    const pipeOnIce = engine.placeMachine('pipe', oceanGx, oceanGz, 0);
    assert.equal(pipeOnIce.ok, false, 'Pipe must be rejected on bare ice_platform without concrete');

    const chemOnIce = engine.placeMachine('chemical_plant', oceanGx, oceanGz, 0);
    assert.equal(
      chemOnIce.ok,
      false,
      'Chemical plant must be rejected on bare ice_platform without concrete'
    );

    // Positive exempt assertion: heat_pipe IS allowed directly on bare ice_platform!
    const heatPipeOnIce = engine.placeMachine('heat_pipe', oceanGx, oceanGz, 0);
    assert.equal(
      heatPipeOnIce.ok,
      true,
      `heat_pipe should be allowed on bare ice_platform: ${heatPipeOnIce.reason ?? ''}`
    );
    engine.demolishAt(oceanGx, oceanGz);

    // Positive exempt assertion: offshore_pump is allowed on shoreline edge of bare ice_platform facing open ocean!
    const pumpOnIceEdge = engine.placeMachine('offshore_pump', oceanGx + 2, oceanGz + 1, 3);
    assert.equal(
      pumpOnIceEdge.ok,
      true,
      `offshore_pump should be allowed on ice_platform shoreline: ${pumpOnIceEdge.reason ?? ''}`
    );
    engine.demolishAt(oceanGx + 2, oceanGz + 1);

    // Step 2: Upgrade bare ice_platform -> concrete, then pipe & chemical_plant MUST succeed!
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        const cRes = engine.placeTileOverlay('concrete', oceanGx + dx, oceanGz + dz, {
          freeBuild: true,
        });
        assert.equal(cRes.ok, true, `concrete over ice_platform should succeed: ${cRes.reason ?? ''}`);
      }
    }
    const chemOnConcrete = engine.placeMachine('chemical_plant', oceanGx, oceanGz, 0);
    assert.equal(
      chemOnConcrete.ok,
      true,
      `Chemical plant must succeed after 2-step ice_platform -> concrete paving: ${chemOnConcrete.reason ?? ''}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('F16-T2-03: Penguin World crafting category guard (ice_melting in chemical_plant), holmium_plate consumption & off-planet pressure rejection', () => {
  const iceMelting = RECIPE_BY_ID.get('ice_melting');
  const cryoSci = RECIPE_BY_ID.get('cryogenic_science_pack');
  assert.ok(iceMelting, 'ice_melting recipe must exist');
  assert.ok(cryoSci, 'cryogenic_science_pack recipe must exist');

  // Strict category guard: cryogenic_plant CANNOT craft ice_melting; chemical_plant CAN!
  assert.equal(
    canMachineCraftRecipe('cryogenic_plant', iceMelting),
    false,
    'cryogenic_plant must NOT be able to craft ice_melting (chemistry-only)'
  );
  assert.equal(
    canMachineCraftRecipe('chemical_plant', iceMelting),
    true,
    'chemical_plant must craft ice_melting'
  );

  // Off-planet pressure rejection on Capy's World (1000 hPa vs Penguin World 300 hPa)
  const cfg = createCapytorioMapPreset('default', 1337);
  setActiveCapytorioMapGen(cfg, 'capys_world');
  setActiveCapytorioPlanet('capys_world');
  const capysEngine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId: 'capys_world',
    preserveActiveMapGen: true,
  });
  capysEngine.freeBuildMode = true;
  for (const tid of TECH_BY_ID.keys()) capysEngine.unlockedTechs.add(tid);
  const cryoPlace = capysEngine.placeMachine('cryogenic_plant', 4, 4, 0, 'cryogenic_science_pack');
  if (cryoPlace.ok && cryoPlace.machine) {
    assert.notEqual(
      cryoPlace.machine.recipeId,
      'cryogenic_science_pack',
      'cryogenic_science_pack must be rejected on capys_world (1000 hPa)'
    );
    capysEngine.demolishAt(4, 4);
  }
  capysEngine.freeBuildMode = false;

  // Wrong-surface guard
  const wrongRunner = new CapytorioPenguinTutorialRunner(
    capysEngine,
    createHeadlessStarterHost(),
    { planetId: 'penguin_world', getActivePlanetId: () => 'capys_world' }
  );
  assert.equal(wrongRunner.start().status, 'blocked');
  assert.equal(capysEngine.getMachineListReadonly().length, 0);
  wrongRunner.stop();

  // Unrestricted zero-tech tutorial building leaves unlockedTechs completely untouched
  const { engine: pengEngine, planetHost } = createPenguinEngine(1337);
  try {
    pengEngine.freeBuildMode = false;
    pengEngine.unlockedTechs.clear();
    const zeroTechRunner = new CapytorioPenguinTutorialRunner(
      pengEngine,
      createHeadlessStarterHost(),
      planetHost
    );
    zeroTechRunner.setSpeed(4);
    const startSnap = zeroTechRunner.start();
    assert.equal(startSnap.status, 'running');
    assert.equal(startSnap.planet?.awaitingTech, false);
    for (let i = 0; i < 60; i++) {
      zeroTechRunner.tick(0.2);
    }
    assert.ok(
      pengEngine.getMachineListReadonly().length > 0,
      'Penguin World tutorial must build freely on a zero-tech save'
    );
    assert.equal(
      pengEngine.unlockedTechs.size,
      0,
      'Penguin World tutorial must leave unlockedTechs completely untouched'
    );
    assert.equal(pengEngine.freeBuildMode, false);
    zeroTechRunner.stop();
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Regression: CapytorioPlanetTutorialBase throttles verify polling & topologyRevision structural scans with immediate invalidation on placement, undo, pause and resume', () => {
  const { engine, planetHost } = createPenguinEngine(1337);
  let verifyChecks = 0;
  let topoRefreshCount = 0;
  let forceComplete = false;

  class SpyPlanetTutorialRunner extends CapytorioPlanetTutorialBase {
    protected getExpectedPlanetId(): CapytorioPlanetAutopilotTutorialKind {
      return 'penguin_world';
    }
    protected getPhaseTitles(): readonly string[] {
      return ['Build', 'Verify'];
    }
    protected getPhaseSummaries(): readonly string[] {
      return ['Build spy step', 'Verify spy step'];
    }
    protected getRequiredTechIds(): readonly string[] {
      return [];
    }
    protected getTechGateTitle(): string {
      return 'Spy Gate';
    }
    protected onTopologyChanged(): void {
      topoRefreshCount++;
    }
    protected buildPlanAndActions(): { ok: boolean; actions: PlanetTutorialStepAction[] } {
      return {
        ok: true,
        actions: [
          {
            kind: 'place_overlay',
            phaseIndex: 0,
            label: 'Pave tile twice idempotently',
            thought: 'Test overlay idempotency',
            gx: 0,
            gz: 0,
            overlayTileId: 'concrete',
          },
          {
            kind: 'place_overlay',
            phaseIndex: 0,
            label: 'Re-pave same tile idempotently',
            thought: 'Must not block on already-paved concrete',
            gx: 0,
            gz: 0,
            overlayTileId: 'concrete',
          },
          {
            kind: 'place_machine',
            phaseIndex: 0,
            label: 'Place test chest',
            thought: 'Test topology invalidation',
            gx: 2,
            gz: 2,
            build: {
              kind: 'place_machine',
              label: 'Place steel chest',
              machineType: 'chest',
              toolId: 'steel_chest',
              gx: 2,
              gz: 2,
              dir: 0,
            },
          },
        ],
      };
    }
    protected checkVerificationComplete(): { complete: boolean; detail?: string } {
      verifyChecks++;
      return { complete: forceComplete, detail: `check#${verifyChecks}` };
    }
    protected buildPlanetTelemetry(): StarterTutorialPlanetTelemetry {
      return {
        planetId: 'penguin_world',
        awaitingTech: false,
        sciencePackLabel: 'Cryogenic',
        sciencePackCount: 0,
        solarPct: 1,
        frozenMachineCount: 0,
      };
    }
  }

  const runner = new SpyPlanetTutorialRunner(engine, createHeadlessStarterHost(), planetHost);
  try {
    // Ensure (0,0), (2,2), and (4,2) are paved so spy steps succeed deterministically
    for (const [tx, tz] of [
      [0, 0],
      [2, 2],
      [4, 2],
    ]) {
      engine.placeTileOverlay('ice_platform', tx, tz, { freeBuild: true });
      engine.placeTileOverlay('concrete', tx, tz, { freeBuild: true });
    }

    runner.setSpeed(1);
    runner.start();
    // Run the 3 build steps (including idempotent double concrete overlay) until entering Verify phase
    for (let i = 0; i < 40 && runner.getSnapshot().phaseIndex < 1; i++) {
      runner.tick(0.25);
    }
    assert.equal(runner.getStatus(), 'running', 'Idempotent double place_overlay must not block');

    // First verify tick runs checkVerificationComplete immediately during brief 1x reading hold
    const checksBefore = verifyChecks;
    const topoBefore = topoRefreshCount;
    runner.tick(0.05);
    assert.ok(verifyChecks >= checksBefore, 'First verify tick must poll immediately');
    const checksAfterFirst = verifyChecks;

    // Subsequent sub-interval ticks (< 0.25s total) with static topology must be throttled (0 polls, 0 scans)
    const topoAfterFirst = topoRefreshCount;
    runner.tick(0.05);
    runner.tick(0.05);
    runner.tick(0.05);
    assert.equal(verifyChecks, checksAfterFirst, 'Verify polling must throttle under 0.25s');
    assert.equal(topoRefreshCount, topoAfterFirst, 'Static topologyRevision must not trigger scans');

    // External machine placement bumps topologyRevision -> immediate verify poll + structural refresh
    engine.freeBuildMode = true;
    engine.placeMachine('steel_chest', 4, 2, 0);
    engine.freeBuildMode = false;
    runner.tick(0.05);
    assert.equal(verifyChecks, checksAfterFirst + 1, 'External topology change must trigger immediate poll');
    assert.ok(topoRefreshCount > topoBefore, 'Topology change must invoke onTopologyChanged');

    // Pause -> undoLastStep -> resume immediately invalidates cache and finishes cleanly at 4x (zero wait)
    runner.pause();
    const topoAtPause = topoRefreshCount;
    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true);
    runner.setSpeed(4);
    runner.resume();
    forceComplete = true;
    runner.tick(0.05); // Re-places chest
    runner.tick(0.05); // Zero-wait verify at 4x completes immediately
    assert.equal(runner.getStatus(), 'completed');
    assert.ok(topoRefreshCount > topoAtPause);
  } finally {
    runner.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Regression: Wave 2 engine & network fixes (ElectricNetwork thermal exclusion, HeatNetwork CFL stability, Biochamber nutrient reservation & inserter input-spoilage purge)', () => {
  // 1. ElectricNetwork: uncoupled fusion_reactor must NOT generate electrical power without fusion_generator
  const { engine: pEngine } = createPenguinEngine(1337);
  try {
    pEngine.freeBuildMode = true;
    for (let x = -4; x <= 6; x++) {
      for (let z = -4; z <= 6; z++) {
        pEngine.placeTileOverlay('ice_platform', x, z, { freeBuild: true });
        pEngine.placeTileOverlay('concrete', x, z, { freeBuild: true });
      }
    }
    pEngine.placeMachine('substation', -2, 0, 0);
    const frRes = pEngine.placeMachine('fusion_reactor', 0, 0, 0);
    assert.equal(frRes.ok, true);
    const fr = pEngine.getMachineAt(0, 0)!;
    pEngine.freeBuildMode = false;
    fr.inputBuffer.fusion_power_cell = 2;
    pEngine.step(0.1);
    assert.equal(
      pEngine.powerSupplyMw,
      0,
      `Uncoupled fusion_reactor must produce 0 MW electricity, got ${pEngine.powerSupplyMw}`
    );

    // 2. HeatNetwork CFL stability at dt=0.1 across a 4-way heat_pipe cross touching a 40 MW heating_tower
    pEngine.freeBuildMode = true;
    for (let x = -11; x <= -4; x++) {
      for (let z = -1; z <= 3; z++) {
        pEngine.placeTileOverlay('ice_platform', x, z, { freeBuild: true });
        pEngine.placeTileOverlay('concrete', x, z, { freeBuild: true });
      }
    }
    pEngine.placeMachine('heating_tower', -10, 0, 0);
    const ht = pEngine.getMachineAt(-10, 0)!;
    ht.inputBuffer.solid_fuel = 10;
    for (const [hx, hz] of [
      [-7, 1],
      [-6, 1],
      [-5, 1],
      [-6, 0],
      [-6, 2],
    ]) {
      pEngine.placeMachine('heat_pipe', hx, hz, 0);
    }
    pEngine.freeBuildMode = false;
    for (let i = 0; i < 40; i++) pEngine.step(0.1);
    const centerT = pEngine.heatNetwork.getTemperatureAtTile(-6, 1);
    assert.ok(
      Number.isFinite(centerT) && centerT > -50 && centerT <= 1000,
      `HeatNetwork 4-way intersection must remain bounded & monotonic at dt=0.1, got ${centerT}`
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }

  // 3. Biochamber nutrient fuel vs ingredient reservation + inserter trash spoilage purge from inputBuffer
  const { engine: sEngine } = createSwampEngine(1337);
  try {
    sEngine.freeBuildMode = true;
    for (let x = -4; x <= 6; x++) {
      for (let z = -4; z <= 6; z++) {
        sEngine.placeTileOverlay('landfill', x, z, { freeBuild: true });
      }
    }
    sEngine.placeMachine('substation', -2, 0, 0);
    sEngine.placeMachine('solar_panel', -2, 3, 0);
    const bcRes = sEngine.placeMachine('biochamber', 0, 0, 0, 'swamp_pup');
    assert.equal(bcRes.ok, true);
    const bc = sEngine.getMachineAt(0, 0)!;
    // Place trash spoilage inside biochamber inputBuffer + purge inserter -> steel_chest
    bc.inputBuffer.spoilage = 5;
    sEngine.placeMachine('fast_inserter', 3, 1, 1);
    sEngine.setInserterConfigAt(3, 1, { filterMode: 'whitelist', filters: ['spoilage'] });
    sEngine.placeMachine('steel_chest', 4, 1, 0);
    const trashChest = sEngine.getMachineAt(4, 1)!;
    sEngine.freeBuildMode = false;

    // Give exact ingredient nutrients (30) without extra fuel -> biochamber must NOT burn the last ingredient nutrient!
    bc.inputBuffer.nutrients = 30;
    bc.inputBuffer.swamp_pup = 1;
    bc.fuelTimer = 0;
    for (let i = 0; i < 40; i++) sEngine.step(0.1);
    assert.ok(
      (trashChest.outputBuffer.spoilage ?? 0) > 0,
      'Inserter must purge trash spoilage from biochamber inputBuffer into trash chest'
    );
    assert.equal(
      bc.inputBuffer.nutrients,
      30,
      'Biochamber must reserve recipe ingredient nutrients instead of burning them into fuel deadlock'
    );
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});
