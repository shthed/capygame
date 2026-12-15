import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../../sim/CapytorioUniverseManager';
import {
  DEFAULT_CAPYTORIO_SURFACE_PROPERTIES,
  type CapytorioSurfaceId,
  type CapytorioSurfaceProperties,
} from '../../sim/CapytorioSurfaceState';
import { CapytorioSpacePlatformEngine } from '../../space/CapytorioSpacePlatformEngine';
import { CapytorioOrbitalLogistics } from '../../space/CapytorioOrbitalLogistics';
import { CapytorioTriggerTechs } from '../../core/CapytorioTriggerTechs';
import { CapytorioPenguinWorldKernel } from '../../planets/penguin/CapytorioPenguinWorldKernel';
import {
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioMapGen,
} from '../../mapgen/CapytorioTerrainGen';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  cloneCapytorioMapGenConfig,
} from '../../core/CapytorioMapExchangeCodec';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpaceRouteStop,
} from '../../space/CapytorioSpaceContracts';
import type {
  SpaceShipTutorialHost,
  StarterTutorialHost,
} from '../CapytorioTutorialRunnerCore';
import { CapytorioEndgameTutorialRunner } from './CapytorioEndgameTutorialRunner';
import { planEndgameFlagshipDeck } from './CapytorioEndgameTutorialPlanner';
import { configureHeadlessNonBioTestEngine } from '../CapytorioTutorialTestHelpers';

after(() => {
  resetActiveCapytorioMapGenToDefault();
});

function createEndgameTestHarness(seed = 421337) {
  const mapCfg = cloneCapytorioMapGenConfig(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG);
  mapCfg.seed = seed;
  setActiveCapytorioMapGen(mapCfg);
  const spacePlatformEngine = new CapytorioSpacePlatformEngine();
  const orbitalLogistics = new CapytorioOrbitalLogistics();

  const makeSurfaceEngine = (
    surfaceId: CapytorioSurfaceId,
    props: CapytorioSurfaceProperties
  ): CapytorioFactoryEngine => {
    const eng = new CapytorioFactoryEngine(null, {
      spacePlatformEngine,
      orbitalLogistics,
      triggerTechs: new CapytorioTriggerTechs(),
      penguinWorldKernel: new CapytorioPenguinWorldKernel(),
    });
    eng.surfaceId = surfaceId;
    eng.surfaceProperties = { ...props };
    configureHeadlessNonBioTestEngine(eng);
    return eng;
  };

  const capysEngine = makeSurfaceEngine(
    'capys_world',
    DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world
  );
  const universe = new CapytorioUniverseManager(capysEngine);
  universe.attachSpacePlatformEngine(spacePlatformEngine);

  let remoteViewedSurface: string | null = null;
  let completedCount = 0;
  let victoryCallbackCount = 0;

  const starterHost: StarterTutorialHost = {
    getHeroLocalPos(out) {
      out.x = 0;
      out.z = 0;
    },
    onCompleted() {
      completedCount++;
    },
  };

  const spaceShipHost: SpaceShipTutorialHost = {
    listPlatforms: () => spacePlatformEngine.listPlatforms(),
    ensurePenguinTierAttached: () => {
      for (const sid of universe.listSurfaces()) {
        const eng = universe.getSurfaceEngine(sid);
        if (eng && !eng.getPenguinWorldKernel()) {
          eng.attachAquiloModule(new CapytorioPenguinWorldKernel());
        }
      }
    },
    ensureOrCreateTransportPlatform: (name, options) => {
      const existing = spacePlatformEngine.listPlatforms();
      const trimmed = name.trim();
      const matched =
        existing.find((p) => p.name === trimmed) ??
        (options?.preferExactName
          ? undefined
          : existing.find((p) => p.surfaceId !== 'space_platform_1'));
      if (matched) {
        const eng = universe.getSurfaceEngine(matched.surfaceId);
        if (eng) return { surfaceId: matched.surfaceId, engine: eng };
      }
      const created = spacePlatformEngine.createPlatformFromStarterPack(
        'capys_world',
        universe,
        makeSurfaceEngine,
        trimmed || 'Capy Promethium Flagship'
      );
      return { surfaceId: created.snapshot.surfaceId, engine: created.engine };
    },
    renamePlatform: (sid, name) => spacePlatformEngine.renamePlatform(sid, name),
    hasFoundationAt: (sid, gx, gz, w = 1, h = 1) =>
      spacePlatformEngine.hasFoundationAt(sid, gx, gz, w, h),
    placeFoundationTile: (sid, gx, gz) => spacePlatformEngine.placeFoundationTile(sid, gx, gz),
    setPlatformOrbitalRequests: (sid, reqs: ReadonlyArray<CapytorioOrbitalRequest>) =>
      spacePlatformEngine.setPlatformOrbitalRequests(
        sid,
        reqs.map((r) => ({ ...r }))
      ),
    setLandingPadOrbitalRequests: (reqs, padGx, padGz) => {
      let pad =
        typeof padGx === 'number' && typeof padGz === 'number'
          ? capysEngine.getMachineAt(padGx, padGz)
          : null;
      if (!pad || pad.variantItemId !== 'cargo_landing_pad') {
        pad =
          capysEngine
            .getMachineListReadonly()
            .find((m) => m.variantItemId === 'cargo_landing_pad') ?? null;
      }
      if (!pad) return false;
      pad.orbitalRequests = reqs.map((r) => ({ ...r }));
      return true;
    },
    launchSiloCargo: (siloGx, siloGz, targetPlatformId) => {
      const silo = capysEngine.getMachineAt(siloGx, siloGz);
      if (!silo || silo.variantItemId !== 'rocket_silo') return false;
      const state = orbitalLogistics.ensureSiloState(silo);
      if (targetPlatformId) state.targetPlatformId = targetPlatformId;
      const res = orbitalLogistics.launchSilo(
        capysEngine,
        silo,
        spacePlatformEngine,
        universe,
        null
      );
      return res.ok;
    },
    setPlatformDestination: (sid, dest: CapytorioSpaceLocationId | null) =>
      spacePlatformEngine.setPlatformDestination(
        sid,
        dest,
        capysEngine.unlockedTechs,
        capysEngine.freeBuildMode
      ).ok,
    setPlatformSchedule: (
      sid,
      stops: ReadonlyArray<CapytorioSpaceRouteStop>,
      paused?: boolean,
      tutorialScheduleBypass?: boolean
    ) => spacePlatformEngine.setPlatformSchedule(sid, stops, paused, tutorialScheduleBypass),
    getPlatformSnapshot: (sid) => spacePlatformEngine.getPlatform(sid),
    openRemoteViewSurface: (sid) => {
      remoteViewedSurface = sid;
      return true;
    },
  };

  return {
    capysEngine,
    universe,
    spacePlatformEngine,
    orbitalLogistics,
    makeSurfaceEngine,
    starterHost,
    spaceShipHost,
    getRemoteViewedSurface: () => remoteViewedSurface,
    getCompletedCount: () => completedCount,
    getVictoryCallbackCount: () => victoryCallbackCount,
    stepUniverse: (dt: number) =>
      universe.step(dt, {
        onSpaceAgeVictoryReached: () => {
          victoryCallbackCount++;
        },
      }),
  };
}

test('Booped Planet Endgame planner maintains strict chunk isolation and non-overlapping Flagship blueprint', () => {
  const plan = planEndgameFlagshipDeck();
  assert.equal(plan.expectedCounts.fusionReactors, 1);
  assert.equal(plan.expectedCounts.fusionGenerators, 2);
  assert.equal(plan.expectedCounts.cryogenicPlants, 2);
  assert.equal(plan.expectedCounts.railgunTurrets, 2);
  assert.equal(plan.expectedCounts.rocketTurrets, 2);
  assert.equal(plan.expectedCounts.gunTurrets, 2);
  assert.equal(plan.expectedCounts.asteroidCollectors, 6);
  assert.equal(plan.expectedCounts.crushers, 3);
  assert.equal(plan.expectedCounts.chemicalPlants, 3);
  assert.equal(plan.expectedCounts.thrusters, 3);
  assert.equal(plan.expectedCounts.solarPanels, 18);

  // Chunk-isolation guard: zero non-type imports from capytorio/(space|planets|rail)/ kernels
  for (const fname of ['CapytorioEndgameTutorialPlanner.ts', 'CapytorioEndgameTutorialRunner.ts']) {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/capygame/capytorio/tutorial/endgame', fname),
      'utf8'
    );
    const badValueImport = /^\s*import\s+(?!type\b).*from\s+['"]\.\.\/\.\.\/(space|planets|rail)\//gm;
    assert.equal(
      badValueImport.test(src),
      false,
      `${fname} must not statically import value modules from capytorio/space/, planets/, or rail/`
    );
  }
});

test('Booped Planet Endgame runs full 5-phase 75 MW Fusion Flagship expedition, triggers Space Age Victory, crafts Promethium Science & drop-pods to Capys Labs', () => {
  const h = createEndgameTestHarness(421337);

  // Pre-create space_platform_1 (White Science) and space_platform_2 (Transport Ship)
  // to prove Endgame Flagship preserves both and founds space_platform_3 cleanly!
  const whitePlat = h.spacePlatformEngine.createPlatformFromStarterPack(
    'capys_world',
    h.universe,
    h.makeSurfaceEngine,
    'White Science Station'
  );
  const transportPlat = h.spacePlatformEngine.createPlatformFromStarterPack(
    'capys_world',
    h.universe,
    h.makeSurfaceEngine,
    'Capy Transport Ship'
  );
  assert.equal(whitePlat.snapshot.surfaceId, 'space_platform_1');
  assert.equal(transportPlat.snapshot.surfaceId, 'space_platform_2');

  const initialTechCount = h.capysEngine.unlockedTechs.size;
  const runner = new CapytorioEndgameTutorialRunner(
    h.capysEngine,
    h.starterHost,
    h.spaceShipHost
  );
  runner.setSpeed(4);

  const startSnap = runner.start();
  assert.equal(startSnap.tutorialId, 'booped_planet');
  assert.equal(startSnap.status, 'running');
  assert.equal(startSnap.spaceShip?.platformId, 'space_platform_3');
  assert.equal(h.getRemoteViewedSurface(), 'space_platform_3');

  let observedDeepSpaceFusionAtOnePctSolar = false;
  let maxFusionMw = 0;

  for (let i = 0; i < 6000; i++) {
    for (let b = 0; b < 8; b++) {
      runner.tick(0.25);
      const st = runner.getStatus();
      if (st === 'completed' || st === 'blocked') break;
      const det = runner.getSnapshot().actionDetail;
      if (!/^(?:Expanding|Assembling|Installing|Mounting|Building)/i.test(det)) break;
    }
    if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') {
      break;
    }
    h.stepUniverse(0.25);
    const platSnap = h.spacePlatformEngine.getPlatform('space_platform_3');
    const platEng = h.universe.getSurfaceEngine('space_platform_3');
    if (platSnap && platEng) {
      const fMw = platEng.getPenguinWorldKernel()?.getTelemetry().fusionOutputMw ?? 0;
      if (fMw > maxFusionMw) maxFusionMw = fMw;
      if (platSnap.solarPowerPct <= 5 && fMw >= 50) {
        observedDeepSpaceFusionAtOnePctSolar = true;
      }
    }
    if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') {
      break;
    }
  }

  const finalSnap = runner.getSnapshot();
  assert.equal(
    finalSnap.status,
    'completed',
    `Expected Endgame tutorial completion, got status=${finalSnap.status} phase=${finalSnap.phaseIndex} detail=${finalSnap.actionDetail} blocked=${finalSnap.blockedReason}`
  );
  assert.equal(h.getCompletedCount(), 1);
  assert.ok(h.getVictoryCallbackCount() >= 1, 'Expected onSpaceAgeVictoryReached callback at Solar System Edge');

  // Verify 75 MW Fusion Core (single 6x6 Reactor + twin 50 MW Generators) operated at deep-space 1% solar!
  assert.ok(maxFusionMw >= 70, `Expected ~75 MW Fusion output from single reactor + twin generators, got ${maxFusionMw.toFixed(1)} MW`);
  assert.equal(
    observedDeepSpaceFusionAtOnePctSolar,
    true,
    'Expected Fusion Core to sustain >= 50 MW at <= 5% deep-space solar'
  );

  // Verify space_platform_1 and space_platform_2 were untouched
  assert.equal(h.spacePlatformEngine.getPlatform('space_platform_1')?.name, 'White Science Station');
  assert.equal(h.spacePlatformEngine.getPlatform('space_platform_2')?.name, 'Capy Transport Ship');

  // Verify Flagship reached Solar System Edge, ventured into Booped Planet corridor, and harvested Promethium chunks
  const flagshipSnap = h.spacePlatformEngine.getPlatform('space_platform_3')!;
  assert.equal(flagshipSnap.solarSystemEdgeReached, true, 'solarSystemEdgeReached must be true');
  assert.ok((flagshipSnap.maxShatteredDistanceKm ?? 0) > 0, 'Expected maxShatteredDistanceKm > 0');
  assert.ok(
    (flagshipSnap.promethiumChunksHarvested ?? 0) > 0,
    `Expected promethiumChunksHarvested > 0, got ${flagshipSnap.promethiumChunksHarvested}`
  );
  assert.equal(flagshipSnap.locationPlanetId, 'capys_world', 'Flagship should return to Capys World orbit');

  // Verify promethiumChunksHarvested survives Save/Load serialization round-trip!
  const serialized = h.spacePlatformEngine.serialize();
  const restored = new CapytorioSpacePlatformEngine();
  restored.hydrate(serialized);
  const restoredSnap = restored.getPlatform('space_platform_3')!;
  assert.equal(restoredSnap.solarSystemEdgeReached, true);
  assert.equal(restoredSnap.maxShatteredDistanceKm, flagshipSnap.maxShatteredDistanceKm);
  assert.equal(
    restoredSnap.promethiumChunksHarvested,
    flagshipSnap.promethiumChunksHarvested,
    'promethiumChunksHarvested must persist across serialize/hydrate'
  );

  // Verify Promethium Science Packs arrived on Capys World (in Labs and/or Cargo Landing Pad)
  const capysMachines = h.capysEngine.getMachineListReadonly();
  const promInLabs = capysMachines
    .filter((m) => m.variantItemId === 'lab' || m.variantItemId === 'biolab')
    .reduce((sum, m) => sum + (m.inputBuffer.promethium_science_pack ?? 0), 0);
  const promOnPad = capysMachines
    .filter((m) => m.variantItemId === 'cargo_landing_pad')
    .reduce((sum, m) => sum + (m.outputBuffer.promethium_science_pack ?? 0), 0);
  assert.ok(
    promInLabs > 0 || promOnPad > 0,
    `Expected live Promethium Science drop-pod delivery on Capys World (labs=${promInLabs}, pad=${promOnPad})`
  );

  // Verify zero fluid mixing on the Flagship (5 distinct fluid networks: cold, hot, water, fuel, oxidizer)
  const flagshipEngine = h.universe.getSurfaceEngine('space_platform_3')!;
  const allFlagshipMachines = flagshipEngine.getMachineListReadonly();
  for (const m of allFlagshipMachines) {
    assert.equal(
      flagshipEngine.fluidNetwork.hasMixingWarningForMachine(m.id),
      false,
      `Flagship machine ${m.variantItemId} at (${m.gx},${m.gz}) must not have a fluid mixing warning`
    );
  }
  const fluidProbes: ReadonlyArray<{ gx: number; gz: number; expectedFluid: string; label: string }> = [
    { gx: -13, gz: 6, expectedFluid: 'fluoroketone_cold', label: 'Cold Fluoroketone' },
    { gx: -15, gz: 0, expectedFluid: 'fluoroketone_hot', label: 'Hot Fluoroketone' },
    { gx: 0, gz: 6, expectedFluid: 'water', label: 'Water Header' },
    { gx: -3, gz: 10, expectedFluid: 'thruster_fuel', label: 'Thruster Fuel' },
    { gx: 2, gz: 10, expectedFluid: 'thruster_oxidizer', label: 'Thruster Oxidizer' },
  ];
  const seenFluidSegIds = new Set<number>();
  for (const probe of fluidProbes) {
    const pipe = flagshipEngine.getMachineAt(probe.gx, probe.gz);
    assert.ok(pipe, `Expected ${probe.label} pipe at (${probe.gx},${probe.gz})`);
    const segId = flagshipEngine.fluidNetwork.getPrimarySegmentIdForMachine(pipe.id);
    assert.ok(
      segId !== null && segId !== undefined && segId >= 0,
      `Expected valid fluid segment for ${probe.label} pipe at (${probe.gx},${probe.gz})`
    );
    assert.equal(
      seenFluidSegIds.has(segId),
      false,
      `${probe.label} segment ${segId} collided with another Flagship fluid network`
    );
    seenFluidSegIds.add(segId);
    const seg = flagshipEngine.fluidNetwork.getSegmentById(segId);
    assert.ok(seg, `Expected fluid segment metadata for ${probe.label}`);
    if (seg.fluidId !== null) {
      assert.equal(
        seg.fluidId,
        probe.expectedFluid,
        `Expected ${probe.label} segment to carry ${probe.expectedFluid}, got ${seg.fluidId}`
      );
    }
  }
  assert.equal(seenFluidSegIds.size, 5, 'Expected 5 isolated fluid segments on the Flagship');
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'railgun_turret').length,
    2,
    'Expected 2 Railgun Turrets'
  );
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'rocket_turret').length,
    2,
    'Expected 2 Rocket Turrets'
  );
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'gun_turret').length,
    2,
    'Expected 2 Gun Turrets'
  );
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'thruster').length,
    3,
    'Expected 3 Stern Thrusters'
  );
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'fusion_reactor').length,
    1,
    'Expected 1 Fusion Reactor'
  );
  assert.equal(
    allFlagshipMachines.filter((m) => m.variantItemId === 'fusion_generator').length,
    2,
    'Expected 2 Fusion Generators'
  );

  // Verify zero unlockedTechs mutations & freeBuildMode === false
  assert.equal(h.capysEngine.unlockedTechs.size, initialTechCount);
  assert.equal(h.capysEngine.freeBuildMode, false);
  assert.equal(flagshipEngine.freeBuildMode, false);
});

test('Booped Planet Endgame adopts existing Capys World Labs & Cargo Landing Pad without duplication and supports Hub-safe Undo', () => {
  const h = createEndgameTestHarness(1337);

  // Pre-place an existing Biolab, Cargo Landing Pad, and Rocket Silo on Capys World
  h.capysEngine.freeBuildMode = true;
  assert.equal(h.capysEngine.placeMachine('cargo_landing_pad', 10, 10, 0).ok, true);
  assert.equal(h.capysEngine.placeMachine('rocket_silo', 22, 10, 0).ok, true);
  assert.equal(h.capysEngine.placeMachine('biolab', -12, 10, 0).ok, true);
  h.capysEngine.freeBuildMode = false;

  const padBefore = h.capysEngine.getMachineAt(10, 10)!;
  padBefore.orbitalRequests = [{ itemId: 'space_science_pack', minCount: 200 }];

  const runner = new CapytorioEndgameTutorialRunner(
    h.capysEngine,
    h.starterHost,
    h.spaceShipHost
  );
  runner.setSpeed(4);
  runner.start();

  // Build through Phase 0 (Fusion & Hull) + into Phase 1 (Bow Defense)
  for (let i = 0; i < 60; i++) {
    h.stepUniverse(0.25);
    runner.tick(0.25);
    if (runner.getSnapshot().phaseIndex >= 1 && runner.canUndoStep()) break;
  }

  assert.equal(runner.canUndoStep(), true);
  assert.equal(runner.undoLastStep().ok, true);
  assert.equal(runner.getStatus(), 'paused');

  // Hub must NEVER be undone by repeated Undo calls
  const platEng = h.universe.getSurfaceEngine('space_platform_1')!;
  while (runner.canUndoStep()) {
    if (!runner.undoLastStep().ok) break;
  }
  assert.ok(
    platEng.getMachineListReadonly().some((m) => m.variantItemId === 'space_platform_hub'),
    'Space Platform Hub must be protected against Undo'
  );

  // Resume to full completion and confirm zero duplicate Labs/Pads/Silos and preserved space_science_pack request!
  runner.resume();
  for (let i = 0; i < 6000; i++) {
    h.stepUniverse(0.25);
    runner.tick(0.25);
    if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
  }
  assert.equal(runner.getStatus(), 'completed');

  const capysMachines = h.capysEngine.getMachineListReadonly();
  assert.equal(
    capysMachines.filter((m) => m.variantItemId === 'cargo_landing_pad').length,
    1,
    'Must adopt existing Cargo Landing Pad without duplicating'
  );
  assert.equal(
    capysMachines.filter((m) => m.variantItemId === 'rocket_silo').length,
    1,
    'Must adopt existing Rocket Silo without duplicating'
  );
  assert.equal(
    capysMachines.filter((m) => m.variantItemId === 'lab' || m.variantItemId === 'biolab').length,
    1,
    'Must adopt existing Biolab without duplicating a new Lab'
  );
  assert.ok(
    padBefore.orbitalRequests?.some((r) => r.itemId === 'space_science_pack'),
    'Must preserve existing space_science_pack orbital request when adding promethium_science_pack'
  );
  assert.ok(
    padBefore.orbitalRequests?.some((r) => r.itemId === 'promethium_science_pack'),
    'Must merge promethium_science_pack into existing Cargo Landing Pad requests'
  );
});
