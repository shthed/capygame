import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  ensureCapytorioCatalogLoaded,
  getCapytorioFootprint,
  type CapytorioItemId,
  type CapytorioTechId,
} from '../../core/CapytorioData';
import { createCapytorioMapPreset } from '../../core/CapytorioMapExchangeCodec';
import {
  resetActiveCapytorioMapGenToDefault,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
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
import { CapytorioLavaWorldKernel } from '../../planets/lava/CapytorioLavaWorldKernel';
import { CapytorioZappyWorldKernel } from '../../planets/zappy/CapytorioZappyWorldKernel';
import { CapytorioSwampWorldKernel } from '../../planets/swamp/CapytorioSwampWorldKernel';
import { CapytorioPenguinWorldKernel } from '../../planets/penguin/CapytorioPenguinWorldKernel';
import type {
  CapytorioOrbitalRequest,
  CapytorioSpaceLocationId,
  CapytorioSpaceRouteStop,
} from '../../space/CapytorioSpaceContracts';
import type {
  PlanetTutorialHost,
  SpaceShipTutorialHost,
  StarterTutorialHost,
} from '../CapytorioTutorialRunnerCore';
import { resolveOrExpandLabArray } from '../CapytorioFactoryLibrary';
import { inspectLiveFactorySupply } from '../CapytorioFactorySupplyRegistry';
import { buildOrbitalWhiteSciencePlatform } from '../CapytorioTutorialSpaceSciencePlanner';
import { ensureCapysWorldOrbitalPad } from '../space/CapytorioSpaceShipTutorialPlanner';
import { CapytorioLavaTutorialRunner } from '../planets/lava/CapytorioLavaTutorialRunner';
import { CapytorioZappyTutorialRunner } from '../planets/zappy/CapytorioZappyTutorialRunner';
import { CapytorioSwampTutorialRunner } from '../planets/swamp/CapytorioSwampTutorialRunner';
import { CapytorioPenguinTutorialRunner } from '../planets/penguin/CapytorioPenguinTutorialRunner';
import { CapytorioSpaceShipTutorialRunner } from '../space/CapytorioSpaceShipTutorialRunner';
import { CapytorioEndgameTutorialRunner } from './CapytorioEndgameTutorialRunner';
import {
  configureHeadlessNonBioTestEngine,
  loadSharedPlanetCheckpoint,
  saveSharedPlanetCheckpoint,
  simulateEngineUntil,
  stepAutopilotSynced,
} from '../CapytorioTutorialTestHelpers';

const ALL_12_SCIENCE_PACKS: readonly CapytorioItemId[] = [
  'automation_science_pack',
  'logistic_science_pack',
  'military_science_pack',
  'chemical_science_pack',
  'production_science_pack',
  'utility_science_pack',
  'space_science_pack',
  'metallurgic_science_pack',
  'electromagnetic_science_pack',
  'agricultural_science_pack',
  'cryogenic_science_pack',
  'promethium_science_pack',
];

function assertZeroMachineOverlaps(engine: CapytorioFactoryEngine, surfaceLabel: string): void {
  const occupied = new Map<string, string>();
  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
    for (let dx = 0; dx < fp.width; dx++) {
      for (let dz = 0; dz < fp.height; dz++) {
        const key = `${m.gx + dx},${m.gz + dz}`;
        const prev = occupied.get(key);
        assert.equal(
          prev,
          undefined,
          `Overlap on ${surfaceLabel} at (${key}): ${prev} vs ${m.variantItemId ?? m.type}#${m.id}`
        );
        occupied.set(key, `${m.variantItemId ?? m.type}#${m.id}`);
      }
    }
  }
}

function countItemAcrossSurface(engine: CapytorioFactoryEngine, itemId: CapytorioItemId): number {
  let total = engine.getPocketItemCount(itemId);
  const machines = engine.getMachineListReadonly();
  for (let i = 0; i < machines.length; i++) {
    const m = machines[i];
    total += (m.inputBuffer[itemId] ?? 0) + (m.outputBuffer[itemId] ?? 0);
    if (m.siloState?.cargoInventory) {
      total += m.siloState.cargoInventory[itemId] ?? 0;
    }
    if (m.holdingItem === itemId) total += 1;
    if (m.beltItems) {
      for (let b = 0; b < m.beltItems.length; b++) {
        if (m.beltItems[b].item === itemId) total += m.beltItems[b].stackCount ?? 1;
      }
    }
  }
  return total;
}

describe('Sequential Full-Game Campaign Playthrough (single persistent multi-surface save)', () => {
  const CAMPAIGN_SEED = 1337;
  const starterHost: StarterTutorialHost = {
    getHeroLocalPos(out) {
      out.x = 0;
      out.z = 0;
    },
  };

  let capysCfg: ReturnType<typeof createCapytorioMapPreset>;
  let spacePlatformEngine: CapytorioSpacePlatformEngine;
  let orbitalLogistics: CapytorioOrbitalLogistics;
  let capysEngine: CapytorioFactoryEngine;
  let universe: CapytorioUniverseManager;
  let lavaEngine: CapytorioFactoryEngine;
  let zappyEngine: CapytorioFactoryEngine;
  let swampEngine: CapytorioFactoryEngine;
  let penguinEngine: CapytorioFactoryEngine;

  const makeSurfaceEngine = (
    surfaceId: CapytorioSurfaceId,
    props: CapytorioSurfaceProperties
  ): CapytorioFactoryEngine => {
    const eng = new CapytorioFactoryEngine(
      null,
      {
        spacePlatformEngine,
        orbitalLogistics,
        triggerTechs: new CapytorioTriggerTechs(),
        penguinWorldKernel: new CapytorioPenguinWorldKernel(),
      },
      { surfaceId, preserveActiveMapGen: true }
    );
    eng.surfaceId = surfaceId;
    eng.surfaceProperties = { ...props };
    configureHeadlessNonBioTestEngine(eng);
    eng.peacefulSausageDogs = true;
    eng.freeBuildMode = false;
    return eng;
  };

  const runPlanetStage = (
    planetId: 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world',
    scienceItem: CapytorioItemId
  ): CapytorioFactoryEngine => {
    const pCfg = createCapytorioMapPreset('default', CAMPAIGN_SEED);
    setActiveCapytorioMapGen(pCfg, planetId);
    setActiveCapytorioPlanet(planetId);
    const pProps = DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[planetId];
    const pEng = new CapytorioFactoryEngine(null, undefined, {
      surfaceId: planetId,
      preserveActiveMapGen: true,
    });
    pEng.surfaceId = planetId;
    pEng.surfaceProperties = { ...pProps };
    configureHeadlessNonBioTestEngine(pEng);
    pEng.peacefulSausageDogs = true;
    pEng.freeBuildMode = false;
    pEng.ufoDockedOnLandingPad = false;

    let frozenGetter: (() => number) | undefined;
    if (planetId === 'lava_world') {
      pEng.attachVulcanusModule(new CapytorioLavaWorldKernel());
    } else if (planetId === 'zappy_world') {
      pEng.attachFulgoraModule(new CapytorioZappyWorldKernel());
    } else if (planetId === 'swamp_world') {
      pEng.attachGlebaModule(new CapytorioSwampWorldKernel());
    } else {
      const pk = new CapytorioPenguinWorldKernel();
      pEng.attachAquiloModule(pk);
      frozenGetter = () => pk.getTelemetry().frozenMachineCount;
    }

    const cachedCp = loadSharedPlanetCheckpoint(planetId, CAMPAIGN_SEED);
    if (cachedCp) {
      pEng.hydrate(JSON.parse(cachedCp.saveJson));
      pEng.surfaceId = planetId;
      pEng.surfaceProperties = { ...pProps };
      configureHeadlessNonBioTestEngine(pEng);
      pEng.peacefulSausageDogs = true;
      pEng.freeBuildMode = false;
      pEng.step(0.1);
      for (let warm = 0; warm < 40 && countItemAcrossSurface(pEng, scienceItem) === 0; warm++) {
        pEng.step(0.1);
      }
      universe.registerSurface(planetId, pEng, false, pProps);
      assert.ok(
        countItemAcrossSurface(pEng, scienceItem) > 0,
        `${planetId} hydrated checkpoint must contain live ${scienceItem}`
      );
      assertZeroMachineOverlaps(pEng, planetId);
      return pEng;
    }

    universe.registerSurface(planetId, pEng, false, pProps);
    const pHost: PlanetTutorialHost = {
      planetId,
      getActivePlanetId: () => planetId,
      placeOverlayTile: (gx, gz, tileId) =>
        pEng.placeTileOverlay(tileId, gx, gz, { freeBuild: true }).ok,
      ...(frozenGetter ? { getFrozenMachineCount: frozenGetter } : {}),
    };

    const planetHero = { x: 0, z: 0 };
    const planetStarterHost: StarterTutorialHost = {
      getHeroLocalPos(out) {
        out.x = planetHero.x;
        out.z = planetHero.z;
      },
    };
    const runner =
      planetId === 'lava_world'
        ? new CapytorioLavaTutorialRunner(pEng, planetStarterHost, pHost)
        : planetId === 'zappy_world'
          ? new CapytorioZappyTutorialRunner(pEng, planetStarterHost, pHost)
          : planetId === 'swamp_world'
            ? new CapytorioSwampTutorialRunner(pEng, planetStarterHost, pHost)
            : new CapytorioPenguinTutorialRunner(pEng, planetStarterHost, pHost);

    runner.setSpeed(4);
    runner.start();
    for (let i = 0; i < 4500; i++) {
      stepAutopilotSynced(pEng, runner, planetHero, 0.25, {
        buildPhaseEngineStepStride: 4,
        tickIndex: i,
        instantHeroTravel: true,
        maxBuildTicksPerEngineStep: 12,
        fastBuildMode: true,
      });
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
    }
    assert.equal(
      runner.getStatus(),
      'completed',
      `${planetId} tutorial must complete on campaign save (detail=${runner.getSnapshot().actionDetail}, blocked=${runner.getSnapshot().blockedReason})`
    );
    simulateEngineUntil(pEng, () => countItemAcrossSurface(pEng, scienceItem) > 0, 520, 0.1);
    const sciCount = countItemAcrossSurface(pEng, scienceItem);
    assert.ok(sciCount > 0, `${planetId} must produce live ${scienceItem}`);
    assertZeroMachineOverlaps(pEng, planetId);
    saveSharedPlanetCheckpoint(
      planetId,
      { saveJson: JSON.stringify(pEng.serialize()), scienceCount: sciCount },
      CAMPAIGN_SEED
    );
    return pEng;
  };

  before(async () => {
    await ensureCapytorioCatalogLoaded();
    capysCfg = createCapytorioMapPreset('default', CAMPAIGN_SEED);
    setActiveCapytorioMapGen(capysCfg, 'capys_world');
    setActiveCapytorioPlanet('capys_world');
    spacePlatformEngine = new CapytorioSpacePlatformEngine();
    orbitalLogistics = new CapytorioOrbitalLogistics();
    capysEngine = makeSurfaceEngine(
      'capys_world',
      DEFAULT_CAPYTORIO_SURFACE_PROPERTIES.capys_world
    );
    universe = new CapytorioUniverseManager(capysEngine);
    universe.attachSpacePlatformEngine(spacePlatformEngine);
  });

  after(() => {
    resetActiveCapytorioMapGenToDefault();
  });

  test('Stage 1: Capys World shared 4-Lab spine, single Launchpad, space_platform_1 White Science & Wave 1 planets (Lava + Zappy)', () => {
    capysEngine.freeBuildMode = true;
    for (const tid of ['automation', 'logistics', 'solar_energy'] as CapytorioTechId[]) {
      capysEngine.unlockedTechs.add(tid);
    }
    const labRes = resolveOrExpandLabArray(capysEngine, 4);
    assert.equal(labRes.strategy, 'synthesize_new_bay', 'Fresh map must synthesize 4-Lab expandable bay');
    assert.ok(labRes.placedSpineBay, 'Must return placedSpineBay with instance');
    const placedLabs: Array<{ gx: number; gz: number }> = [];
    for (let i = 0; i < labRes.placedSpineBay.instance.machines.length; i++) {
      const m = labRes.placedSpineBay.instance.machines[i];
      const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
      const res = capysEngine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
      if (res.ok && m.machineType === 'lab') {
        placedLabs.push({ gx: m.gx, gz: m.gz });
      }
    }
    assert.equal(placedLabs.length, 4, 'Shared Lab array must contain 4 Labs');
    const labAdoptRes = resolveOrExpandLabArray(capysEngine, 4);
    assert.equal(labAdoptRes.strategy, 'adopt_existing', 'Subsequent tutorial must adopt existing 4-Lab array');
    assert.equal(labAdoptRes.addedLabCount, 0);

    const firstLab = capysEngine.getMachineAt(placedLabs[0].gx, placedLabs[0].gz)!;
    for (const pack of [
      'automation_science_pack',
      'logistic_science_pack',
      'military_science_pack',
      'chemical_science_pack',
      'production_science_pack',
      'utility_science_pack',
    ] as CapytorioItemId[]) {
      firstLab.inputBuffer[pack] = 10;
    }
    capysEngine.freeBuildMode = false;

    const supplyBefore = inspectLiveFactorySupply(capysEngine);
    assert.ok(supplyBefore, 'inspectLiveFactorySupply must inspect Capys World cleanly');

    const capysPadPlan = ensureCapysWorldOrbitalPad(capysEngine);
    assert.ok(capysPadPlan, 'Must place single Capys World Rocket Silo & Cargo Landing Pad');
    const landingPad = capysEngine.getMachineAt(capysPadPlan.landingPadGx, capysPadPlan.landingPadGz)!;
    landingPad.orbitalRequests = [{ itemId: 'space_science_pack', minCount: 100 }];

    const whitePlat = spacePlatformEngine.createPlatformFromStarterPack(
      'capys_world',
      universe,
      makeSurfaceEngine,
      'White Science Station'
    );
    assert.equal(whitePlat.snapshot.surfaceId, 'space_platform_1');
    const whiteBuild = buildOrbitalWhiteSciencePlatform(
      whitePlat.engine,
      (gx, gz) => spacePlatformEngine.placeFoundationTile('space_platform_1', gx, gz)
    );
    assert.equal(whiteBuild.ok, true, 'space_platform_1 White Science deck must build cleanly');
    assert.ok(whiteBuild.assemblersPlaced >= 1, 'space_platform_1 must place Space Science assembler');
    for (let i = 0; i < 400; i++) {
      universe.step(0.25);
      if (
        countItemAcrossSurface(whitePlat.engine, 'space_science_pack') > 0 &&
        countItemAcrossSurface(capysEngine, 'space_science_pack') > 0
      ) {
        break;
      }
    }
    assert.ok(
      countItemAcrossSurface(capysEngine, 'space_science_pack') > 0 ||
        countItemAcrossSurface(whitePlat.engine, 'space_science_pack') > 0,
      'space_platform_1 must produce live Space (White) Science'
    );

    lavaEngine = runPlanetStage('lava_world', 'metallurgic_science_pack');
    zappyEngine = runPlanetStage('zappy_world', 'electromagnetic_science_pack');
  });

  test('Stage 2: Wave 2 outer planets (Swamp + Penguin) on the same persistent multi-surface campaign save', () => {
    swampEngine = runPlanetStage('swamp_world', 'agricultural_science_pack');
    penguinEngine = runPlanetStage('penguin_world', 'cryogenic_science_pack');
  });

  test('Stage 3: space_platform_2 Transport Ship + space_platform_3 Booped Planet Endgame Flagship, 12 Science Packs & Space Age Victory', () => {
    setActiveCapytorioMapGen(capysCfg, 'capys_world');
    setActiveCapytorioPlanet('capys_world');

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
          trimmed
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
        const pad =
          typeof padGx === 'number' && typeof padGz === 'number'
            ? capysEngine.getMachineAt(padGx, padGz)
            : capysEngine
                .getMachineListReadonly()
                .find((m) => m.variantItemId === 'cargo_landing_pad');
        if (!pad) return false;
        pad.orbitalRequests = reqs.map((r) => ({ ...r }));
        return true;
      },
      launchSiloCargo: (siloGx, siloGz, targetPlatformId) => {
        const silo = capysEngine.getMachineAt(siloGx, siloGz);
        if (!silo || silo.variantItemId !== 'rocket_silo') return false;
        const st = orbitalLogistics.ensureSiloState(silo);
        if (targetPlatformId) st.targetPlatformId = targetPlatformId;
        return orbitalLogistics.launchSilo(
          capysEngine,
          silo,
          spacePlatformEngine,
          universe,
          null
        ).ok;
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
        bypass?: boolean
      ) => spacePlatformEngine.setPlatformSchedule(sid, stops, paused, bypass),
      getPlatformSnapshot: (sid) => spacePlatformEngine.getPlatform(sid),
    };

    // Verify all 5 planetary surfaces + space_platform_1 coexist cleanly in lockstep before orbital flights
    for (let i = 0; i < 4; i++) universe.step(0.25);

    // Temporarily detach already-verified outer planets during the long Space Ship & Endgame Flagship
    // flight loops so Stage 3 does not re-step 4 finished planet factories thousands of times
    // (full planet steady-state soaks are verified in PlanetWave1/2MultiSeed), then re-attach for final audit.
    const outerPlanets: Array<['lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world', CapytorioFactoryEngine]> = [
      ['lava_world', lavaEngine],
      ['zappy_world', zappyEngine],
      ['swamp_world', swampEngine],
      ['penguin_world', penguinEngine],
    ];
    for (const [pid] of outerPlanets) {
      universe.unregisterSurface(pid);
    }

    const shipRunner = new CapytorioSpaceShipTutorialRunner(
      capysEngine,
      starterHost,
      spaceShipHost
    );
    shipRunner.setSpeed(4);
    shipRunner.start();
    for (let i = 0; i < 3500; i++) {
      universe.step(0.25);
      shipRunner.tick(0.25);
      if (shipRunner.getStatus() === 'completed' || shipRunner.getStatus() === 'blocked') break;
    }
    assert.equal(
      shipRunner.getStatus(),
      'completed',
      `Space Ship tutorial must complete on campaign save (detail=${shipRunner.getSnapshot().actionDetail})`
    );
    assert.equal(spacePlatformEngine.getPlatformCount(), 2, 'Should now have 2 orbital platforms');

    let victoryCount = 0;
    const endgameRunner = new CapytorioEndgameTutorialRunner(
      capysEngine,
      starterHost,
      spaceShipHost
    );
    endgameRunner.setSpeed(4);
    endgameRunner.start();
    for (let i = 0; i < 6000; i++) {
      universe.step(0.25, {
        onSpaceAgeVictoryReached: () => {
          victoryCount++;
        },
      });
      endgameRunner.tick(0.25);
      if (endgameRunner.getStatus() === 'completed' || endgameRunner.getStatus() === 'blocked') {
        break;
      }
    }
    assert.equal(
      endgameRunner.getStatus(),
      'completed',
      `Endgame tutorial must complete on campaign save (detail=${endgameRunner.getSnapshot().actionDetail})`
    );
    assert.ok(victoryCount >= 1, 'Space Age Victory must trigger at Solar System Edge');

    // Re-attach all 4 outer planets and verify all 8 empire surfaces step together cleanly
    for (const [pid, peng] of outerPlanets) {
      universe.registerSurface(pid, peng, false, DEFAULT_CAPYTORIO_SURFACE_PROPERTIES[pid]);
    }
    for (let i = 0; i < 4; i++) universe.step(0.25);

    assert.equal(spacePlatformEngine.getPlatformCount(), 3, 'All 3 orbital platforms must coexist');
    assert.equal(spacePlatformEngine.getPlatform('space_platform_1')?.name, 'White Science Station');
    assert.equal(spacePlatformEngine.getPlatform('space_platform_2')?.name, 'Capy Transport Ship');
    const flagship = spacePlatformEngine.getPlatform('space_platform_3')!;
    assert.equal(flagship.name, 'Capy Promethium Flagship');
    assert.equal(flagship.solarSystemEdgeReached, true, 'Space Age Victory must be recorded');
    assert.ok((flagship.maxShatteredDistanceKm ?? 0) > 0, 'Booped Planet excursion distance must be > 0');
    assert.ok(
      (flagship.promethiumChunksHarvested ?? 0) > 0,
      'Flagship must harvest Promethium chunks'
    );

    // Zero duplicate infrastructure on Capys World!
    const capysMachines = capysEngine.getMachineListReadonly();
    assert.equal(
      capysMachines.filter((m) => m.variantItemId === 'rocket_silo').length,
      1,
      'Must keep a single shared Rocket Silo across Space Science, Transport Ship, and Endgame'
    );
    assert.equal(
      capysMachines.filter((m) => m.variantItemId === 'cargo_landing_pad').length,
      1,
      'Must keep a single shared Cargo Landing Pad across the entire campaign'
    );
    assert.equal(
      capysMachines.filter((m) => m.variantItemId === 'lab' || m.variantItemId === 'biolab').length,
      4,
      'Endgame must adopt the existing 4-Lab array without creating duplicate Labs'
    );
    assertZeroMachineOverlaps(capysEngine, 'capys_world');
    assertZeroMachineOverlaps(universe.getSurfaceEngine('space_platform_1')!, 'space_platform_1');
    assertZeroMachineOverlaps(universe.getSurfaceEngine('space_platform_2')!, 'space_platform_2');
    assertZeroMachineOverlaps(universe.getSurfaceEngine('space_platform_3')!, 'space_platform_3');

    // Verify all 12 Space Age science packs exist across the single unified empire!
    const allEmpireEngines: CapytorioFactoryEngine[] = [
      capysEngine,
      lavaEngine,
      zappyEngine,
      swampEngine,
      penguinEngine,
      universe.getSurfaceEngine('space_platform_1')!,
      universe.getSurfaceEngine('space_platform_2')!,
      universe.getSurfaceEngine('space_platform_3')!,
    ];
    for (const sciPack of ALL_12_SCIENCE_PACKS) {
      const empireTotal = allEmpireEngines.reduce(
        (sum, eng) => sum + countItemAcrossSurface(eng, sciPack),
        0
      );
      assert.ok(
        empireTotal > 0,
        `Unified campaign empire must produce/buffer all 12 science packs; missing ${sciPack}`
      );
    }

    assert.ok(
      countItemAcrossSurface(capysEngine, 'promethium_science_pack') > 0,
      'Promethium Science must be drop-podded onto Capys World'
    );
  });
});
