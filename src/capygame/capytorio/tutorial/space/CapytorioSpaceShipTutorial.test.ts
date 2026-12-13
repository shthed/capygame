import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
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
import { setActiveCapytorioMapGen } from '../../mapgen/CapytorioTerrainGen';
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
import { CapytorioSpaceShipTutorialRunner } from './CapytorioSpaceShipTutorialRunner';
import { planTransportShipDeck } from './CapytorioSpaceShipTutorialPlanner';

function createSpaceShipTestHarness(seed = 421337) {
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
    });
    eng.surfaceId = surfaceId;
    eng.surfaceProperties = { ...props };
    eng.sausageDogsEnabled = false;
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
        trimmed || 'Capy Transport Ship'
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
      const siloState = orbitalLogistics.ensureSiloState(silo);
      if (targetPlatformId !== undefined) siloState.targetPlatformId = targetPlatformId;
      if (siloState.phase === 'building') {
        siloState.rocketPartsBuilt = 100;
        siloState.phase = 'ready';
      }
      return orbitalLogistics.launchSilo(
        capysEngine,
        silo,
        spacePlatformEngine,
        universe,
        makeSurfaceEngine
      ).ok;
    },
    setPlatformDestination: (sid, dest: CapytorioSpaceLocationId | null) =>
      spacePlatformEngine.setPlatformDestination(sid, dest, capysEngine.unlockedTechs, true).ok,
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
    closeRemoteViewSurface: () => {
      remoteViewedSurface = null;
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
  };
}

test('PR 6.1 Engine Fixes: tutorialScheduleBypass, edge unlock, Booped Planet metallic spawns & turret priority', () => {
  const h = createSpaceShipTestHarness(77123);
  const created = h.spacePlatformEngine.createPlatformFromStarterPack(
    'capys_world',
    h.universe,
    h.makeSurfaceEngine,
    'Engine Probe Ship'
  );
  const sid = created.snapshot.surfaceId;
  const eng = created.engine;

  // 1. solar_system_edge unlocks via stellar_discovery_solar_system_edge (not only promethium_science_pack)
  const edgeBlocked = h.spacePlatformEngine.setPlatformDestination(
    sid,
    'solar_system_edge',
    new Set(),
    false
  );
  assert.equal(edgeBlocked.ok, false, 'solar_system_edge should reject zero-tech plot without bypass');
  const edgeAllowed = h.spacePlatformEngine.setPlatformDestination(
    sid,
    'solar_system_edge',
    new Set(['stellar_discovery_solar_system_edge']),
    false
  );
  assert.equal(edgeAllowed.ok, true, 'stellar_discovery_solar_system_edge must unlock solar_system_edge');
  h.spacePlatformEngine.setPlatformDestination(sid, null, new Set(), true);

  // 2. tutorialScheduleBypass allows zero-tech multi-stop schedule auto-advance & survives serialize/hydrate
  assert.equal(eng.freeBuildMode, false);
  assert.equal(eng.unlockedTechs.size, 0);
  const schedOk = h.spacePlatformEngine.setPlatformSchedule(
    sid,
    [
      { planetId: 'capys_world', waitCondition: 'time_elapsed', waitSec: 1 },
      { planetId: 'lava_world', waitCondition: 'time_elapsed', waitSec: 1 },
    ],
    false,
    true
  );
  assert.equal(schedOk, true);
  assert.equal(h.spacePlatformEngine.getPlatform(sid)?.tutorialScheduleBypass, true);

  // Round-trip serialize -> hydrate preserves tutorialScheduleBypass
  const serialized = h.spacePlatformEngine.serialize();
  assert.equal(serialized[0]?.tutorialScheduleBypass, true);
  const restoredSpace = new CapytorioSpacePlatformEngine();
  restoredSpace.hydrate(serialized);
  assert.equal(restoredSpace.getPlatform(sid)?.tutorialScheduleBypass, true);

  // Stepping 1.5s on zero-tech save auto-departs for lava_world!
  for (let i = 0; i < 15; i++) {
    restoredSpace.stepPlatform(sid, eng, 0.1, h.universe);
  }
  const departedSnap = restoredSpace.getPlatform(sid);
  assert.equal(departedSnap?.inTransit, true, 'tutorialScheduleBypass must auto-depart on zero-tech save');
  assert.equal(departedSnap?.destinationPlanetId, 'lava_world');

  // 3. Booped Planet route spawns ALL 4 asteroid kinds (including Metallic kind = 0, never 0%)
  restoredSpace.setPlatformDestination(sid, 'booped_planet', new Set(['promethium_science_pack']), false);
  const seenKinds = new Set<number>();
  for (let i = 0; i < 400; i++) {
    restoredSpace.stepPlatform(sid, eng, 0.25, h.universe);
    const rv = restoredSpace.getRenderView(sid);
    assert.ok(rv);
    for (let k = 0; k < rv.maxChunks; k++) {
      if (rv.chunkActive[k] === 1) seenKinds.add(rv.chunkKind[k]);
    }
    if (seenKinds.size === 4) break;
  }
  assert.ok(seenKinds.has(0), 'Booped Planet route must spawn Metallic (kind=0) asteroids');
  assert.ok(seenKinds.has(1), 'Booped Planet route must spawn Carbonic (kind=1) asteroids');
  assert.ok(seenKinds.has(2), 'Booped Planet route must spawn Oxide (kind=2) asteroids');
  assert.ok(seenKinds.has(3), 'Booped Planet route must spawn Promethium (kind=3) asteroids');

  // 4. Rocket turret fires explosive_rocket & Railgun turret prioritizes Huge (tier=3) over Medium (tier=1)
  // Expand a strip north of Hub for the turrets + west for solar panels
  for (let gz = -6; gz >= -9; gz--) {
    for (let gx = -5; gx <= 4; gx++) {
      h.spacePlatformEngine.placeFoundationTile(sid, gx, gz);
    }
  }
  for (let gx = -6; gx >= -8; gx--) {
    for (let gz = -9; gz <= 4; gz++) {
      h.spacePlatformEngine.placeFoundationTile(sid, gx, gz);
    }
  }
  eng.freeBuildMode = true;
  const rktRes = eng.placeMachine('rocket_turret', -4, -9, 0);
  const railRes = eng.placeMachine('railgun_turret', 1, -9, 0);
  eng.placeMachine('solar_panel', -8, -5, 0);
  eng.placeMachine('solar_panel', -8, -2, 0);
  eng.placeMachine('solar_panel', -8, 1, 0);
  eng.freeBuildMode = false;
  assert.ok(rktRes.ok && rktRes.machine);
  assert.ok(railRes.ok && railRes.machine);
  rktRes.machine.inputBuffer.explosive_rocket = 3;
  railRes.machine.inputBuffer.railgun_ammo = 2;

  // Clear existing chunks in pool
  const rv = h.spacePlatformEngine.getRenderView(sid);
  assert.ok(rv);
  for (let k = 0; k < rv.maxChunks; k++) {
    (rv.chunkActive as Uint8Array)[k] = 0;
  }
  // Step engine once at 1000% solar so railgun gets >25% satisfaction (3 * 0.06 * 10 = 1.8 MW / 5 MW = 36%!)
  eng.solarOutput01 = 10;
  eng.step(0.1);

  const medSlot = h.spacePlatformEngine.spawnTestAsteroid(sid, 0, 1, 1, -14, 0, 0);
  const bigSlot = h.spacePlatformEngine.spawnTestAsteroid(sid, 0, 2, -2, -16, 0, 0);
  const hugeSlot = h.spacePlatformEngine.spawnTestAsteroid(sid, 3, 3, 1, -18, 0, 0);
  h.spacePlatformEngine.stepPlatform(sid, eng, 0.5, h.universe);

  assert.equal(
    rktRes.machine.inputBuffer.explosive_rocket,
    2,
    'rocket_turret must consume explosive_rocket when loaded'
  );
  assert.equal(rv.chunkTier[bigSlot], 0, 'rocket_turret must prioritize and shatter Big (tier=2) asteroid');
  assert.equal(
    railRes.machine.inputBuffer.railgun_ammo,
    1,
    'railgun_turret must fire railgun_ammo'
  );
  assert.equal(
    rv.chunkTier[hugeSlot],
    0,
    'railgun_turret must prioritize Huge (tier=3) asteroid over Medium (tier=1)!'
  );
  assert.equal(
    rv.chunkTier[medSlot],
    1,
    'Medium asteroid should remain untouched while higher-tier targets were prioritized'
  );

  // 5. Verify CapytorioModuleLoader.createFactoryExtensions binds canonical planet kernel keys
  const loaderSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/capygame/capytorio/CapytorioModuleLoader.ts'),
    'utf8'
  );
  assert.ok(loaderSrc.includes('lavaWorldKernel:'), 'CapytorioModuleLoader must bind lavaWorldKernel');
  assert.ok(loaderSrc.includes('zappyWorldKernel:'), 'CapytorioModuleLoader must bind zappyWorldKernel');
  assert.ok(loaderSrc.includes('swampWorldKernel:'), 'CapytorioModuleLoader must bind swampWorldKernel');
  assert.ok(loaderSrc.includes('penguinWorldKernel:'), 'CapytorioModuleLoader must bind penguinWorldKernel');
});

test('PR 6.1 Space Transport Ship Tutorial: full 5-phase standalone build, zero fluid mixing & live Capys <-> Lava round-trip', () => {
  const h = createSpaceShipTestHarness(421337);
  const deck = planTransportShipDeck();
  const runner = new CapytorioSpaceShipTutorialRunner(
    h.capysEngine,
    h.starterHost,
    h.spaceShipHost
  );

  runner.setSpeed(4);
  const startSnap = runner.start();
  assert.equal(startSnap.tutorialId, 'space_ship');
  assert.equal(startSnap.status, 'running');
  assert.equal(startSnap.spaceShip?.awaitingTech, false);
  const shipSid = startSnap.spaceShip?.platformId;
  assert.ok(shipSid && shipSid.startsWith('space_platform_'));
  assert.equal(h.getRemoteViewedSurface(), shipSid);

  const shipEngine = h.universe.getSurfaceEngine(shipSid);
  assert.ok(shipEngine);

  let observedTransitSpeed = 0;
  let observedLavaOrbit = false;
  let observedTurretShot = false;
  let spawnedHazardSlot = -1;

  const dt = 0.25;
  for (let tick = 0; tick < 900; tick++) {
    h.universe.step(dt);
    runner.tick(dt);

    const pSnap = h.spacePlatformEngine.getPlatform(shipSid);
    if (pSnap) {
      if (pSnap.velocityKmPerSec > observedTransitSpeed) {
        observedTransitSpeed = pSnap.velocityKmPerSec;
      }
      if (pSnap.locationPlanetId === 'lava_world') {
        observedLavaOrbit = true;
      }
      // Spawn a Medium asteroid right in front of the bow turrets during transit to verify live firing
      if (pSnap.inTransit && spawnedHazardSlot < 0 && tick > 40) {
        spawnedHazardSlot = h.spacePlatformEngine.spawnTestAsteroid(shipSid, 0, 1, -3, -17, 0, 0);
      } else if (spawnedHazardSlot >= 0 && !observedTurretShot) {
        const rv = h.spacePlatformEngine.getRenderView(shipSid);
        if (rv && (rv.chunkTier[spawnedHazardSlot] === 0 || rv.chunkActive[spawnedHazardSlot] === 0)) {
          observedTurretShot = true;
        }
      }
    }

    if (runner.getStatus() === 'completed') break;
  }

  assert.equal(
    runner.getStatus(),
    'completed',
    `Transport Ship tutorial must complete cleanly (last detail: ${runner.getSnapshot().actionDetail})`
  );
  assert.equal(h.getCompletedCount(), 1);
  assert.ok(observedTransitSpeed > 50, `Ship must reach real thrust velocity (got ${observedTransitSpeed} km/s)`);
  assert.equal(observedLavaOrbit, true, 'Ship must arrive in Lava World orbit');
  assert.equal(observedTurretShot, true, 'Bow gun turrets must shatter medium asteroids in transit');

  // Verify exact machine counts & zero electric poles on ship
  const counts = new Map<string, number>();
  for (const m of shipEngine.getMachineListReadonly()) {
    const v = m.variantItemId ?? m.type;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  assert.equal(counts.get('solar_panel'), deck.expectedCounts.solarPanels);
  assert.equal(counts.get('cargo_bay'), deck.expectedCounts.cargoBays);
  assert.equal(counts.get('gun_turret'), deck.expectedCounts.gunTurrets);
  assert.equal(counts.get('asteroid_collector'), deck.expectedCounts.asteroidCollectors);
  assert.equal(counts.get('crusher'), deck.expectedCounts.crushers);
  assert.equal(counts.get('electric_furnace'), deck.expectedCounts.electricFurnaces);
  assert.equal(counts.get('assembling_machine_2'), deck.expectedCounts.assemblers);
  assert.equal(counts.get('chemical_plant'), deck.expectedCounts.chemicalPlants);
  assert.equal(counts.get('thruster'), deck.expectedCounts.thrusters);
  assert.equal(counts.get('pipe'), deck.expectedCounts.pipes);
  assert.equal(counts.get('small_electric_pole') ?? 0, 0, 'Conductive hull requires zero electric poles');

  // Verify Cargo Bay BFS-chained to Space Platform Hub (59 base + 20 = 79 slots)
  const finalPlatformSnap = h.spacePlatformEngine.getPlatform(shipSid);
  assert.ok(finalPlatformSnap);
  assert.equal(finalPlatformSnap.hubSlotCount, 79, '4x4 Cargo Bay must attach to Hub for 79 slots');
  assert.equal(finalPlatformSnap.locationPlanetId, 'capys_world');
  assert.equal(finalPlatformSnap.schedule.length, 2);
  assert.equal(finalPlatformSnap.tutorialScheduleBypass, true);

  // Verify 3 isolated fluid segments (water, thruster_fuel, thruster_oxidizer) with zero mixing
  const thrusters = shipEngine.getMachineListReadonly().filter((m) => m.variantItemId === 'thruster');
  assert.equal(thrusters.length, 2);
  const t0Fuel = shipEngine.fluidNetwork.getMachineBoxSegment(thrusters[0].id, 0);
  const t1Fuel = shipEngine.fluidNetwork.getMachineBoxSegment(thrusters[1].id, 0);
  const t0Ox = shipEngine.fluidNetwork.getMachineBoxSegment(thrusters[0].id, 1);
  const t1Ox = shipEngine.fluidNetwork.getMachineBoxSegment(thrusters[1].id, 1);
  assert.ok(t0Fuel && t1Fuel && t0Ox && t1Ox);
  assert.equal(t0Fuel.segmentId, t1Fuel.segmentId, 'Twin thrusters must daisy-chain fuel');
  assert.equal(t0Ox.segmentId, t1Ox.segmentId, 'Twin thrusters must daisy-chain oxidizer');
  assert.notEqual(t0Fuel.segmentId, t0Ox.segmentId, 'Fuel and oxidizer segments must never mix');

  // Verify zero-tech & clean-restore invariants
  assert.equal(h.capysEngine.freeBuildMode, false);
  assert.equal(shipEngine.freeBuildMode, false);
  assert.equal(h.capysEngine.unlockedTechs.size, 0);
  assert.equal(shipEngine.unlockedTechs.size, 0);

  // Verify post-completion Take Over + Save/Load keeps schedule running on zero-tech save
  runner.takeOver();
  const savedPlatforms = h.spacePlatformEngine.serialize();
  h.spacePlatformEngine.hydrate(savedPlatforms);
  for (let i = 0; i < 30; i++) {
    h.universe.step(0.25);
  }
  const resumedSnap = h.spacePlatformEngine.getPlatform(shipSid);
  assert.equal(
    resumedSnap?.inTransit,
    true,
    'Transport Ship must keep auto-departing on its Capys <-> Lava schedule after Take Over & Save/Load'
  );
});

test('PR 6.1 Sequential Adoption & Step Undo: preserves space_platform_1 and adopts existing Rocket Silo & Landing Pad', () => {
  const h = createSpaceShipTestHarness(421337);

  // Pre-seed stationary White Science platform (space_platform_1) + Capys World Rocket Silo & Landing Pad
  const whiteStation = h.spacePlatformEngine.createPlatformFromStarterPack(
    'capys_world',
    h.universe,
    h.makeSurfaceEngine,
    'Capy Orbital Science Station'
  );
  assert.equal(whiteStation.snapshot.surfaceId, 'space_platform_1');

  h.capysEngine.freeBuildMode = true;
  assert.equal(h.capysEngine.placeMachine('rocket_silo', 20, 20, 0).ok, true);
  assert.equal(h.capysEngine.placeMachine('cargo_landing_pad', 32, 20, 0).ok, true);
  h.capysEngine.freeBuildMode = false;

  const runner = new CapytorioSpaceShipTutorialRunner(
    h.capysEngine,
    h.starterHost,
    h.spaceShipHost
  );
  runner.setSpeed(4);
  const startSnap = runner.start();
  const transportSid = startSnap.spaceShip?.platformId;
  assert.equal(
    transportSid,
    'space_platform_2',
    'Transport Ship must create space_platform_2 and leave space_platform_1 untouched!'
  );

  // Build Phase 0 -> Phase 1, then test Undo removes newly placed machines without deleting Hub
  for (let i = 0; i < 40; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (runner.getSnapshot().phaseIndex >= 1) break;
  }
  assert.equal(runner.canUndoStep(), true);
  const undoRes = runner.undoLastStep();
  assert.equal(undoRes.ok, true);
  assert.ok(undoRes.changedCount > 0);
  const shipEng = h.universe.getSurfaceEngine(transportSid);
  assert.ok(
    shipEng?.getMachineListReadonly().some((m) => m.variantItemId === 'space_platform_hub'),
    'Undo must never remove space_platform_hub'
  );

  // Resume and run to completion
  runner.resume();
  for (let i = 0; i < 900; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (runner.getStatus() === 'completed') break;
  }
  assert.equal(runner.getStatus(), 'completed');

  // Verify ZERO duplication of Rocket Silo or Cargo Landing Pad on Capys World
  const capysMachines = h.capysEngine.getMachineListReadonly();
  const siloCount = capysMachines.filter((m) => m.variantItemId === 'rocket_silo').length;
  const padCount = capysMachines.filter((m) => m.variantItemId === 'cargo_landing_pad').length;
  assert.equal(siloCount, 1, 'Existing Capys World Rocket Silo must be adopted, not duplicated');
  assert.equal(padCount, 1, 'Existing Capys World Cargo Landing Pad must be adopted, not duplicated');
  assert.equal(
    h.spacePlatformEngine.getPlatform('space_platform_1')?.name,
    'Capy Orbital Science Station',
    'Stationary White Science station must remain intact'
  );
});

test('PR 6.1 Undo & Adoption Edge Cases: repeated Phase 0 undo, mid-phase undo, post-completion undo, Hub safety after manual Ctrl+Z & adopted recipe bypass', () => {
  const h = createSpaceShipTestHarness(421337);
  const runner = new CapytorioSpaceShipTutorialRunner(
    h.capysEngine,
    h.starterHost,
    h.spaceShipHost
  );
  runner.setSpeed(4);
  const startSnap = runner.start();
  const sid = startSnap.spaceShip!.platformId!;
  const shipEng = h.universe.getSurfaceEngine(sid)!;

  // Pre-place an adopted player crusher without tutorialRecipeBypass on zero-tech save
  // (expand foundation first to (6, -9) via tutorial start + phase 0)
  for (let i = 0; i < 40; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (runner.getSnapshot().phaseIndex >= 1) break;
  }

  // 1. Repeated Phase 0 Undo -> rebuild -> Undo -> rebuild must stay aligned to Phase 0 and keep Hub intact
  const u1 = runner.undoLastStep();
  assert.equal(u1.ok, true);
  assert.equal(runner.getSnapshot().phaseIndex, 0);
  runner.resume();
  for (let i = 0; i < 30; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (runner.getSnapshot().phaseIndex >= 1) break;
  }
  assert.equal(runner.getNextUndoStepLabel(), '1. Hull, Solar Wings & Cargo Bay');
  // Simulate manual Ctrl+Z on the platform before calling tutorial Undo
  shipEng.undoLastAction();
  const u2 = runner.undoLastStep();
  assert.equal(u2.ok, true);
  assert.equal(runner.getSnapshot().phaseIndex, 0);
  assert.ok(
    shipEng.getMachineListReadonly().some((m) => m.variantItemId === 'space_platform_hub'),
    'space_platform_hub must survive tutorial Undo even after manual Ctrl+Z'
  );

  // 2. Rebuild Phase 0 + start Phase 1 mid-phase -> Undo mid-phase -> verify fresh activeUndoRecord on rebuild
  runner.resume();
  for (let i = 0; i < 30; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (
      runner.getSnapshot().phaseIndex === 1 &&
      runner.getNextUndoStepLabel()?.startsWith('2.')
    ) {
      break;
    }
  }
  // Place a pre-existing Metallic Crusher manually (zero-tech) to test adopted tutorialRecipeBypass
  shipEng.freeBuildMode = true;
  const preCrusher = shipEng.placeMachine('crusher', 6, -9, 0);
  shipEng.freeBuildMode = false;
  if (preCrusher.ok && preCrusher.machine) {
    preCrusher.machine.tutorialRecipeBypass = false;
  }

  const uMid = runner.undoLastStep();
  assert.equal(uMid.ok, true);
  assert.equal(runner.getSnapshot().phaseIndex, 1);

  // Run full tutorial to completion
  runner.resume();
  for (let i = 0; i < 950; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
    if (runner.getStatus() === 'completed') break;
  }
  assert.equal(runner.getStatus(), 'completed');
  const adoptedCrusher = shipEng.getMachineAt(6, -9);
  assert.equal(adoptedCrusher?.recipeId, 'metallic_asteroid_crushing');
  assert.equal(
    adoptedCrusher?.tutorialRecipeBypass,
    true,
    'Adopted zero-tech crusher must receive tutorialRecipeBypass = true'
  );

  // 3. Post-completion Undo + Resume must NOT immediately re-complete on stale flags
  const completionsBefore = h.getCompletedCount();
  const uPost = runner.undoLastStep();
  assert.equal(uPost.ok, true);
  assert.equal(runner.getSnapshot().phaseIndex, 3);
  runner.resume();
  for (let i = 0; i < 10; i++) {
    h.universe.step(0.25);
    runner.tick(0.25);
  }
  assert.equal(
    h.getCompletedCount(),
    completionsBefore,
    'Post-completion undo + resume must rebuild & re-charge thrusters rather than instantly firing onCompleted'
  );
  assert.notEqual(runner.getStatus(), 'completed');
});
