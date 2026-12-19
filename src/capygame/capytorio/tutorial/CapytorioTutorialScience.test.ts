import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../sim/CapytorioFactoryEngine';
import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
  getCapytorioFootprint,
  getCapytorioInserterReach,
  isCapytorioElectricPoleVariant,
  isCapytorioResearchLab,
  type CapytorioDirection,
} from '../core/CapytorioData';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from '../networks/CapytorioElectricNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { resetActiveCapytorioMapGenToDefault } from '../mapgen/CapytorioTerrainGen';
import {
  DEFAULT_CAPYTORIO_MAP_GEN_CONFIG,
  createCapytorioMapPreset,
} from '../core/CapytorioMapExchangeCodec';
import {
  computeMachineSizeForDir,
  tileKey,
} from './CapytorioTutorialSpatialCore';
import {
  getStampSearchStats,
  instantiateTutorialStamp,
  resetStampSearchStats,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import { inspectLiveFactorySupply } from './CapytorioFactorySupplyRegistry';
import {
  getFluidChaseRangeT,
  getMainBusLaneTForItem,
  inferLiveSpineFromEngine,
  spineLocalToWorld,
  worldToSpineLocal,
} from './CapytorioTutorialSpinePlanner';
import { CapytorioStarterTutorialRunner } from './CapytorioStarterTutorialRunner';
import { CapytorioCoalPowerTutorialRunner } from './CapytorioCoalPowerTutorialRunner';
import {
  BLUE_OIL_GATHERING_PREREQ_TECHS,
  BLUE_SCIENCE_PREREQ_TECHS,
  GREEN_SCIENCE_WING_EXTENSION_STAMP,
  GREEN_SCIENCE_WING_STAMP,
  MILITARY_GRENADE_WALL_STAMP,
  MILITARY_SCIENCE_PACK_EXTENSION_STAMP,
  MILITARY_SCIENCE_PACK_STAMP,
  MILITARY_SCIENCE_PREREQ_TECHS,
  MILITARY_STEEL_AMMO_STAMP,
  RED_SCIENCE_WING_EXTENSION_STAMP,
  RED_SCIENCE_WING_STAMP,
  SCIENCE_CIRCUIT_LINE_STAMP,
  SCIENCE_GEAR_LINE_STAMP,
  SCIENCE_GREEN_GEAR_LINE_STAMP,
  SCIENCE_LAB_ARRAY_STAMP,
  SCIENCE_LAB_EXTENSION_STAMP,
  SCIENCE_LAB_TARGET_COUNT,
  SCIENCE_LOGISTICS_FEEDER_STAMP,
  SPINE_MILITARY_GRENADE_WALL_STAMP,
  SPINE_MILITARY_STEEL_AMMO_STAMP,
  buildBeltDragAction,
  detectLabArrayPortsFromEngine,
  evaluateSciencePowerHeadroom,
  inspectScienceFactoryReadiness,
  planMilitaryScienceWingForEngine,
} from './CapytorioTutorialSciencePlanner';
import {
  BLUE_ENGINE_UNIT_STAMP,
  BLUE_OIL_REFINERY_CHEM_STAMP,
  BLUE_RED_CIRCUIT_STAMP,
  BLUE_SCIENCE_PACK_EXTENSION_STAMP,
  BLUE_SCIENCE_PACK_STAMP,
  SPINE_BLUE_ENGINE_UNIT_STAMP,
  SPINE_BLUE_RED_CIRCUIT_STAMP,
  findBestPumpjackPlacement,
  planChemicalScienceWingForEngine,
  planOilGatheringPumpjackForEngine,
} from './CapytorioTutorialScienceStage3Planner';
import { isSolidOreTile } from './CapytorioTutorialSpatialCore';
import {
  planProductionScienceStageForEngine,
  planUtilityScienceStageForEngine,
} from './CapytorioTutorialScienceStage45Planner';
import { planSpaceScienceSurfaceStageForEngine } from './CapytorioTutorialSpaceSciencePlanner';
import { CapytorioTutorialScienceRunner } from './CapytorioTutorialScienceRunner';
import {
  computeRectGap,
  detectLiveFactoryZones,
  rectsOverlap,
} from './CapytorioTutorialZonePlanner';
import { CAPYTORIO_TUTORIALS } from '../../engine/TutorialCatalog';

function createEngineForSeed(seed: number): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  const cfg = createCapytorioMapPreset('default', seed);
  engine.applyMapGenConfig(cfg, true);
  configureHeadlessNonBioTestEngine(engine);
  return engine;
}

import {
  configureHeadlessNonBioTestEngine,
  loadDiskTutorialCheckpoint as loadSharedDiskTutorialCheckpoint,
  primeConnectedSupplyBeltsForTest,
  saveDiskTutorialCheckpoint as saveSharedDiskTutorialCheckpoint,
  simulateEngineUntil,
  stepAutopilotSynced,
} from './CapytorioTutorialTestHelpers';

let autopilotTickCounter = 0;

function stepAutopilot(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    getStatus?(): string;
    isAwaitingLiveSimulation?(): boolean;
    tick(dt: number): unknown;
    getSnapshot?(): { actionDetail?: string; phaseTitle?: string };
  },
  hero: { x: number; z: number },
  dt: number = 0.05,
  buildPhaseEngineStepStride: number = 4
): void {
  const fastBuild = buildPhaseEngineStepStride > 1;
  stepAutopilotSynced(engine, runner, hero, dt, {
    buildPhaseEngineStepStride: fastBuild ? Math.max(buildPhaseEngineStepStride, 8) : 1,
    tickIndex: autopilotTickCounter++,
    instantHeroTravel: fastBuild,
    maxBuildTicksPerEngineStep: fastBuild ? 256 : 1,
    fastBuildMode: fastBuild,
  });
}

function runStarterToCompletion(
  engine: CapytorioFactoryEngine,
  maxTicks: number = 6500
): { ticks: number; status: string; hero: { x: number; z: number } } {
  const hero = {
    x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
    z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
  };
  const runner = new CapytorioStarterTutorialRunner(engine, {
    getHeroLocalPos(out) {
      out.x = hero.x;
      out.z = hero.z;
    },
  });
  runner.setSpeed(4);
  runner.start();
  let ticks = 0;
  for (; ticks < maxTicks; ticks++) {
    stepAutopilot(engine, runner, hero, 0.05, 4);
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'idle') {
      return { ticks, status: st, hero };
    }
  }
  return { ticks, status: runner.getStatus(), hero };
}

const TUTORIAL_CHECKPOINT_SCHEMA_VERSION = 'capytorio-science-cp-v4';

interface SerializedTutorialCheckpoint {
  schemaVersion: string;
  saveJson: string;
  hero: { x: number; z: number };
}

let cachedSeed424242FreeBuildStarter: SerializedTutorialCheckpoint | null = null;
let cachedSeed424242FreeBuildStarterAndCoal: SerializedTutorialCheckpoint | null = null;
let cachedSeed424242StarterCoalAndScienceStage2: SerializedTutorialCheckpoint | null = null;
let cachedSeed424242StarterCoalAndScienceStage3B: SerializedTutorialCheckpoint | null = null;

function loadDiskTutorialCheckpoint(name: string): SerializedTutorialCheckpoint | null {
  const parsed = loadSharedDiskTutorialCheckpoint<SerializedTutorialCheckpoint>(
    name,
    TUTORIAL_CHECKPOINT_SCHEMA_VERSION
  );
  if (
    parsed &&
    typeof parsed.saveJson === 'string' &&
    parsed.hero &&
    typeof parsed.hero.x === 'number' &&
    typeof parsed.hero.z === 'number'
  ) {
    return parsed;
  }
  return null;
}

function saveDiskTutorialCheckpoint(name: string, cp: SerializedTutorialCheckpoint): void {
  saveSharedDiskTutorialCheckpoint(name, TUTORIAL_CHECKPOINT_SCHEMA_VERSION, cp);
}

function cloneSeed424242FreeBuildStarter(): {
  engine: CapytorioFactoryEngine;
  hero: { x: number; z: number };
} {
  if (!cachedSeed424242FreeBuildStarter) {
    cachedSeed424242FreeBuildStarter = loadDiskTutorialCheckpoint('seed424242-freebuild-starter');
  }
  if (!cachedSeed424242FreeBuildStarter) {
    const engine = createEngineForSeed(424242);
    engine.freeBuildMode = true;
    const starter = runStarterToCompletion(engine, 6500);
    assert.equal(starter.status, 'completed', 'Checkpoint Starter must complete cleanly');
    cachedSeed424242FreeBuildStarter = {
      schemaVersion: TUTORIAL_CHECKPOINT_SCHEMA_VERSION,
      saveJson: JSON.stringify(engine.serialize()),
      hero: { x: starter.hero.x, z: starter.hero.z },
    };
    saveDiskTutorialCheckpoint('seed424242-freebuild-starter', cachedSeed424242FreeBuildStarter);
  }
  const cloned = createEngineForSeed(424242);
  cloned.hydrate(JSON.parse(cachedSeed424242FreeBuildStarter.saveJson));
  cloned.freeBuildMode = true;
  return {
    engine: cloned,
    hero: { ...cachedSeed424242FreeBuildStarter.hero },
  };
}

function cloneSeed424242FreeBuildStarterAndCoal(): {
  engine: CapytorioFactoryEngine;
  hero: { x: number; z: number };
} {
  if (!cachedSeed424242FreeBuildStarterAndCoal) {
    cachedSeed424242FreeBuildStarterAndCoal = loadDiskTutorialCheckpoint(
      'seed424242-freebuild-starter-coal'
    );
  }
  if (!cachedSeed424242FreeBuildStarterAndCoal) {
    const { engine, hero } = cloneSeed424242FreeBuildStarter();
    const coalRunner = new CapytorioCoalPowerTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    coalRunner.setSpeed(4);
    coalRunner.start();
    for (let i = 0; i < 6500 && coalRunner.getStatus() !== 'completed'; i++) {
      stepAutopilot(engine, coalRunner, hero, 0.05);
    }
    assert.equal(coalRunner.getStatus(), 'completed', 'Checkpoint Coal Power must complete after Starter');
    cachedSeed424242FreeBuildStarterAndCoal = {
      schemaVersion: TUTORIAL_CHECKPOINT_SCHEMA_VERSION,
      saveJson: JSON.stringify(engine.serialize()),
      hero: { x: hero.x, z: hero.z },
    };
    saveDiskTutorialCheckpoint(
      'seed424242-freebuild-starter-coal',
      cachedSeed424242FreeBuildStarterAndCoal
    );
  }
  const cloned = createEngineForSeed(424242);
  cloned.hydrate(JSON.parse(cachedSeed424242FreeBuildStarterAndCoal.saveJson));
  cloned.freeBuildMode = true;
  return {
    engine: cloned,
    hero: { ...cachedSeed424242FreeBuildStarterAndCoal.hero },
  };
}

function saveSeed424242StarterCoalAndScienceStage2Checkpoint(
  engine: CapytorioFactoryEngine,
  hero: { x: number; z: number }
): void {
  const cp: SerializedTutorialCheckpoint = {
    schemaVersion: TUTORIAL_CHECKPOINT_SCHEMA_VERSION,
    saveJson: JSON.stringify(engine.serialize()),
    hero: { x: hero.x, z: hero.z },
  };
  cachedSeed424242StarterCoalAndScienceStage2 = cp;
  saveDiskTutorialCheckpoint('seed424242-freebuild-starter-coal-science-stage2', cp);
}

function cloneSeed424242StarterCoalAndScienceStage2(): {
  engine: CapytorioFactoryEngine;
  hero: { x: number; z: number };
} {
  if (!cachedSeed424242StarterCoalAndScienceStage2) {
    cachedSeed424242StarterCoalAndScienceStage2 = loadDiskTutorialCheckpoint(
      'seed424242-freebuild-starter-coal-science-stage2'
    );
  }
  if (!cachedSeed424242StarterCoalAndScienceStage2) {
    const { engine, hero } = cloneSeed424242FreeBuildStarterAndCoal();
    for (const tech of MILITARY_SCIENCE_PREREQ_TECHS) {
      engine.unlockedTechs.add(tech);
    }
    const sciRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      {
        maxStage: 'military',
        createCoalPowerRunner: (eng, host) => new CapytorioCoalPowerTutorialRunner(eng, host),
      }
    );
    sciRunner.setSpeed(4);
    sciRunner.start();
    let sawRed = false;
    let sawGreen = false;
    let sawMil = false;
    for (let i = 0; i < 16000; i++) {
      stepAutopilot(engine, sciRunner, hero, 0.05);
      if (i % 10 === 0) {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0) sawRed = true;
        if (cur.green > 0) sawGreen = true;
        if (cur.military > 0) sawMil = true;
      }
      const st = sciRunner.getStatus();
      if (st === 'completed' || st === 'blocked') break;
    }
    assert.equal(
      sciRunner.getStatus(),
      'completed',
      `Checkpoint Science Stage 2 must complete cleanly: ${sciRunner.getSnapshot().blockedReason}`
    );
    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0) sawRed = true;
        if (cur.green > 0) sawGreen = true;
        if (cur.military > 0) sawMil = true;
        return sawRed && sawGreen && sawMil;
      },
      620
    );
    const stage2Labs = countLabScienceInventory(engine);
    assert.ok(
      stage2Labs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT,
      `Checkpoint Science Stage 2 must have >= ${SCIENCE_LAB_TARGET_COUNT} powered Labs, got ${JSON.stringify(stage2Labs)}`
    );
    assert.ok(
      stage2Labs.red > 0 || sawRed,
      `Checkpoint Science Stage 2 must deliver Red packs to Labs, got ${JSON.stringify(stage2Labs)}`
    );
    assert.ok(
      stage2Labs.green > 0 || sawGreen,
      `Checkpoint Science Stage 2 must deliver Green packs to Labs, got ${JSON.stringify(stage2Labs)}`
    );
    assert.ok(
      stage2Labs.military > 0 || sawMil,
      `Checkpoint Science Stage 2 must deliver Military packs to Labs, got ${JSON.stringify(stage2Labs)}`
    );
    saveSeed424242StarterCoalAndScienceStage2Checkpoint(engine, hero);
  }
  const cloned = createEngineForSeed(424242);
  cloned.hydrate(JSON.parse(cachedSeed424242StarterCoalAndScienceStage2!.saveJson));
  cloned.freeBuildMode = true;
  return {
    engine: cloned,
    hero: { ...cachedSeed424242StarterCoalAndScienceStage2!.hero },
  };
}

function saveSeed424242StarterCoalAndScienceStage3BCheckpoint(
  engine: CapytorioFactoryEngine,
  hero: { x: number; z: number }
): void {
  const cp: SerializedTutorialCheckpoint = {
    schemaVersion: TUTORIAL_CHECKPOINT_SCHEMA_VERSION,
    saveJson: JSON.stringify(engine.serialize()),
    hero: { x: hero.x, z: hero.z },
  };
  cachedSeed424242StarterCoalAndScienceStage3B = cp;
  saveDiskTutorialCheckpoint('seed424242-freebuild-starter-coal-science-stage3b', cp);
}

function cloneSeed424242StarterCoalAndScienceStage3B(): {
  engine: CapytorioFactoryEngine;
  hero: { x: number; z: number };
} {
  if (!cachedSeed424242StarterCoalAndScienceStage3B) {
    cachedSeed424242StarterCoalAndScienceStage3B = loadDiskTutorialCheckpoint(
      'seed424242-freebuild-starter-coal-science-stage3b'
    );
  }
  if (!cachedSeed424242StarterCoalAndScienceStage3B) {
    const { engine, hero } = cloneSeed424242StarterCoalAndScienceStage2();
    for (const tech of [
      ...MILITARY_SCIENCE_PREREQ_TECHS,
      ...BLUE_OIL_GATHERING_PREREQ_TECHS,
    ]) {
      engine.unlockedTechs.add(tech);
    }
    const sciRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      {
        createCoalPowerRunner: (eng, host) => new CapytorioCoalPowerTutorialRunner(eng, host),
      }
    );
    sciRunner.setSpeed(4);
    sciRunner.start();
    let unlockedBlue = false;
    let sawRed = false;
    let sawGreen = false;
    let sawMil = false;
    let sawBlue = false;
    for (let i = 0; i < 24000; i++) {
      stepAutopilot(engine, sciRunner, hero, 0.05);
      if (i % 10 === 0) {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRed = true;
        if (cur.green > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreen = true;
        if (cur.military > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) sawMil = true;
        if (cur.blue > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) sawBlue = true;
      }
      const snap = sciRunner.getSnapshot();
      if (snap.science?.stage === 'await_blue_science_tech' && !unlockedBlue) {
        for (const tech of BLUE_SCIENCE_PREREQ_TECHS) {
          engine.unlockedTechs.add(tech);
        }
        unlockedBlue = true;
      }
      if (snap.status === 'completed' || snap.status === 'blocked') break;
    }
    assert.equal(
      sciRunner.getStatus(),
      'completed',
      `Checkpoint Science Stage 3B must complete cleanly: ${sciRunner.getSnapshot().blockedReason}`
    );
    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRed = true;
        if (cur.green > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreen = true;
        if (cur.military > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) sawMil = true;
        if (cur.blue > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) sawBlue = true;
        return sawRed && sawGreen && sawMil && sawBlue;
      },
      380
    );
    const stage3Labs = countLabScienceInventory(engine);
    assert.ok(
      stage3Labs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT,
      `Checkpoint Science Stage 3B must have >= ${SCIENCE_LAB_TARGET_COUNT} powered Labs, got ${JSON.stringify(stage3Labs)}`
    );
    assert.ok(
      stage3Labs.red > 0 || sawRed,
      `Checkpoint Science Stage 3B must deliver Red packs to Labs, got ${JSON.stringify(stage3Labs)}`
    );
    assert.ok(
      stage3Labs.green > 0 || sawGreen,
      `Checkpoint Science Stage 3B must deliver Green packs to Labs, got ${JSON.stringify(stage3Labs)}`
    );
    assert.ok(
      stage3Labs.military > 0 || sawMil,
      `Checkpoint Science Stage 3B must deliver Military packs to Labs, got ${JSON.stringify(stage3Labs)}`
    );
    assert.ok(
      stage3Labs.blue > 0 || sawBlue,
      `Checkpoint Science Stage 3B must deliver Blue packs to Labs, got ${JSON.stringify(stage3Labs)}`
    );
    saveSeed424242StarterCoalAndScienceStage3BCheckpoint(engine, hero);
  }
  const cloned = createEngineForSeed(424242);
  cloned.hydrate(JSON.parse(cachedSeed424242StarterCoalAndScienceStage3B!.saveJson));
  cloned.freeBuildMode = true;
  return {
    engine: cloned,
    hero: { ...cachedSeed424242StarterCoalAndScienceStage3B!.hero },
  };
}

function countLabScienceInventory(
  engine: CapytorioFactoryEngine
): Record<'red' | 'green' | 'military' | 'blue' | 'labs' | 'poweredLabs', number> {
  let red = 0;
  let green = 0;
  let military = 0;
  let blue = 0;
  let labs = 0;
  let poweredLabs = 0;
  for (const m of engine.machines.values()) {
    if (!isCapytorioResearchLab(m)) continue;
    labs++;
    if ((m.powerSatisfaction01 ?? 0) >= 0.45) poweredLabs++;
    red += m.inputBuffer.automation_science_pack ?? 0;
    green += m.inputBuffer.logistic_science_pack ?? 0;
    military += m.inputBuffer.military_science_pack ?? 0;
    blue += m.inputBuffer.chemical_science_pack ?? 0;
  }
  return { red, green, military, blue, labs, poweredLabs };
}

function assertStampGeometryAndPower(stamp: TutorialStampSpec): void {
  const rotations: CapytorioDirection[] = [0, 1, 2, 3];
  const mirrorModes: boolean[] = stamp.allowMirror === false ? [false] : [false, true];
  const boundsScratch: PoleSupplyBounds = {
    minGx: 0,
    maxGx: 0,
    minGz: 0,
    maxGz: 0,
    cx: 0,
    cz: 0,
  };
  for (const rot of rotations) {
    for (const mirrorX of mirrorModes) {
      const inst = instantiateTutorialStamp(stamp, 100, 100, rot, mirrorX);
      const occupied = new Map<string, string>();
      const poles: Array<{ gx: number; gz: number; w: number; h: number; supply: number }> = [];

      for (const m of inst.machines) {
        const size = computeMachineSizeForDir(m.machineType, m.dir, m.toolId);
        for (let dz = 0; dz < size.h; dz++) {
          for (let dx = 0; dx < size.w; dx++) {
            const key = tileKey(m.gx + dx, m.gz + dz);
            const prev = occupied.get(key);
            assert.equal(
              prev,
              undefined,
              `Stamp "${stamp.id}" (rot=${rot}, mirrorX=${mirrorX}) overlap at (${m.gx + dx},${m.gz + dz}) between ${prev} and ${m.label}`
            );
            occupied.set(key, m.label);
          }
        }
        if (isCapytorioElectricPoleVariant(m.toolId)) {
          const spec =
            CAPYTORIO_ELECTRIC_POLE_SPECS[
              (m.toolId as keyof typeof CAPYTORIO_ELECTRIC_POLE_SPECS) ?? 'small_electric_pole'
            ];
          poles.push({
            gx: m.gx,
            gz: m.gz,
            w: size.w,
            h: size.h,
            supply: spec.supplyAreaDistance,
          });
        }
      }

      assert.ok(
        poles.length > 0,
        `Stamp "${stamp.id}" must include at least one internal electric pole`
      );

      for (const m of inst.machines) {
        if (
          m.machineType === 'belt' ||
          m.machineType === 'splitter' ||
          m.machineType === 'furnace' ||
          m.machineType === 'tunnel' ||
          m.toolId === 'pipe' ||
          m.toolId === 'pipe_to_ground' ||
          isCapytorioElectricPoleVariant(m.toolId)
        ) {
          continue;
        }
        const size = computeMachineSizeForDir(m.machineType, m.dir, m.toolId);
        const covered = poles.some((p) => {
          const b = computePoleSupplyBounds(p.gx, p.gz, p.w, p.h, p.supply, boundsScratch);
          return doesFootprintOverlapSupplyBounds(
            m.gx,
            m.gz,
            size.w,
            size.h,
            b.minGx,
            b.maxGx,
            b.minGz,
            b.maxGz
          );
        });
        assert.ok(
          covered,
          `Stamp "${stamp.id}" (rot=${rot}, mirrorX=${mirrorX}) machine "${m.label}" at (${m.gx},${m.gz}) is not powered by any internal pole`
        );
      }

      // Every inserter must connect two distinct occupied tiles (src != dst)
      for (const m of inst.machines) {
        if (m.machineType !== 'inserter') continue;
        const reach = getCapytorioInserterReach(m.toolId);
        const dx = CAPYTORIO_DIR_DX[m.dir];
        const dz = CAPYTORIO_DIR_DZ[m.dir];
        const srcKey = tileKey(m.gx - dx * reach, m.gz - dz * reach);
        const dstKey = tileKey(m.gx + dx * reach, m.gz + dz * reach);
        assert.ok(
          occupied.has(srcKey),
          `Stamp "${stamp.id}" (rot=${rot}, mirrorX=${mirrorX}) inserter "${m.label}" at (${m.gx},${m.gz}) dir=${m.dir} reach=${reach} has empty pickup tile`
        );
        assert.ok(
          occupied.has(dstKey),
          `Stamp "${stamp.id}" (rot=${rot}, mirrorX=${mirrorX}) inserter "${m.label}" at (${m.gx},${m.gz}) dir=${m.dir} reach=${reach} has empty drop tile`
        );
        assert.notEqual(
          occupied.get(srcKey),
          occupied.get(dstKey),
          `Stamp "${stamp.id}" inserter "${m.label}" picks up and drops on the same machine`
        );
      }
    }
  }
}

test('TutorialCatalog registers Science & Labs autopilot entry in CAPYTORIO_TUTORIALS', () => {
  const entry = CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_science_autopilot');
  assert.ok(entry, 'Expected capytorio_science_autopilot in CAPYTORIO_TUTORIALS');
  assert.equal(entry.launchTarget, 'capytorio_science_autopilot');
  assert.ok(entry.steps.length >= 3, 'Expected descriptive steps for Science & Labs Stages 1-3 + scaling');
});

test('All 23 Science & Labs declarative stamps (Stages 1-3 + corridor-head spine stamps + repeatable extension slices) have valid footprints, inserter reach, and full pole coverage across all rotations and allowed mirrors', () => {
  const stamps: TutorialStampSpec[] = [
    SCIENCE_LAB_ARRAY_STAMP,
    SCIENCE_LAB_EXTENSION_STAMP,
    SCIENCE_GEAR_LINE_STAMP,
    SCIENCE_GREEN_GEAR_LINE_STAMP,
    RED_SCIENCE_WING_STAMP,
    RED_SCIENCE_WING_EXTENSION_STAMP,
    SCIENCE_CIRCUIT_LINE_STAMP,
    SCIENCE_LOGISTICS_FEEDER_STAMP,
    GREEN_SCIENCE_WING_STAMP,
    GREEN_SCIENCE_WING_EXTENSION_STAMP,
    MILITARY_STEEL_AMMO_STAMP,
    MILITARY_GRENADE_WALL_STAMP,
    SPINE_MILITARY_STEEL_AMMO_STAMP,
    SPINE_MILITARY_GRENADE_WALL_STAMP,
    MILITARY_SCIENCE_PACK_STAMP,
    MILITARY_SCIENCE_PACK_EXTENSION_STAMP,
    BLUE_OIL_REFINERY_CHEM_STAMP,
    BLUE_RED_CIRCUIT_STAMP,
    BLUE_ENGINE_UNIT_STAMP,
    SPINE_BLUE_RED_CIRCUIT_STAMP,
    SPINE_BLUE_ENGINE_UNIT_STAMP,
    BLUE_SCIENCE_PACK_STAMP,
    BLUE_SCIENCE_PACK_EXTENSION_STAMP,
  ];
  for (const stamp of stamps) {
    assertStampGeometryAndPower(stamp);
  }

  // Verify redesigned SCIENCE_LOGISTICS_FEEDER_STAMP separates Transport Belt (North) & Inserter (South)
  // onto dedicated single-recipe East-expandable rows with a dedicated gear_in bus (no mixed Gear+Belt row!).
  const feederAssemblers = SCIENCE_LOGISTICS_FEEDER_STAMP.entries.filter(
    (e) => e.machineType === 'assembler'
  );
  assert.equal(
    feederAssemblers.some((e) => e.recipeId === 'iron_gear_wheel'),
    false,
    'Belt & Inserter production line must not mix Iron Gear assemblers into the Belt row'
  );
  assert.equal(
    feederAssemblers.filter((e) => e.recipeId === 'transport_belt').length,
    2,
    'North row must hold 2 tileable Transport Belt assemblers'
  );
  assert.equal(
    feederAssemblers.filter((e) => e.recipeId === 'inserter').length,
    2,
    'South row must hold 2 tileable Inserter assemblers'
  );
  assert.ok(
    SCIENCE_LOGISTICS_FEEDER_STAMP.ports.some((p) => p.id === 'gear_in'),
    'Belt & Inserter production line must expose dedicated gear_in port fed by extendable Gear line'
  );

  // Verify buildBeltDragAction uses plain surface belts across open terrain (zero gratuitous underground hops!)
  try {
    const openEng = createEngineForSeed(424242);
    openEng.freeBuildMode = true;
    const openDrag = buildBeltDragAction(
      openEng,
      { gx: 10, gz: -24 },
      { gx: 36, gz: -24 },
      1,
      new Set<string>(),
      'Test Straight Open Belt',
      'Plain belt across open grass',
      false
    );
    assert.ok(openDrag && openDrag.path.length >= 25, 'Straight open belt route must succeed');
    assert.equal(
      openDrag.tunnels?.length ?? 0,
      0,
      `Long straight open-terrain belt must use plain transport belts with 0 underground hops, got ${openDrag.tunnels?.length ?? 0}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }

  // Real-engine placement test across all 4 rotations of BLUE_OIL_REFINERY_CHEM_STAMP
  // to guarantee zero fluid-box mixing conflicts on refinery + plastic + sulfur plants.
  try {
    for (const rot of [0, 1, 2, 3] as const) {
      const engine = createEngineForSeed(424242);
      engine.freeBuildMode = true;
      for (const tech of [
        ...BLUE_OIL_GATHERING_PREREQ_TECHS,
        ...BLUE_SCIENCE_PREREQ_TECHS,
      ]) {
        engine.unlockedTechs.add(tech);
      }
      let placed = false;
      outer: for (let gx = -56; gx <= 56; gx += 6) {
        for (let gz = -56; gz <= 56; gz += 6) {
          const inst = instantiateTutorialStamp(BLUE_OIL_REFINERY_CHEM_STAMP, gx, gz, rot, false);
          if (
            engine.canFootprintFit(
              inst.bounds.gx,
              inst.bounds.gz,
              inst.bounds.width,
              inst.bounds.height,
              undefined,
              false,
              false
            )
          ) {
            for (const m of inst.machines) {
              const res = engine.placeMachine(
                m.toolId ?? m.machineType,
                m.gx,
                m.gz,
                m.dir,
                m.recipeId,
                m.flipped
              );
              assert.ok(
                res,
                `BLUE_OIL_REFINERY_CHEM_STAMP (rot=${rot}) failed to place ${m.label} (${m.toolId ?? m.machineType}) at (${m.gx},${m.gz})`
              );
            }
            placed = true;
            break outer;
          }
        }
      }
      assert.equal(placed, true, `Should place BLUE_OIL_REFINERY_CHEM_STAMP cleanly at rot=${rot}`);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

function runScienceAdoptAndMilitaryForSeed(seed: number): void {
  try {
    {
      const engine = createEngineForSeed(seed);
      const starterRes = runStarterToCompletion(engine);
      assert.equal(
        starterRes.status,
        'completed',
        `Seed ${seed}: Starter tutorial must complete before Science adoption (ticks=${starterRes.ticks})`
      );

      // Select a non-military tech (or capture current activeTechId) to verify Science tutorial NEVER overrides player research selection
      const initialActiveTech = engine.getUiSnapshot().activeTechId;

      const readinessBefore = inspectScienceFactoryReadiness(engine);
      assert.equal(
        readinessBefore.starterReady,
        true,
        `Seed ${seed}: Completed Starter factory must be detected as starterReady`
      );
      assert.equal(readinessBefore.militaryTechReady, false);

      const hero = { ...starterRes.hero };
      const runner = new CapytorioTutorialScienceRunner(
        engine,
        {
          getHeroLocalPos(out) {
            out.x = hero.x;
            out.z = hero.z;
          },
        },
        { maxStage: 'military' }
      );
      runner.setSpeed(4);
      resetStampSearchStats();
      const startSnap = runner.start();
      const stampStats = getStampSearchStats();
      assert.equal(
        stampStats.fallbackRectScans,
        0,
        `Seed ${seed}: Red/Green Science stamp planning must use O(1) 2D prefix-sum queries with 0 fallback scans, got ${JSON.stringify(stampStats)}`
      );
      assert.ok(
        stampStats.prefixGridBuilds <= 24 && stampStats.candidatePositionsEvaluated <= 120_000,
        `Seed ${seed}: Red/Green Science prefix-sum planning must stay within deterministic op budget, got ${JSON.stringify(stampStats)}`
      );
      assert.equal(
        engine.freeBuildMode,
        false,
        `Seed ${seed}: Science tutorial must preserve engine.freeBuildMode === false`
      );
      assert.notEqual(
        startSnap.status,
        'blocked',
        `Seed ${seed}: Science tutorial should not block on start: ${startSnap.blockedReason}`
      );
      assert.equal(startSnap.science?.adoptedStarter, true);
      assert.equal(startSnap.science?.stage, 'red_green_labs');

      // Clear any active player research so live Labs do not advance background techs during the immutability check
      engine.applySharedPlayerStateSnapshot({
        ...engine.exportSharedPlayerStateSnapshot(),
        activeTechId: null,
        researchQueue: [],
      });

      // Capture initial unlocked techs & spy on selectActiveTech to verify Science tutorial NEVER mutates the player's tech tree
      const unlockedBefore = new Set(engine.getUiSnapshot().unlockedTechs);
      const origSelectActiveTech = engine.selectActiveTech.bind(engine);
      let forcedTechSelections = 0;
      engine.selectActiveTech = ((techId) => {
        forcedTechSelections++;
        return origSelectActiveTech(techId);
      }) as typeof engine.selectActiveTech;

      // Step straight through Red + Green + Military completion on a zero-tech save without any tech gate
      let completed = false;
      for (let tick = 0; tick < 18000; tick++) {
        stepAutopilot(engine, runner, hero, 0.05);
        assert.equal(
          forcedTechSelections,
          0,
          `Seed ${seed}: Science tutorial must never override selectActiveTech`
        );
        const st = runner.getStatus();
        if (st === 'blocked' || st === 'completed' || tick % 20 === 0) {
          const snap = runner.getSnapshot();
          assert.equal(
            snap.science?.awaitingMilitaryTech,
            false,
            `Seed ${seed}: Science tutorial must never stall at a tech gate`
          );
          if (st === 'blocked' || snap.status === 'blocked') {
            assert.fail(
              `Seed ${seed}: Science tutorial blocked at phase "${snap.phaseTitle}" (${snap.actionDetail}): ${snap.blockedReason}`
            );
          }
          if (st === 'completed' || snap.status === 'completed') {
            completed = true;
            break;
          }
        }
      }
      engine.selectActiveTech = origSelectActiveTech;

      assert.equal(
        completed,
        true,
        `Seed ${seed}: Science tutorial did not complete within tick budget (stage=${runner.getSnapshot().science?.stage}, phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail})`
      );

      // Verify the player's tech tree was left completely untouched (no permanent unlocks injected)
      const unlockedAfter = new Set(engine.getUiSnapshot().unlockedTechs);
      assert.deepEqual(
        [...unlockedAfter].sort(),
        [...unlockedBefore].sort(),
        `Seed ${seed}: Science tutorial must leave the player's unlockedTechs untouched`
      );
      assert.equal(
        engine.freeBuildMode,
        false,
        `Seed ${seed}: Science tutorial must restore engine.freeBuildMode === false`
      );

      const readinessAtComplete = inspectScienceFactoryReadiness(engine);
      assert.ok(
        readinessAtComplete.existingRedAssemblerCount >= 10,
        `Seed ${seed}: Expected >= 10 extendable Red Science assemblers, got ${readinessAtComplete.existingRedAssemblerCount}`
      );
      assert.ok(
        readinessAtComplete.existingGreenAssemblerCount >= 12,
        `Seed ${seed}: Expected >= 12 extendable Green Science assemblers, got ${readinessAtComplete.existingGreenAssemblerCount}`
      );
      const labAnchors = Array.from(engine.machines.values())
        .filter((m) => isCapytorioResearchLab(m))
        .map((m) => ({ gx: m.gx, gz: m.gz }));
      const detectedPorts = detectLabArrayPortsFromEngine(engine, labAnchors);
      assert.ok(
        detectedPorts.redPort &&
          detectedPorts.greenPort &&
          detectedPorts.redPort.gx === detectedPorts.greenPort.gx &&
          detectedPorts.redPort.gz === detectedPorts.greenPort.gz,
        `Seed ${seed}: Red and Green science must merge into 1 combined belt feeding Labs`
      );

      simulateEngineUntil(
        engine,
        () => {
          const cur = countLabScienceInventory(engine);
          return cur.red > 0 && cur.green > 0 && cur.military > 0;
        },
        620
      );
      const finalLabState = countLabScienceInventory(engine);
      assert.ok(finalLabState.labs >= SCIENCE_LAB_TARGET_COUNT);
      assert.ok(finalLabState.poweredLabs >= SCIENCE_LAB_TARGET_COUNT);
      assert.ok(
        finalLabState.red > 0 && finalLabState.green > 0 && finalLabState.military > 0,
        `Seed ${seed}: Expected Red, Green, and Military science flowing into Labs at completion, got ${JSON.stringify(finalLabState)}`
      );

      // Re-run safety: starting a second Science tutorial on the completed factory should NOT duplicate Labs
      const labsBeforeRerun = finalLabState.labs;
      const rerunner = new CapytorioTutorialScienceRunner(
        engine,
        {
          getHeroLocalPos(out) {
            out.x = hero.x;
            out.z = hero.z;
          },
        },
        { maxStage: 'military' }
      );
      rerunner.setSpeed(4);
      rerunner.start();
      for (let tick = 0; tick < 400; tick++) {
        stepAutopilot(engine, rerunner, hero, 0.05);
        if (rerunner.getStatus() === 'completed' || rerunner.getStatus() === 'blocked') break;
      }
      assert.equal(
        rerunner.getStatus(),
        'completed',
        `Seed ${seed}: Re-running Science tutorial on an already-complete Science factory should complete cleanly`
      );
      assert.equal(
        countLabScienceInventory(engine).labs,
        labsBeforeRerun,
        `Seed ${seed}: Re-running Science tutorial must not duplicate the Lab array`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
}

test('Science & Labs tutorial adopts completed Starter Factory and automates Red, Green, and Military Science freely without requiring or mutating tech unlocks (seed 424242)', () => {
  runScienceAdoptAndMilitaryForSeed(424242);
});

test('Science & Labs tutorial adopts completed Starter Factory and automates Red, Green, and Military Science freely without requiring or mutating tech unlocks (seed 13371337)', () => {
  runScienceAdoptAndMilitaryForSeed(13371337);
});

test('Science & Labs tutorial auto-bootstraps Starter Factory from a fresh empty map and transitions seamlessly into Labs + Red/Green Science', () => {
  try {
    const engine = createEngineForSeed(777001);
    const readiness = inspectScienceFactoryReadiness(engine);
    assert.equal(readiness.starterReady, false);

    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    let sawRedGreenStage = false;
    const runner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
        onSnapshotChanged(snap) {
          if (snap.science?.stage === 'red_green_labs') sawRedGreenStage = true;
        },
      },
      {
        createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
        maxStage: 'red_green',
      }
    );
    runner.setSpeed(4);
    const startSnap = runner.start();
    assert.equal(startSnap.science?.stage, 'bootstrap_starter');
    assert.equal(startSnap.science?.adoptedStarter, false);

    let sawRedInLabs = false;
    let sawGreenInLabs = false;
    let completed = false;
    for (let tick = 0; tick < 16000; tick++) {
      stepAutopilot(engine, runner, hero, 0.05);
      const st = runner.getStatus();
      if (st === 'blocked' || st === 'completed' || tick % 25 === 0) {
        const snap = runner.getSnapshot();
        const stage = snap.science?.stage;
        if (stage === 'red_green_labs') sawRedGreenStage = true;
        if (sawRedGreenStage && (!sawRedInLabs || !sawGreenInLabs)) {
          const cur = snap.science;
          if ((cur?.redInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRedInLabs = true;
          if ((cur?.greenInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreenInLabs = true;
        }
        if (st === 'blocked' || snap.status === 'blocked') {
          assert.fail(
            `Fresh-map Science tutorial blocked at stage=${snap.science?.stage}, phase="${snap.phaseTitle}", detail="${snap.actionDetail}": ${snap.blockedReason}`
          );
        }
        if (st === 'completed' || snap.status === 'completed') {
          completed = true;
          break;
        }
      }
    }

    assert.equal(sawRedGreenStage, true, 'Expected transition from bootstrap_starter to red_green_labs');
    assert.equal(
      completed,
      true,
      `Fresh-map Science tutorial did not finish in budget (stage=${runner.getSnapshot().science?.stage}, phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail})`
    );

    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRedInLabs = true;
        if (cur.green > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreenInLabs = true;
        return sawRedInLabs && sawGreenInLabs;
      },
      320
    );
    const labState = countLabScienceInventory(engine);
    assert.ok(labState.poweredLabs >= SCIENCE_LAB_TARGET_COUNT);
    assert.ok(
      (labState.red > 0 || sawRedInLabs) && (labState.green > 0 || sawGreenInLabs),
      `Expected Red and Green science flowing into Labs after fresh-map bootstrap, got ${JSON.stringify(labState)}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Science stamp footprint helper matches CapytorioData footprints', () => {
  const labFootprint = getCapytorioFootprint(
    'assembler',
    CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE.assembler
  );
  assert.equal(labFootprint.width, 3);
  assert.equal(labFootprint.height, 3);
});

test('Science runner queueMilitaryPrereqs adopts active prereq and disarms when player switches tech mid-research', () => {
  const engine = createEngineForSeed(424242);
  try {
    // Select a Military prereq first and confirm queueMilitaryPrereqs adopts it without interrupting
    assert.equal(engine.selectActiveTech('steel_processing'), true);
    const runner = new CapytorioTutorialScienceRunner(engine, {
      getHeroLocalPos(out) {
        out.x = 0;
        out.z = 0;
      },
    });
    assert.equal(runner.queueMilitaryPrereqs(), false);
    assert.equal(engine.getUiSnapshot().activeTechId, 'steel_processing');

    // Simulate the player manually switching away to a non-Military tech mid-research
    assert.equal(engine.selectActiveTech('automation'), true);
    // Invoke internal gate helper via public tick after entering await_military_tech state
    const internal = runner as unknown as {
      status: string;
      stage: string;
      tryQueueNextPrereqIfIdle: (explicit?: boolean) => boolean;
    };
    internal.status = 'running';
    internal.stage = 'await_military_tech';
    assert.equal(internal.tryQueueNextPrereqIfIdle(false), false);
    assert.equal(
      engine.getUiSnapshot().activeTechId,
      'automation',
      'Science runner must respect manual player tech switch and not override activeTechId'
    );
    // Subsequent passive ticks remain disarmed even if activeTechId becomes null
    engine.selectActiveTech(null as unknown as 'automation');
    assert.equal(internal.tryQueueNextPrereqIfIdle(false), false);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Science & Labs tutorial completes in Free Build Mode with 0 UFO/pocket items and supports pause, tutorialSausageDogPause sync, and Undo + Resume', () => {
  try {
    const { engine, hero } = cloneSeed424242FreeBuildStarter();
    engine.sausageDogsEnabled = true;
    engine.freeBuildMode = true;
    engine.takeLandingPadItemsToPocket();
    const pocket = (engine as unknown as { pocketItems: Record<string, number> }).pocketItems;
    for (const k of Object.keys(pocket)) {
      delete pocket[k];
    }

    const runner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      { maxStage: 'red_green' }
    );
    runner.setSpeed(4);
    runner.start();
    assert.equal(engine.tutorialSausageDogPause, true, 'Running Science tutorial must set tutorialSausageDogPause');

    // Step until at least 12 machines are placed, then verify pause / resume / undo + resume
    for (let i = 0; i < 600 && runner.getSnapshot().machinesPlaced < 12; i++) {
      stepAutopilot(engine, runner, hero, 0.05, 1);
    }
    assert.ok(runner.getSnapshot().machinesPlaced >= 12);
    runner.pause();
    assert.equal(engine.tutorialSausageDogPause, false, 'pause() must clear tutorialSausageDogPause');
    runner.resume();
    assert.equal(engine.tutorialSausageDogPause, true, 'resume() must restore tutorialSausageDogPause');
    assert.equal(runner.canUndoStep(), true);
    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true, 'Science undoLastStep() must succeed');
    assert.equal(engine.tutorialSausageDogPause, false, 'undoLastStep() pauses runner and clears tutorialSausageDogPause');
    runner.resume();
    assert.equal(engine.tutorialSausageDogPause, true);

    let completed = false;
    for (let i = 0; i < 16000; i++) {
      stepAutopilot(engine, runner, hero, 0.05, 1);
      const snap = runner.getSnapshot();
      if (snap.status === 'blocked') {
        assert.fail(`Free Build Science blocked: ${snap.blockedReason}`);
      }
      if (snap.status === 'completed') {
        completed = true;
        break;
      }
    }
    assert.equal(completed, true, 'Free Build Science tutorial must complete cleanly');
    assert.equal(engine.tutorialSausageDogPause, false, 'Completed Science tutorial must clear tutorialSausageDogPause');
    assert.equal(runner.getSnapshot().machinesCrafted, 0, 'Free Build Science must skip pocket crafting');
    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        return cur.red > 0 && cur.green > 0;
      },
      220
    );
    const finalLabs = countLabScienceInventory(engine);
    assert.ok(finalLabs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT);
    assert.ok(
      finalLabs.red > 0 && finalLabs.green > 0,
      `Expected Red & Green science in Labs, got ${JSON.stringify(finalLabs)}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Science Stage 2 detects Lab Military input port across rotated Lab arrays when re-run without Stage 1 override', () => {
  try {
    for (const rot of [0, 1, 2, 3] as const) {
      const { engine } = cloneSeed424242FreeBuildStarter();

      // Find open spot and place SCIENCE_LAB_ARRAY_STAMP at the explicit rotation `rot`
      let placedInst: ReturnType<typeof instantiateTutorialStamp> | null = null;
      outer: for (let gx = -56; gx <= 56; gx += 4) {
        for (let gz = -56; gz <= 56; gz += 4) {
          const inst = instantiateTutorialStamp(SCIENCE_LAB_ARRAY_STAMP, gx, gz, rot, false);
          if (
            engine.canFootprintFit(
              inst.bounds.gx - 1,
              inst.bounds.gz - 1,
              inst.bounds.width + 2,
              inst.bounds.height + 2,
              undefined,
              false,
              false
            )
          ) {
            for (const m of inst.machines) {
              engine.placeMachine(m.toolId ?? m.machineType, m.gx, m.gz, m.dir, m.recipeId, m.flipped);
            }
            placedInst = inst;
            break outer;
          }
        }
      }
      assert.ok(placedInst, `Should find placement for Lab array at rot=${rot}`);
      const expectedPort = placedInst.ports.find((p) => p.id === 'military_in')!;
      const expectedBluePort = placedInst.ports.find((p) => p.id === 'blue_in')!;

      const labAnchors = Array.from(engine.machines.values())
        .filter((m) => isCapytorioResearchLab(m))
        .map((m) => ({ gx: m.gx, gz: m.gz }));
      const detectedPorts = detectLabArrayPortsFromEngine(engine, labAnchors);
      assert.ok(detectedPorts.militaryPort, `detectLabArrayPortsFromEngine should detect militaryPort (rot=${rot})`);
      assert.ok(detectedPorts.bluePort, `detectLabArrayPortsFromEngine should detect bluePort (rot=${rot})`);
      assert.equal(
        detectedPorts.militaryPort.dir,
        expectedPort.dir,
        `Detected Lab military port dir must match rotated stamp (rot=${rot})`
      );
      assert.equal(
        detectedPorts.bluePort.dir,
        expectedBluePort.dir,
        `Detected Lab blue port dir must match rotated stamp (rot=${rot})`
      );

      // Plan Stage 2 with labMilitaryPortOverride = null (simulating reload / re-run)
      const stage2 = planMilitaryScienceWingForEngine(engine, null, null);
      assert.equal(
        stage2.ok,
        true,
        `Stage 2 should detect rotated Lab array (rot=${rot}) cleanly: ${stage2.blockedReason}`
      );
      assert.ok(stage2.plan?.labMilitaryPort, `Stage 2 plan must resolve labMilitaryPort for rot=${rot}`);
      assert.equal(
        stage2.plan!.labMilitaryPort!.dir,
        expectedPort.dir,
        `Detected Lab military port dir must match rotated stamp (rot=${rot})`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Starter + Coal Power + Science coexistence: Science respects >= 12-tile spacing & leaves Coal Power expansion runway 100% open for post-Science boiler scaling', () => {
  try {
    // 1 & 2. Clone completed Starter Factory + Coal Power Plant (2 Boilers + 4 Steam Engines)
    const { engine, hero } = cloneSeed424242FreeBuildStarterAndCoal();

    const zonesBeforeScience = detectLiveFactoryZones(engine);
    const coalZoneBefore = zonesBeforeScience.zones.find((z) => z.kind === 'coal_power_plant');
    assert.ok(coalZoneBefore, 'ZonePlanner must detect live Coal Power plant');
    assert.ok(coalZoneBefore.expansionRunway, 'Coal Power plant must have an open expansion runway');
    const coalRunway = coalZoneBefore.expansionRunway;

    const boilerCountBefore = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'boiler'
    ).length;
    assert.ok(boilerCountBefore >= 2, `Expected >= 2 Boilers before Science, got ${boilerCountBefore}`);

    // 3. Run Science & Labs tutorial (Red + Green + Military) on the SAME map
    // Pre-unlock Military prereqs here (live 4-tech research is verified in seeds 424242 & 13371337)
    // so coexistence focuses on full Stage 1 + Stage 2 spatial clearance & Coal runway preservation.
    for (const tech of MILITARY_SCIENCE_PREREQ_TECHS) {
      engine.unlockedTechs.add(tech);
    }
    const sciRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      { maxStage: 'military' }
    );
    sciRunner.setSpeed(4);
    sciRunner.start();
    let sawRed = false;
    let sawGreen = false;
    let sawMil = false;
    for (let i = 0; i < 20000; i++) {
      stepAutopilot(engine, sciRunner, hero, 0.05);
      const st = sciRunner.getStatus();
      if (st === 'blocked' || st === 'completed' || i % 20 === 0) {
        const snap = sciRunner.getSnapshot();
        const cur = snap.science;
        if ((cur?.redInLabs ?? 0) > 0) sawRed = true;
        if ((cur?.greenInLabs ?? 0) > 0) sawGreen = true;
        if ((cur?.militaryInLabs ?? 0) > 0) sawMil = true;
        if (st === 'blocked' || snap.status === 'blocked') {
          assert.fail(`Coexistence Science blocked: ${snap.blockedReason}`);
        }
        if (st === 'completed' || snap.status === 'completed') break;
      }
    }
    assert.equal(sciRunner.getStatus(), 'completed', 'Science tutorial must complete cleanly alongside Coal Power');
    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0) sawRed = true;
        if (cur.green > 0) sawGreen = true;
        if (cur.military > 0) sawMil = true;
        return sawRed && sawGreen && sawMil;
      },
      620
    );
    const coexistLabs = countLabScienceInventory(engine);
    assert.ok(
      coexistLabs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT,
      `Coexistence Science must power >= ${SCIENCE_LAB_TARGET_COUNT} Labs, got ${JSON.stringify(coexistLabs)}`
    );
    assert.ok(
      coexistLabs.red > 0 || sawRed,
      `Coexistence Science must deliver Red packs to Labs, got ${JSON.stringify(coexistLabs)}`
    );
    assert.ok(
      coexistLabs.green > 0 || sawGreen,
      `Coexistence Science must deliver Green packs to Labs, got ${JSON.stringify(coexistLabs)}`
    );
    assert.ok(
      coexistLabs.military > 0 || sawMil,
      `Coexistence Science must deliver Military packs to Labs, got ${JSON.stringify(coexistLabs)}`
    );
    saveSeed424242StarterCoalAndScienceStage2Checkpoint(engine, hero);

    // Verify zero Science machines invaded Coal Power's reserved expansion runway
    let invadedRunwayTiles = 0;
    for (let gx = coalRunway.gx; gx < coalRunway.gx + coalRunway.width; gx++) {
      for (let gz = coalRunway.gz; gz < coalRunway.gz + coalRunway.height; gz++) {
        if (engine.getMachineAt(gx, gz)) {
          invadedRunwayTiles++;
        }
      }
    }
    assert.equal(
      invadedRunwayTiles,
      0,
      `Science tutorial must leave 100% of Coal Power's expansion runway uninvaded, found ${invadedRunwayTiles} occupied tiles`
    );

    // Verify Science Labs maintain breathing room away from the Coal Power plant
    const zonesAfterScience = detectLiveFactoryZones(engine);
    const labZoneAfter = zonesAfterScience.zones.find((z) => z.kind === 'science_labs');
    assert.ok(labZoneAfter, 'ZonePlanner must detect live Science Lab array after completion');
    assert.equal(
      rectsOverlap(labZoneAfter.bounds, coalZoneBefore.bounds),
      false,
      'Science Labs must never overlap Coal Power plant'
    );
    const labToCoalGap = computeRectGap(labZoneAfter.bounds, coalZoneBefore.bounds);
    assert.ok(
      labToCoalGap >= 12,
      `Expected >= 12-tile breathing room between Science Labs and Coal Power plant, got ${labToCoalGap}`
    );

    // 4. Re-run Coal Power AFTER Science completes to prove Coal Power still scales in-place (2 -> 4 Boilers)!
    const coalExpandRunner = new CapytorioCoalPowerTutorialRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    coalExpandRunner.setSpeed(4);
    coalExpandRunner.start();
    for (let i = 0; i < 6500 && coalExpandRunner.getStatus() !== 'completed'; i++) {
      stepAutopilot(engine, coalExpandRunner, hero, 0.05);
    }
    assert.equal(
      coalExpandRunner.getStatus(),
      'completed',
      `Post-Science Coal Power expansion must complete cleanly: ${coalExpandRunner.getSnapshot().blockedReason}`
    );
    const boilerCountAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'boiler'
    ).length;
    assert.ok(
      boilerCountAfter > boilerCountBefore,
      `Coal Power must expand boilers in-place after Science (before=${boilerCountBefore}, after=${boilerCountAfter})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Science Stage 3A & 3B end-to-end: Oil Gathering pumpjack naturally triggers oil_processing and delivers Blue Science to 4 Labs', () => {
  try {
    const { engine, hero } = cloneSeed424242StarterCoalAndScienceStage2();

    // Ensure Military + Oil Gathering prerequisites are unlocked so the test jumps straight into
    // Stage 3A (live pumpjack triggering oil_processing) -> Stage 3B (Blue Science)!
    // Deliberately leave oil_processing UNLOCKED=false so Stage 3A must earn it naturally by pumping crude_oil.
    for (const tech of [
      ...MILITARY_SCIENCE_PREREQ_TECHS,
      ...BLUE_OIL_GATHERING_PREREQ_TECHS,
    ]) {
      engine.unlockedTechs.add(tech);
    }
    assert.equal(
      engine.unlockedTechs.has('oil_processing'),
      false,
      'oil_processing must start unresearched so Stage 3A proves natural pumpjack trigger'
    );

    const sciRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      {
        createCoalPowerRunner: (eng, host) => new CapytorioCoalPowerTutorialRunner(eng, host),
      }
    );
    sciRunner.setSpeed(4);
    sciRunner.start();

    let sawOilTriggerUnlock = false;
    let unlockedBlueTechs = false;
    let sawRedInLabs = false;
    let sawGreenInLabs = false;
    let sawMilInLabs = false;
    let sawBlueInLabs = false;
    for (let i = 0; i < 36000; i++) {
      stepAutopilot(engine, sciRunner, hero, 0.05);
      if (!sawOilTriggerUnlock && engine.unlockedTechs.has('oil_processing')) {
        sawOilTriggerUnlock = true;
      }
      const st = sciRunner.getStatus();
      if (st === 'blocked' || st === 'completed' || i % 20 === 0) {
        const snap = sciRunner.getSnapshot();
        const curLabs = snap.science;
        if ((curLabs?.redInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRedInLabs = true;
        if ((curLabs?.greenInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreenInLabs = true;
        if ((curLabs?.militaryInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) sawMilInLabs = true;
        if ((curLabs?.blueInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) sawBlueInLabs = true;
        if (snap.science?.stage === 'await_blue_science_tech' && !unlockedBlueTechs) {
          // Confirm oil_processing was unlocked naturally by Stage 3A pumpjack!
          assert.equal(
            engine.unlockedTechs.has('oil_processing'),
            true,
            'Stage 3A pumpjack must unlock oil_processing naturally before entering await_blue_science_tech'
          );
          // Fast-forward the remaining Blue Science lab researches (sulfur/plastics/advanced_circuit/chemical_science_pack)
          for (const tech of BLUE_SCIENCE_PREREQ_TECHS) {
            engine.unlockedTechs.add(tech);
          }
          unlockedBlueTechs = true;
        }
        if (st === 'blocked' || snap.status === 'blocked') {
          assert.fail(`Stage 3 Science blocked at stage=${snap.science?.stage}: ${snap.blockedReason}`);
        }
        if (st === 'completed' || snap.status === 'completed') break;
      }
    }

    assert.equal(sciRunner.getStatus(), 'completed', 'Full 4-color Science tutorial must complete');
    if (!sawOilTriggerUnlock) {
      simulateEngineUntil(engine, () => engine.unlockedTechs.has('oil_processing'), 30);
      sawOilTriggerUnlock = engine.unlockedTechs.has('oil_processing');
    }
    assert.equal(sawOilTriggerUnlock, true, 'Stage 3A pumpjack must trigger oil_processing naturally');

    primeConnectedSupplyBeltsForTest(engine);
    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        if (cur.red > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRedInLabs = true;
        if (cur.green > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreenInLabs = true;
        if (cur.military > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) sawMilInLabs = true;
        if (cur.blue > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) sawBlueInLabs = true;
        return sawRedInLabs && sawGreenInLabs && sawMilInLabs && sawBlueInLabs;
      },
      360
    );
    const finalLabs = countLabScienceInventory(engine);
    assert.ok(finalLabs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT, `Expected >= 4 powered Labs, got ${finalLabs.poweredLabs}`);
    assert.ok(finalLabs.red > 0 || sawRedInLabs, `Expected Red packs in Labs, got ${JSON.stringify(finalLabs)}`);
    assert.ok(finalLabs.green > 0 || sawGreenInLabs, `Expected Green packs in Labs, got ${JSON.stringify(finalLabs)}`);
    assert.ok(finalLabs.military > 0 || sawMilInLabs, `Expected Military packs in Labs, got ${JSON.stringify(finalLabs)}`);
    const blueDiag =
      finalLabs.blue > 0 || sawBlueInLabs
        ? ''
        : ` | wing=${JSON.stringify(
            Array.from(engine.machines.values())
              .filter(
                (m) =>
                  (m.type === 'assembler' &&
                    ['basic_oil_processing', 'sulfur', 'plastic_bar', 'advanced_circuit', 'pipe', 'engine_unit', 'chemical_science_pack'].includes(
                      m.recipeId ?? ''
                    )) ||
                  (m.type === 'furnace' &&
                    (m.variantItemId === 'stone_furnace' || m.variantItemId === 'steel_furnace'))
              )
              .map((m) => ({
                t: m.type,
                r: m.recipeId ?? m.variantItemId,
                p: `${m.gx},${m.gz}`,
                in: m.inputBuffer,
                out: m.outputBuffer,
                pr: Number((m.craftProgress ?? 0).toFixed(2)),
              }))
          )}`;
    assert.ok(
      finalLabs.blue > 0 || sawBlueInLabs,
      `Expected Blue (Chemical) packs in Labs, got ${JSON.stringify(finalLabs)}${blueDiag}`
    );

    saveSeed424242StarterCoalAndScienceStage3BCheckpoint(engine, hero);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Science in-place scaling: re-running completed 4-color factory enters expand_in_place and splices +2 Labs and wing extensions along runways', () => {
  try {
    const { engine, hero } = cloneSeed424242StarterCoalAndScienceStage3B();
    const initialLabs = countLabScienceInventory(engine);
    const labCountBeforeExpand = initialLabs.labs;
    const redAsmBefore = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'automation_science_pack'
    ).length;
    const blueAsmBefore = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'chemical_science_pack'
    ).length;
    const totalScienceAsmBefore =
      redAsmBefore +
      blueAsmBefore +
      Array.from(engine.machines.values()).filter(
        (m) =>
          m.type === 'assembler' &&
          (m.recipeId === 'logistic_science_pack' || m.recipeId === 'military_science_pack')
      ).length;

    let enteredExpandStage = false;
    const expandRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
        onSnapshotChanged(snap) {
          if (snap.science?.stage === 'expand_in_place') {
            enteredExpandStage = true;
          }
        },
      },
      {
        createCoalPowerRunner: (eng, host) => new CapytorioCoalPowerTutorialRunner(eng, host),
      }
    );
    expandRunner.setSpeed(4);
    expandRunner.start();
    if (expandRunner.getSnapshot().science?.stage === 'expand_in_place') {
      enteredExpandStage = true;
    }
    for (let i = 0; i < 12000; i++) {
      stepAutopilot(engine, expandRunner, hero, 0.05);
      const snap = expandRunner.getSnapshot();
      if (snap.science?.stage === 'expand_in_place') {
        enteredExpandStage = true;
      }
      if (snap.status === 'blocked') {
        assert.fail(`In-place Science expansion blocked: ${snap.blockedReason}`);
      }
      if (snap.status === 'completed') break;
    }

    assert.equal(enteredExpandStage, true, 'Re-running completed 4-color Science must enter expand_in_place');
    assert.equal(expandRunner.getStatus(), 'completed', 'In-place Science expansion must complete cleanly');

    const labsAfterExpand = countLabScienceInventory(engine);
    assert.ok(
      labsAfterExpand.labs >= labCountBeforeExpand + 2,
      `In-place expansion must splice +2 Labs onto Lab runway (before=${labCountBeforeExpand}, after=${labsAfterExpand.labs})`
    );
    const redAsmAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'automation_science_pack'
    ).length;
    const greenAsmAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'logistic_science_pack'
    ).length;
    const milAsmAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'military_science_pack'
    ).length;
    const blueAsmAfter = Array.from(engine.machines.values()).filter(
      (m) => m.type === 'assembler' && m.recipeId === 'chemical_science_pack'
    ).length;
    assert.ok(
      redAsmAfter + greenAsmAfter + milAsmAfter + blueAsmAfter >= 10,
      `In-place expansion must scale at least one Science wing (+2 assemblers), got R=${redAsmAfter} G=${greenAsmAfter} M=${milAsmAfter} B=${blueAsmAfter} (baseline >= 8, prevCheck=${totalScienceAsmBefore})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Smart Coal Power headroom audit detects constrained grids and Science runner lazily invokes Coal Power expansion before building Red & Green Labs', () => {
  try {
    const { engine, hero } = cloneSeed424242FreeBuildStarter();

    // Verify a lightly-loaded Starter factory (40 MW Landing Pad) passes the headroom audit cleanly
    const healthyAudit = evaluateSciencePowerHeadroom(engine, 1.4);
    assert.equal(
      healthyAudit.needsPowerExpansion,
      false,
      `Lightly loaded Starter grid should pass headroom audit: ${JSON.stringify(healthyAudit)}`
    );

    // Simulate a heavy mid-game factory (~32.5 MW base draw on the 40 MW Landing Pad -> ~81% load > 78%)
    // so adding a real 3.6 MW Coal Power plant drops utilization below 78% (~74.5%) and restores full headroom.
    const origGetElectricNet = engine.getElectricNetworkSnapshot.bind(engine);
    engine.getElectricNetworkSnapshot = ((netId?: number) => {
      const snap = origGetElectricNet(netId);
      if (!snap) return null;
      const simulatedDemand = Math.max(snap.totalDemandMw, 32.5);
      const sat = snap.maxCapacityMw > 1e-4 ? Math.min(1, snap.maxCapacityMw / Math.max(1e-4, simulatedDemand)) : 0;
      return {
        ...snap,
        totalDemandMw: simulatedDemand,
        satisfaction01: Math.min(snap.satisfaction01, sat),
      };
    }) as typeof engine.getElectricNetworkSnapshot;

    const audit = evaluateSciencePowerHeadroom(engine, 1.4);
    assert.equal(
      audit.needsPowerExpansion,
      true,
      `Power headroom audit must flag >78% utilization grid: ${JSON.stringify(audit)}`
    );

    let invokedCoalSubRunner = false;
    const sciRunner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      {
        maxStage: 'military',
        createCoalPowerRunner: (eng, host) => {
          invokedCoalSubRunner = true;
          return new CapytorioCoalPowerTutorialRunner(eng, host);
        },
      }
    );
    sciRunner.setSpeed(4);
    sciRunner.start();

    let enteredRedGreen = false;
    for (let i = 0; i < 16000; i++) {
      stepAutopilot(engine, sciRunner, hero, 0.05);
      const snap = sciRunner.getSnapshot();
      if (snap.science?.stage === 'red_green_labs' || snap.science?.stage === 'await_military_tech') {
        enteredRedGreen = true;
        break;
      }
      if (snap.status === 'blocked') {
        assert.fail(`Power-audited Science runner blocked: ${snap.blockedReason}`);
      }
    }

    assert.equal(invokedCoalSubRunner, true, 'Science runner must invoke Coal Power sub-runner when grid headroom fails audit');
    assert.equal(enteredRedGreen, true, 'Science runner must transition seamlessly into red_green_labs after Coal Power expansion');

    simulateEngineUntil(
      engine,
      () => !evaluateSciencePowerHeadroom(engine, 1.4).needsPowerExpansion,
      20
    );
    const postAudit = evaluateSciencePowerHeadroom(engine, 1.4);
    assert.equal(
      postAudit.needsPowerExpansion,
      false,
      `Post-expansion grid (+3.6 MW Coal Power) must satisfy Stage 1 power headroom audit: ${JSON.stringify(postAudit)}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Chemical & Oil Pumpjack & Stage 3A search finds mainland Crude Oil past 480 tiles on default seed 421337, island-oil seed 5362, far-oil seed 9061, and Rail World', () => {
  try {
    const cases: Array<{ label: string; preset: 'default' | 'rail_world'; seed: number; center: { gx: number; gz: number } }> = [
      { label: 'default-seed-421337-shifted-center', preset: 'default', seed: DEFAULT_CAPYTORIO_MAP_GEN_CONFIG.seed, center: { gx: 45, gz: 55 } },
      { label: 'island-oil-seed-5362', preset: 'default', seed: 5362, center: { gx: 0, gz: 0 } },
      { label: 'far-oil-seed-9061', preset: 'default', seed: 9061, center: { gx: 0, gz: 0 } },
      { label: 'rail-world-default-seed', preset: 'rail_world', seed: DEFAULT_CAPYTORIO_MAP_GEN_CONFIG.seed, center: { gx: 45, gz: 55 } },
    ];

    for (const tc of cases) {
      const engine = new CapytorioFactoryEngine();
      const cfg = createCapytorioMapPreset(tc.preset, tc.seed);
      engine.applyMapGenConfig(cfg, true);
      const site = findBestPumpjackPlacement(engine, tc.center, new Set());
      assert.ok(site, `${tc.label}: findBestPumpjackPlacement must locate an open mainland Crude Oil well`);
      if (tc.seed === 5362) {
        const stage3A = planOilGatheringPumpjackForEngine(engine);
        assert.equal(
          stage3A.ok,
          true,
          `Seed 5362: Stage 3A Oil Gathering must locate and bridge power to a mainland Pumpjack (${stage3A.blockedReason})`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Chemical & Oil tutorial (Stage 3A & 3B) and all downstream Science stages plan cleanly on default seed 421337 with zero techs unlocked', () => {
  try {
    const engine = createEngineForSeed(DEFAULT_CAPYTORIO_MAP_GEN_CONFIG.seed);
    const hero = { x: 0, z: 0 };
    const host = {
      getHeroLocalPos(out: { x: number; z: number }) {
        out.x = hero.x;
        out.z = hero.z;
      },
      setSelectedTool: () => {},
    };

    const rgRunner = new CapytorioTutorialScienceRunner(engine, host, {
      focusScience: 'red',
      createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
      createCoalPowerRunner: (eng, h) => new CapytorioCoalPowerTutorialRunner(eng, h),
    });
    rgRunner.setSpeed(4);
    rgRunner.start();
    for (let i = 0; i < 15000; i++) {
      stepAutopilot(engine, rgRunner, hero, 0.05);
      const st = rgRunner.getStatus();
      if (st === 'completed' || st === 'blocked') break;
    }
    assert.equal(
      rgRunner.getStatus(),
      'completed',
      `Default seed: Starter + Red/Green bootstrap must complete (${rgRunner.getSnapshot().blockedReason})`
    );

    // Keep tech tree completely unresearched — tutorials must still plan cleanly
    const stage3A = planOilGatheringPumpjackForEngine(engine);
    assert.equal(
      stage3A.ok,
      true,
      `Default seed: Stage 3A Oil Gathering must find and power a Pumpjack past 480 tiles (${stage3A.blockedReason})`
    );

    const stage3B = planChemicalScienceWingForEngine(engine);
    assert.equal(
      stage3B.ok,
      true,
      `Default seed: Stage 3B Chemical & Oil must find mainland Crude Oil and route Refinery + Blue Science (${stage3B.blockedReason})`
    );

    const mil = planMilitaryScienceWingForEngine(engine);
    assert.equal(mil.ok, true, `Default seed: Military Science must plan cleanly (${mil.blockedReason})`);
    const purple = planProductionScienceStageForEngine(engine);
    assert.equal(purple.ok, true, `Default seed: Production (Purple) Science must plan cleanly (${purple.blockedReason})`);
    const yellow = planUtilityScienceStageForEngine(engine);
    assert.equal(yellow.ok, true, `Default seed: Utility (Yellow) Science must plan cleanly (${yellow.blockedReason})`);
    const space = planSpaceScienceSurfaceStageForEngine(engine);
    assert.equal(space.ok, true, `Default seed: Space Science must plan cleanly (${space.blockedReason})`);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Full Science (all, Red -> Green) achieves exact architectural parity with running individual Red then Green tutorials sequentially on the 30-tile Main Bus Spine', () => {
  try {
    const runBatch = (mode: 'full' | 'sequential') => {
      const { engine, hero } = cloneSeed424242FreeBuildStarter();
      const host = {
        getHeroLocalPos: (out: { x: number; z: number }) => {
          out.x = hero.x;
          out.z = hero.z;
        },
        setSelectedTool: () => {},
      };

      const drive = (runner: CapytorioTutorialScienceRunner) => {
        runner.setSpeed(4);
        runner.start();
        for (let i = 0; i < 12000; i++) {
          stepAutopilot(engine, runner, hero, 0.05);
          const st = runner.getStatus();
          if (st === 'completed' || st === 'blocked') break;
        }
        assert.equal(
          runner.getStatus(),
          'completed',
          `Mode ${mode} must complete cleanly (blockedReason=${runner.getSnapshot().blockedReason})`
        );
      };

      if (mode === 'full') {
        drive(
          new CapytorioTutorialScienceRunner(engine, host, {
            focusScience: 'all',
            maxStage: 'red_green',
            createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
          })
        );
      } else {
        drive(
          new CapytorioTutorialScienceRunner(engine, host, {
            focusScience: 'red',
            createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
          })
        );
        simulateEngineUntil(engine, () => countLabScienceInventory(engine).red > 0, 180);
        const redLabs = countLabScienceInventory(engine);
        assert.ok(redLabs.labs >= SCIENCE_LAB_TARGET_COUNT, 'Focused Red Science must place >= 4 Labs');
        assert.ok(redLabs.red > 0, `Focused Red Science must deliver Red Science to Labs, got ${JSON.stringify(redLabs)}`);
        assert.equal(
          Array.from(engine.machines.values()).some(
            (m) => m.type === 'assembler' && m.recipeId === 'logistic_science_pack'
          ),
          false,
          'Focused Red Science must stop after Red Science without building Green Science yet'
        );
        const supplyAfterRed = inspectLiveFactorySupply(engine);
        const redBusGearCount = supplyAfterRed.items.get('iron_gear_wheel')?.busProducerMachineCount ?? 0;
        assert.ok(redBusGearCount >= 4, `Focused Red Science must build a belt-fed Shared Gear bay, got ${redBusGearCount}`);

        drive(
          new CapytorioTutorialScienceRunner(engine, host, {
            focusScience: 'green',
            createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
          })
        );
        const greenLabs = countLabScienceInventory(engine);
        assert.equal(
          greenLabs.labs,
          redLabs.labs,
          `Focused Green Science must adopt existing ${redLabs.labs} Labs without duplicating Labs, got ${greenLabs.labs}`
        );
        const supplyAfterGreen = inspectLiveFactorySupply(engine);
        const greenBusGearBays = (supplyAfterGreen.baysByRecipe.get('iron_gear_wheel') ?? []).filter(
          (b) => !b.isMallChestFed
        );
        const greenBusGearCount = supplyAfterGreen.items.get('iron_gear_wheel')?.busProducerMachineCount ?? 0;
        assert.equal(
          greenBusGearBays.length,
          1,
          `Focused Green Science must reuse/expand the single Shared Gear bay without duplicating it, got ${greenBusGearBays.length} bus bays`
        );
        assert.ok(
          greenBusGearCount >= redBusGearCount && greenBusGearCount <= redBusGearCount + 2,
          `Focused Green Science must adopt or expand-in-place Shared Gear bay (${redBusGearCount} -> <= ${redBusGearCount + 2}), got ${greenBusGearCount}`
        );
      }

      const inferred = inferLiveSpineFromEngine(engine);
      const seg = inferred.rootSegment;
      assert.ok(seg, `Mode ${mode} must establish a live 30-tile spine`);
      assert.equal(seg!.corridorWidth, 30, `Mode ${mode} must use 30-tile Main Spine corridor`);
      assert.ok(inferred.activeBusLanes.has('iron_plate'), `Mode ${mode} must have live Iron Main Bus lane`);
      assert.ok(inferred.activeBusLanes.has('copper_plate'), `Mode ${mode} must have live Copper Main Bus lane`);
      assert.equal(getMainBusLaneTForItem(seg!, 'coal'), null, 'Coal must never be on the Main Bus');
      assert.equal(getMainBusLaneTForItem(seg!, 'plastic_bar'), null, 'Plastic must never be on the Main Bus');

      // Verify zero LONGITUDINAL belts occupy the reserved Fluid & Molten Metal Chase
      // (perpendicular cross-corridor belts are allowed on surface so we never place unnecessary undergrounds over empty grass!).
      const chase = getFluidChaseRangeT(seg!)!;
      let longitudinalBeltsInChase = 0;
      const maxS = Math.max(seg!.nextSA, seg!.nextSB);
      const revSpineDir = ((seg!.spineDir + 2) & 3) as CapytorioDirection;
      for (let s = 0; s <= maxS; s++) {
        for (let t = chase.startT; t <= chase.endT; t++) {
          const w = spineLocalToWorld(seg!, s, t);
          const m = engine.getMachineAt(w.gx, w.gz);
          if (
            m &&
            (m.type === 'belt' || m.type === 'splitter') &&
            (m.dir === seg!.spineDir || m.dir === revSpineDir)
          ) {
            longitudinalBeltsInChase++;
          }
        }
      }
      assert.equal(
        longitudinalBeltsInChase,
        0,
        `Mode ${mode}: reserved t=${chase.startT}..${chase.endT} Fluid & Molten Metal Chase must remain clear of longitudinal belts, found ${longitudinalBeltsInChase}`
      );

      simulateEngineUntil(
        engine,
        () => {
          const cur = countLabScienceInventory(engine);
          return cur.red > 0 && cur.green > 0;
        },
        240
      );
      const labs = countLabScienceInventory(engine);
      assert.ok(labs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT, `Mode ${mode} must power >= 4 Labs`);
      assert.ok(labs.red > 0 && labs.green > 0, `Mode ${mode} must deliver Red & Green science to Labs: ${JSON.stringify(labs)}`);

      const counts: Record<string, number> = {};
      for (const m of engine.machines.values()) {
        if (m.type === 'lab') counts.lab = (counts.lab ?? 0) + 1;
        else if (m.type === 'assembler' && m.recipeId) {
          counts[m.recipeId] = (counts[m.recipeId] ?? 0) + 1;
        }
      }

      return {
        originGx: seg!.originGx,
        originGz: seg!.originGz,
        spineDir: seg!.spineDir,
        corridorWidth: seg!.corridorWidth,
        nextSA: seg!.nextSA,
        nextSB: seg!.nextSB,
        counts,
      };
    };

    const full = runBatch('full');
    const sequential = runBatch('sequential');

    assert.equal(full.originGx, sequential.originGx, 'Full vs Sequential spine originGx must match');
    assert.equal(full.originGz, sequential.originGz, 'Full vs Sequential spine originGz must match');
    assert.equal(full.spineDir, sequential.spineDir, 'Full vs Sequential spineDir must match');
    assert.equal(full.corridorWidth, sequential.corridorWidth, 'Full vs Sequential corridorWidth must match');
    assert.equal(full.nextSA, sequential.nextSA, 'Full vs Sequential Side A bay extent must match');
    assert.equal(full.nextSB, sequential.nextSB, 'Full vs Sequential Side B bay extent must match');
    assert.deepEqual(full.counts, sequential.counts, 'Full vs Sequential Lab & Assembler counts must match identically');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

let cachedSeed190201735Starter:
  | {
      save: ReturnType<CapytorioFactoryEngine['serialize']>;
      hero: { x: number; z: number };
      starterMachineKeys: Set<string>;
    }
  | null = null;

interface SerializedSeed190201735Checkpoint {
  saveJson: string;
  hero: { x: number; z: number };
  starterMachineKeys: string[];
}

function getSeed190201735StarterCheckpoint(): NonNullable<typeof cachedSeed190201735Starter> {
  if (cachedSeed190201735Starter) return cachedSeed190201735Starter;
  const disk = loadSharedDiskTutorialCheckpoint<SerializedSeed190201735Checkpoint>(
    'seed190201735-freebuild-starter-coal',
    TUTORIAL_CHECKPOINT_SCHEMA_VERSION
  );
  if (
    disk &&
    typeof disk.saveJson === 'string' &&
    disk.hero &&
    Array.isArray(disk.starterMachineKeys)
  ) {
    cachedSeed190201735Starter = {
      save: JSON.parse(disk.saveJson),
      hero: { x: disk.hero.x, z: disk.hero.z },
      starterMachineKeys: new Set(disk.starterMachineKeys),
    };
    return cachedSeed190201735Starter;
  }

  const seed = 190201735;
  const baseEngine = createEngineForSeed(seed);
  configureHeadlessNonBioTestEngine(baseEngine);
  baseEngine.freeBuildMode = true;
  const baseHero = { x: 0, z: 0 };
  const baseHost = {
    getHeroLocalPos: (out: { x: number; z: number }) => {
      out.x = baseHero.x;
      out.z = baseHero.z;
    },
    setSelectedTool: () => {},
  };
  const starter = new CapytorioStarterTutorialRunner(baseEngine, baseHost);
  starter.setSpeed(4);
  starter.start();
  for (let i = 0; i < 6000; i++) {
    stepAutopilot(baseEngine, starter, baseHero, 0.05);
    if (starter.getStatus() === 'completed' || starter.getStatus() === 'blocked') break;
  }
  assert.equal(starter.getStatus(), 'completed', 'Seed 190201735 Starter must complete');

  const coal = new CapytorioCoalPowerTutorialRunner(baseEngine, baseHost);
  coal.setSpeed(4);
  coal.start();
  for (let i = 0; i < 6000; i++) {
    stepAutopilot(baseEngine, coal, baseHero, 0.05);
    if (coal.getStatus() === 'completed' || coal.getStatus() === 'blocked') break;
  }
  assert.equal(coal.getStatus(), 'completed', 'Seed 190201735 Coal Power must complete');

  const starterMachineKeys = new Set<string>();
  for (const m of baseEngine.machines.values()) {
    starterMachineKeys.add(`${m.gx},${m.gz}`);
  }
  const serializedSave = baseEngine.serialize();
  saveSharedDiskTutorialCheckpoint<SerializedSeed190201735Checkpoint>(
    'seed190201735-freebuild-starter-coal',
    TUTORIAL_CHECKPOINT_SCHEMA_VERSION,
    {
      saveJson: JSON.stringify(serializedSave),
      hero: { x: baseHero.x, z: baseHero.z },
      starterMachineKeys: Array.from(starterMachineKeys),
    }
  );
  cachedSeed190201735Starter = {
    save: serializedSave,
    hero: { x: baseHero.x, z: baseHero.z },
    starterMachineKeys,
  };
  return cachedSeed190201735Starter;
}

function runSeed190201735ScienceMode(mode: 'full' | 'sequential') {
  const seed = 190201735;
  const { save: starterSave, hero: baseHero, starterMachineKeys } =
    getSeed190201735StarterCheckpoint();

  const assertZeroLongUnbranchedPipes = (engine: CapytorioFactoryEngine, label: string): void => {
    const pipes = Array.from(engine.machines.values()).filter((m) => m.variantItemId === 'pipe');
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
      maxRun <= 4,
      `${label}: found ${maxRun} consecutive unbranched surface pipes (expected <= 4; long runs must use back-to-back underground pipes)`
    );
  };

  const engine = createEngineForSeed(seed);
  engine.hydrate(starterSave);
  configureHeadlessNonBioTestEngine(engine);
  engine.freeBuildMode = true;
  const hero = { x: baseHero.x, z: baseHero.z };
  const host = {
    getHeroLocalPos: (out: { x: number; z: number }) => {
      out.x = hero.x;
      out.z = hero.z;
    },
    setSelectedTool: () => {},
  };
  let sawRedInLabs = false;
  let sawGreenInLabs = false;
  let sawMilInLabs = false;
  let sawBlueInLabs = false;
  const drive = (focus: 'all' | 'red' | 'green' | 'military' | 'blue') => {
    const r = new CapytorioTutorialScienceRunner(engine, host, {
      focusScience: focus,
      createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
      createCoalPowerRunner: (eng, h) => new CapytorioCoalPowerTutorialRunner(eng, h),
    });
    r.setSpeed(4);
    r.start();
    const sampleLabs = () => {
      const curLabs = r.getSnapshot().science;
      if ((curLabs?.redInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) {
        sawRedInLabs = true;
      }
      if ((curLabs?.greenInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) {
        sawGreenInLabs = true;
      }
      if ((curLabs?.militaryInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) {
        sawMilInLabs = true;
      }
      if ((curLabs?.blueInLabs ?? 0) > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) {
        sawBlueInLabs = true;
      }
    };
    for (let i = 0; i < 20000; i++) {
      stepAutopilot(engine, r, hero, 0.05);
      if ((i & 15) === 0) sampleLabs();
      const st = r.getStatus();
      if (st === 'completed' || st === 'blocked') {
        sampleLabs();
        break;
      }
    }
    assert.equal(
      r.getStatus(),
      'completed',
      `Seed 190201735 (${mode}/${focus}) must complete (blocked=${r.getSnapshot().blockedReason})`
    );
  };

  if (mode === 'full') {
    drive('all');
  } else {
    drive('red');
    drive('green');
    drive('military');
    drive('blue');
  }

  const inferred = inferLiveSpineFromEngine(engine);
  const seg = inferred.rootSegment;
  assert.ok(seg, `Seed 190201735 (${mode}) must maintain a live 30-tile spine`);
  assert.equal(seg!.corridorWidth, 30, `Seed 190201735 (${mode}) must use 30-tile corridor`);
  const activeBusList = [...inferred.activeBusLanes.keys()].join(',');
  assert.ok(inferred.activeBusLanes.has('iron_plate'), `Seed 190201735 (${mode}) must have Iron Main Bus [bus=${activeBusList}]`);
  assert.ok(inferred.activeBusLanes.has('copper_plate'), `Seed 190201735 (${mode}) must have Copper Main Bus [bus=${activeBusList}]`);
  assert.ok(
    inferred.activeBusLanes.has('steel_plate'),
    `Seed 190201735 (${mode}) must have Steel Main Bus [steelT=${getMainBusLaneTForItem(seg!, 'steel_plate')} bus=${activeBusList}]`
  );
  assert.equal(getMainBusLaneTForItem(seg!, 'coal'), null, 'Coal must never be on Main Bus');
  assert.equal(getMainBusLaneTForItem(seg!, 'plastic_bar'), null, 'Plastic must never be on Main Bus');

  const chase = getFluidChaseRangeT(seg!)!;
  let chaseLongitudinalBelts = 0;
  const maxS = Math.max(seg!.nextSA, seg!.nextSB);
  const revSpineDir = ((seg!.spineDir + 2) & 3) as CapytorioDirection;
  for (let s = 0; s <= maxS; s++) {
    for (let t = chase.startT; t <= chase.endT; t++) {
      const w = spineLocalToWorld(seg!, s, t);
      const m = engine.getMachineAt(w.gx, w.gz);
      if (
        m &&
        (m.type === 'belt' || m.type === 'splitter') &&
        (m.dir === seg!.spineDir || m.dir === revSpineDir)
      ) {
        chaseLongitudinalBelts++;
      }
    }
  }
  assert.equal(
    chaseLongitudinalBelts,
    0,
    `Seed 190201735 (${mode}): reserved t=${chase.startT}..${chase.endT} Fluid Chase must have 0 longitudinal belts, found ${chaseLongitudinalBelts}`
  );

  // Zero non-mining Science entities placed on solid ore patches
  let scienceOreOverlaps = 0;
  let beltCount = 0;
  let prodCount = 0;
  for (const m of engine.machines.values()) {
    if (m.type === 'belt' || m.type === 'tunnel' || m.type === 'splitter') beltCount++;
    if (
      m.type === 'assembler' ||
      m.type === 'furnace' ||
      m.type === 'lab' ||
      m.type === 'drill' ||
      m.type === 'boiler' ||
      m.type === 'generator'
    ) {
      prodCount++;
    }
    if (starterMachineKeys.has(`${m.gx},${m.gz}`)) continue;
    if (m.type === 'drill') continue;
    if (isSolidOreTile(m.gx, m.gz)) {
      scienceOreOverlaps++;
    }
  }
  assert.equal(
    scienceOreOverlaps,
    0,
    `Seed 190201735 (${mode}): Science stages must place 0 non-mining entities on solid ore tiles, found ${scienceOreOverlaps}`
  );
  const beltRatio = prodCount > 0 ? beltCount / prodCount : Infinity;
  assert.ok(
    beltRatio < 35,
    `Seed 190201735 (${mode}): belt-to-machine ratio must stay < 35 across 4-tier spine + 250t off-spine Oil satellite, got ${beltRatio.toFixed(2)}`
  );

  assertZeroLongUnbranchedPipes(engine, `Seed 190201735 (${mode})`);

  primeConnectedSupplyBeltsForTest(engine);
  simulateEngineUntil(
    engine,
    () => {
      const cur = countLabScienceInventory(engine);
      if (cur.red > 0 || engine.getActiveTechDeliveredCount('automation_science_pack') > 0) sawRedInLabs = true;
      if (cur.green > 0 || engine.getActiveTechDeliveredCount('logistic_science_pack') > 0) sawGreenInLabs = true;
      if (cur.military > 0 || engine.getActiveTechDeliveredCount('military_science_pack') > 0) sawMilInLabs = true;
      if (cur.blue > 0 || engine.getActiveTechDeliveredCount('chemical_science_pack') > 0) sawBlueInLabs = true;
      return sawRedInLabs && sawGreenInLabs && sawMilInLabs && sawBlueInLabs;
    },
    420
  );
  const labs = countLabScienceInventory(engine);
  assert.ok(labs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT, `Seed 190201735 (${mode}) must power >= 4 Labs`);
  assert.ok(
    (labs.red > 0 || sawRedInLabs) &&
      (labs.green > 0 || sawGreenInLabs) &&
      (labs.military > 0 || sawMilInLabs) &&
      (labs.blue > 0 || sawBlueInLabs),
    `Seed 190201735 (${mode}) must deliver Red, Green, Military, and Blue science to Labs: ${JSON.stringify({ labs, sawRedInLabs, sawGreenInLabs, sawMilInLabs, sawBlueInLabs })}`
  );

  return {
    originGx: seg!.originGx,
    originGz: seg!.originGz,
    spineDir: seg!.spineDir,
    corridorWidth: seg!.corridorWidth,
    labs: labs.labs,
    beltRatio,
  };
}

test('Seed 190201735 Full (Red -> Blue) enforces 30-tile spine, Main Bus, zero Fluid Chase belts, zero non-mining ore overlaps, underground pipes, and low belt ratio', () => {
  try {
    const full = runSeed190201735ScienceMode('full');
    assert.equal(full.originGx, 54, 'Seed 190201735 Full spine originGx must match canonical 30-tile layout');
    assert.equal(full.originGz, 141, 'Seed 190201735 Full spine originGz must match canonical 30-tile layout');
    assert.equal(full.spineDir, 2, 'Seed 190201735 Full spineDir must match canonical layout');
    assert.equal(full.corridorWidth, 30, 'Seed 190201735 Full corridorWidth must be 30');
    assert.equal(full.labs, 4, 'Seed 190201735 Full must build 4 Labs');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Seed 190201735 Sequential (Red -> Green -> Military -> Blue) matches Full spine geometry and enforces all zero-ore, Fluid Chase, and underground-pipe invariants', () => {
  try {
    const sequential = runSeed190201735ScienceMode('sequential');
    assert.equal(sequential.originGx, 54, 'Seed 190201735 Sequential originGx must match Full');
    assert.equal(sequential.originGz, 141, 'Seed 190201735 Sequential originGz must match Full');
    assert.equal(sequential.spineDir, 2, 'Seed 190201735 Sequential spineDir must match Full');
    assert.equal(sequential.corridorWidth, 30, 'Seed 190201735 Sequential corridorWidth must match Full');
    assert.equal(sequential.labs, 4, 'Seed 190201735 Sequential Lab count must match Full');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Main Bus head apron protection: buildBeltDragAction(..., allowReleaseInlineApproach=false) never overwrites reserved tiles and Seed 2497431678 isolates Iron & Copper Main Bus trunks with an underground crossing', () => {
  try {
    // 1. Direct unit guard: when allowReleaseInlineApproach === false, buildBeltDragAction must not step onto a reserved inline approach tile
    const unitEngine = new CapytorioFactoryEngine();
    unitEngine.resetToBlankStarterField();
    const reserved = new Set<string>([tileKey(6, 5)]); // Reserved sibling feeder sitting on goal's inline approach tile (goal=(5,5), dir=3 -> inline=(6,5))
    const drag = buildBeltDragAction(
      unitEngine,
      { gx: 9, gz: 5 },
      { gx: 5, gz: 5 },
      3,
      reserved,
      'Copper Main Bus Feed',
      'Must never overwrite reserved Iron feeder at (6, 5)',
      true,
      undefined,
      false
    );
    assert.ok(drag, 'buildBeltDragAction must still find a clean side-load / underground approach around reserved (6, 5)');
    assert.equal(
      drag!.path.some((p) => p.gx === 6 && p.gz === 5),
      false,
      'buildBeltDragAction(..., allowReleaseInlineApproach=false) must never overwrite reserved tile (6, 5)'
    );

    // 2. Live multi-stage regression on Seed 2497431678 (Starter -> Red + Green Science Spine):
    // Iron and Copper Main Bus trunks (t=1 & t=2) must never contaminate each other!
    const engine = createEngineForSeed(2497431678);
    configureHeadlessNonBioTestEngine(engine);
    engine.freeBuildMode = true;
    const hero = { x: 0, z: 4.35 };
    const host = {
      getHeroLocalPos: (out: { x: number; z: number }) => {
        out.x = hero.x;
        out.z = hero.z;
      },
      setSelectedTool: () => {},
    };

    const starter = new CapytorioStarterTutorialRunner(engine, host);
    starter.setSpeed(4);
    starter.start();
    for (let i = 0; i < 6000; i++) {
      stepAutopilot(engine, starter, hero, 0.05);
      if (starter.getStatus() === 'completed' || starter.getStatus() === 'blocked') break;
    }
    assert.equal(starter.getStatus(), 'completed', 'Seed 2497431678 Starter must complete');

    const red = new CapytorioTutorialScienceRunner(engine, host, {
      focusScience: 'red',
      createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
      createCoalPowerRunner: (eng, h) => new CapytorioCoalPowerTutorialRunner(eng, h),
    });
    red.setSpeed(4);
    red.start();
    for (let i = 0; i < 8000; i++) {
      stepAutopilot(engine, red, hero, 0.05);
      if (red.getStatus() === 'completed' || red.getStatus() === 'blocked') break;
    }
    assert.equal(
      red.getStatus(),
      'completed',
      `Seed 2497431678 Red Science must complete (blocked=${red.getSnapshot().blockedReason})`
    );

    // Let plates flow along both Main Bus trunks for 10 sim seconds and verify zero iron/copper mixing on the Main Bus!
    for (let i = 0; i < 200; i++) {
      engine.step(0.05);
    }

    const inferred = inferLiveSpineFromEngine(engine);
    const seg = inferred.rootSegment;
    assert.ok(seg, 'Seed 2497431678 must have a live Science spine');
    const ironT = getMainBusLaneTForItem(seg!, 'iron_plate');
    const copperT = getMainBusLaneTForItem(seg!, 'copper_plate');
    assert.ok(ironT !== null && copperT !== null, 'Seed 2497431678 must have both Iron and Copper Main Bus lanes');

    const maxS = Math.max(seg!.nextSA, seg!.nextSB, 20);
    let copperOnIronBus = 0;
    simulateEngineUntil(
      engine,
      () => {
        let sawFe = false;
        let sawCu = false;
        for (let s = 0; s <= maxS && (!sawFe || !sawCu); s++) {
          const iw = spineLocalToWorld(seg!, s, ironT!);
          const im = engine.getMachineAt(iw.gx, iw.gz);
          if (im?.beltItems?.some((bi) => bi.item === 'iron_plate')) sawFe = true;
          const cw = spineLocalToWorld(seg!, s, copperT!);
          const cm = engine.getMachineAt(cw.gx, cw.gz);
          if (cm?.beltItems?.some((bi) => bi.item === 'copper_plate')) sawCu = true;
        }
        return sawFe && sawCu;
      },
      120
    );
    let ironOnCopperBus = 0;
    let copperOnCopperBus = 0;
    let ironOnIronBus = 0;
    for (let s = 0; s <= maxS; s++) {
      const ironW = spineLocalToWorld(seg!, s, ironT!);
      const ironM = engine.getMachineAt(ironW.gx, ironW.gz);
      if (ironM && (ironM.type === 'belt' || ironM.type === 'tunnel' || ironM.type === 'splitter')) {
        for (const bi of ironM.beltItems) {
          if (bi.item === 'copper_plate') copperOnIronBus++;
          if (bi.item === 'iron_plate') ironOnIronBus++;
        }
      }
      const copperW = spineLocalToWorld(seg!, s, copperT!);
      const copperM = engine.getMachineAt(copperW.gx, copperW.gz);
      if (copperM && (copperM.type === 'belt' || copperM.type === 'tunnel' || copperM.type === 'splitter')) {
        for (const bi of copperM.beltItems) {
          if (bi.item === 'iron_plate') ironOnCopperBus++;
          if (bi.item === 'copper_plate') copperOnCopperBus++;
        }
      }
    }
    assert.equal(
      ironOnCopperBus,
      0,
      `Seed 2497431678 Copper Main Bus (t=${copperT}) must have 0 iron_plate contamination, found ${ironOnCopperBus}`
    );
    assert.equal(
      copperOnIronBus,
      0,
      `Seed 2497431678 Iron Main Bus (t=${ironT}) must have 0 copper_plate contamination, found ${copperOnIronBus}`
    );
    assert.ok(ironOnIronBus > 0, 'Seed 2497431678 Iron Main Bus must actively carry iron_plate');
    assert.ok(copperOnCopperBus > 0, 'Seed 2497431678 Copper Main Bus must actively carry copper_plate');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Seed 421337 full progression: 30-tile Main Spine with 4-tile setbacks, factory-adjacent pumped Oil Refinery, single Coal mine, zero empty-grass tunnels & clear behind-module runway', () => {
  try {
    const engine = createEngineForSeed(421337);
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    const host = {
      getHeroLocalPos(out: { x: number; z: number }) {
        out.x = hero.x;
        out.z = hero.z;
      },
    };
    const drive = (runner: CapytorioStarterTutorialRunner | CapytorioCoalPowerTutorialRunner | CapytorioTutorialScienceRunner): string => {
      runner.setSpeed(4);
      runner.start();
      for (let tick = 0; tick < 6500; tick++) {
        stepAutopilot(engine, runner, hero, 0.05);
        const st = runner.getStatus();
        if (st === 'completed' || st === 'blocked' || st === 'idle') return st;
      }
      return runner.getStatus();
    };

    assert.equal(drive(new CapytorioStarterTutorialRunner(engine, host)), 'completed');
    assert.equal(drive(new CapytorioCoalPowerTutorialRunner(engine, host)), 'completed');
    for (const tech of [
      'automation',
      'logistics',
      'logistic_science_pack',
      ...MILITARY_SCIENCE_PREREQ_TECHS,
      ...BLUE_SCIENCE_PREREQ_TECHS,
    ] as const) {
      engine.unlockedTechs.add(tech);
    }
    engine.freeBuildMode = true;
    assert.equal(
      drive(new CapytorioTutorialScienceRunner(engine, host, { maxStage: 'chemical' })),
      'completed'
    );

    // Step 40s so Crude Oil pumps through inline booster pump into Refinery -> Petroleum Gas
    for (let i = 0; i < 800; i++) engine.step(0.05);

    const sp = inferLiveSpineFromEngine(engine);
    const seg = sp.rootSegment;
    assert.ok(seg, 'Seed 421337 must establish a live Main Spine');
    assert.equal(seg!.corridorWidth, 30, 'Seed 421337 must use the 30-tile Main Spine');
    assert.ok(sp.activeBusLanes.has('iron_plate'), 'Seed 421337 must have Iron Main Bus');
    assert.ok(sp.activeBusLanes.has('copper_plate'), 'Seed 421337 must have Copper Main Bus');
    assert.ok(sp.activeBusLanes.has('steel_plate'), 'Seed 421337 must have Steel Main Bus');
    assert.ok(sp.activeBusLanes.has('electronic_circuit'), 'Seed 421337 must have Electronic Circuit Main Bus');

    const machines = [...engine.machines.values()];
    const refinery = machines.find((m) => m.variantItemId === 'oil_refinery');
    const blueSci = machines.find((m) => m.recipeId === 'chemical_science_pack');
    const inlinePumps = machines.filter((m) => m.variantItemId === 'pump');
    assert.ok(refinery && blueSci, 'Seed 421337 must build Oil Refinery and Chemical Science');
    const refToBlue = Math.abs(refinery!.gx - blueSci!.gx) + Math.abs(refinery!.gz - blueSci!.gz);
    assert.ok(
      refToBlue < 180,
      `Seed 421337 Oil Refinery must stay organized within Petrochemical District reach (< 180 tiles from Blue Science), got ${refToBlue}`
    );
    // Petrochemical District must sit well clear (>= 32 tiles laterally) of the Main Spine corridor
    const refFp = getCapytorioFootprint(refinery!.type, refinery!.variantItemId, refinery!.dir);
    const refCorners = [
      worldToSpineLocal(seg!, refinery!.gx, refinery!.gz),
      worldToSpineLocal(seg!, refinery!.gx + refFp.width - 1, refinery!.gz),
      worldToSpineLocal(seg!, refinery!.gx, refinery!.gz + refFp.height - 1),
      worldToSpineLocal(seg!, refinery!.gx + refFp.width - 1, refinery!.gz + refFp.height - 1),
    ];
    const refMinT = Math.min(...refCorners.map((c) => c.t));
    const refMaxT = Math.max(...refCorners.map((c) => c.t));
    const refLateralClearance =
      refMaxT < 0 ? -refMaxT : refMinT >= seg!.corridorWidth ? refMinT - seg!.corridorWidth : 0;
    assert.ok(
      refLateralClearance >= 32,
      `Seed 421337 Oil Refinery must sit >= 32 tiles laterally clear of the Main Spine corridor, got ${refLateralClearance} (t=${refMinT}..${refMaxT})`
    );
    assert.ok(
      inlinePumps.length >= 1,
      `Seed 421337 long Crude Oil pipeline must place >= 1 inline booster pump, got ${inlinePumps.length}`
    );

    // Verify zero fluid segments exceed CAPYTORIO_FLUID_SEGMENT_MAX_EXTENT and Petroleum Gas was produced
    const fn = (engine as unknown as {
      fluidNetwork?: { segments?: Map<number, { fluidId?: string | null; amount?: number; overExtent?: boolean }> };
    }).fluidNetwork;
    const segs = fn?.segments ? [...fn.segments.values()] : [];
    assert.ok(segs.length > 0, 'Seed 421337 must have live fluid network segments');
    for (const s of segs) {
      assert.equal(s.overExtent, false, 'Every Seed 421337 fluid segment must have overExtent === false');
    }
    assert.ok(
      segs.some((s) => s.fluidId === 'petroleum_gas' && (s.amount ?? 0) > 0),
      'Petrochemical District Oil Refinery must actively produce Petroleum Gas via pumped Crude Oil'
    );

    // Verify zero non-logistics buildings (assemblers, furnaces, labs, refineries, chemical plants) inside the Main Spine corridor
    const buildingsInSpine: string[] = [];
    for (const m of machines) {
      if (m.type !== 'assembler' && m.type !== 'furnace' && m.type !== 'lab') continue;
      const fp = getCapytorioFootprint(m.type, m.variantItemId, m.dir);
      let hitsCorridor = false;
      for (let dz = 0; dz < fp.height && !hitsCorridor; dz++) {
        for (let dx = 0; dx < fp.width; dx++) {
          const loc = worldToSpineLocal(seg!, m.gx + dx, m.gz + dz);
          if (loc.t >= 0 && loc.t < seg!.corridorWidth && loc.s >= -16) {
            hitsCorridor = true;
            break;
          }
        }
      }
      if (hitsCorridor) {
        const loc = worldToSpineLocal(seg!, m.gx, m.gz);
        buildingsInSpine.push(
          `${m.variantItemId ?? m.type}(${m.recipeId ?? 'none'})@(${m.gx},${m.gz})[s=${loc.s},t=${loc.t}]`
        );
      }
    }
    assert.equal(
      buildingsInSpine.length,
      0,
      `Seed 421337 must place ZERO buildings inside the Main Spine corridor, found ${buildingsInSpine.length}: ${buildingsInSpine.join(', ')}`
    );

    // Verify ZERO unintentional underground belt sideloads across the entire built factory
    const sideloadedTunnels: string[] = [];
    for (const m of machines) {
      if (m.type !== 'tunnel') continue;
      const leftDir = ((m.dir + 3) & 3) as CapytorioDirection;
      const rightDir = ((m.dir + 1) & 3) as CapytorioDirection;
      const leftNb = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[leftDir],
        m.gz + CAPYTORIO_DIR_DZ[leftDir]
      );
      const rightNb = engine.getMachineAt(
        m.gx + CAPYTORIO_DIR_DX[rightDir],
        m.gz + CAPYTORIO_DIR_DZ[rightDir]
      );
      const isLeftFeeder =
        Boolean(leftNb) &&
        leftNb!.dir === rightDir &&
        (leftNb!.type === 'belt' ||
          leftNb!.type === 'splitter' ||
          (leftNb!.type === 'tunnel' && engine.getTunnelRole(leftNb!) === 'output'));
      const isRightFeeder =
        Boolean(rightNb) &&
        rightNb!.dir === leftDir &&
        (rightNb!.type === 'belt' ||
          rightNb!.type === 'splitter' ||
          (rightNb!.type === 'tunnel' && engine.getTunnelRole(rightNb!) === 'output'));
      if (isLeftFeeder || isRightFeeder) {
        sideloadedTunnels.push(`tunnel(${m.gx},${m.gz})dir=${m.dir}`);
      }
    }
    assert.equal(
      sideloadedTunnels.length,
      0,
      `Seed 421337 must have ZERO unintentional underground belt sideloads, found ${sideloadedTunnels.length}: ${sideloadedTunnels.join(', ')}`
    );

    // Verify exactly 1 unified Coal mine cluster (zero duplicate Coal mines)
    const coalDrills = machines.filter((m) => {
      if (m.type !== 'drill' || m.variantItemId === 'pumpjack') return false;
      for (let oz = 0; oz < 3; oz++) {
        for (let ox = 0; ox < 3; ox++) {
          if (engine.getResourceAt(m.gx + ox, m.gz + oz)?.resource === 'coal') return true;
        }
      }
      return false;
    });
    const coalClusters: Array<typeof coalDrills> = [];
    for (const d of coalDrills) {
      const existing = coalClusters.find((cl) =>
        cl.some((o) => Math.abs(o.gx - d.gx) + Math.abs(o.gz - d.gz) <= 24)
      );
      if (existing) existing.push(d);
      else coalClusters.push([d]);
    }
    assert.equal(
      coalClusters.length,
      1,
      `Seed 421337 must maintain exactly 1 unified Coal mine cluster, got ${coalClusters.length}`
    );

    // Verify zero belts immediately behind Side A Spine bays (Labs/Red/Green end around t=47; keep t=48..60 open)
    let closeBehindSideABelts = 0;
    for (const m of machines) {
      if (m.type !== 'belt') continue;
      const loc = worldToSpineLocal(seg!, m.gx, m.gz);
      if (loc.s >= 0 && loc.s <= 40 && loc.t >= 52 && loc.t <= 64) {
        closeBehindSideABelts++;
      }
    }
    assert.equal(
      closeBehindSideABelts,
      0,
      `Seed 421337 must leave an unobstructed expansion runway immediately behind Side A bays (t=52..64), got ${closeBehindSideABelts} belts`
    );

    // Verify zero underground belt tunnel pairs hop purely over empty open grass outside
    // the reserved 30-tile Main Spine corridor (future bus lanes, fluid chase, and 4-tile Beeport setbacks)
    const emptyGrassTunnels: string[] = [];
    const chase = getFluidChaseRangeT(seg!);
    for (const m of machines) {
      if (m.type !== 'tunnel' || engine.getTunnelRole(m) !== 'input') continue;
      const dx = CAPYTORIO_DIR_DX[m.dir];
      const dz = CAPYTORIO_DIR_DZ[m.dir];
      let exitStep = -1;
      for (let step = 1; step <= 5; step++) {
        const nb = engine.getMachineAt(m.gx + dx * step, m.gz + dz * step);
        if (nb && nb.type === 'tunnel' && nb.dir === m.dir && engine.getTunnelRole(nb) === 'output') {
          exitStep = step;
          break;
        }
      }
      if (exitStep <= 1) continue;
      let spansObstacleOrReservedZone = false;
      for (let step = 1; step < exitStep; step++) {
        const sx = m.gx + dx * step;
        const sz = m.gz + dz * step;
        const loc = worldToSpineLocal(seg!, sx, sz);
        const inMainSpine = loc.t >= 0 && loc.t < seg!.corridorWidth;
        const inChase =
          chase !== null && loc.t >= chase.startT && loc.t <= chase.endT;
        if (
          engine.getMachineAt(sx, sz) ||
          engine.isTileWater(sx, sz) ||
          engine.hasCliffAt(sx, sz) ||
          engine.getResourceAt(sx, sz) ||
          inMainSpine ||
          inChase
        ) {
          spansObstacleOrReservedZone = true;
          break;
        }
      }
      if (!spansObstacleOrReservedZone) {
        const loc = worldToSpineLocal(seg!, m.gx, m.gz);
        emptyGrassTunnels.push(
          `(${m.gx},${m.gz})->dir=${m.dir} span=${exitStep} (s=${loc.s},t=${loc.t})`
        );
      }
    }
    assert.equal(
      emptyGrassTunnels.length,
      0,
      `Seed 421337 must have 0 empty-grass underground belt tunnels, found ${emptyGrassTunnels.length}: ${emptyGrassTunnels.join(', ')}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave A: evaluateSciencePowerHeadroom excludes docked 40 MW UFO bonus when excludeDockedUfoMw=true so late-game ground power blindspots are detected', () => {
  try {
    const { engine } = cloneSeed424242FreeBuildStarter();
    assert.equal(engine.ufoDockedOnLandingPad, true, 'Starter factory must begin with UFO docked on Landing Pad');

    // With UFO included, a lightly-loaded Starter pad passes (40 MW capacity)
    const withUfo = evaluateSciencePowerHeadroom(engine, 2.5, false);
    assert.equal(withUfo.needsPowerExpansion, false);

    // Excluding docked UFO bonus exposes 0 MW ground generation and requires power expansion!
    const withoutUfo = evaluateSciencePowerHeadroom(engine, 2.5, true);
    assert.equal(
      withoutUfo.needsPowerExpansion,
      true,
      `Excluding docked 40 MW UFO must detect missing ground power: ${JSON.stringify(withoutUfo)}`
    );
    assert.ok(
      withoutUfo.maxCapacityMw < withUfo.maxCapacityMw,
      `Expected ground capacity (${withoutUfo.maxCapacityMw} MW) < UFO-backed capacity (${withUfo.maxCapacityMw} MW)`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Purple Science from an empty map: side-aware 1-tile-upstream Main Bus splitters, zero same-side cross-bus Gear/Circuit detours, and live Purple Science production', () => {
  try {
    const engine = createEngineForSeed(424242);
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    const runner = new CapytorioTutorialScienceRunner(
      engine,
      {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      },
      {
        focusScience: 'purple',
        createStarterRunner: (eng, h) => new CapytorioStarterTutorialRunner(eng, h),
        createCoalPowerRunner: (eng, h) => new CapytorioCoalPowerTutorialRunner(eng, h),
      }
    );
    runner.setSpeed(4);
    runner.start();
    for (let tick = 0; tick < 28000; tick++) {
      stepAutopilot(engine, runner, hero, 0.05);
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
    }
    assert.equal(
      runner.getStatus(),
      'completed',
      `Purple Science from empty map must complete cleanly, got ${runner.getStatus()} (phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail})`
    );

    const inferred = inferLiveSpineFromEngine(engine);
    const seg = inferred.rootSegment;
    assert.ok(seg, 'Purple Science from empty map must establish a live Main Spine');
    assert.equal(seg!.corridorWidth, 30, 'Main Spine must use 30-tile corridor width');

    const hasPurpleAssemblers = Array.from(engine.machines.values()).some(
      (m) => m.type === 'assembler' && m.recipeId === 'production_science_pack'
    );
    assert.equal(
      hasPurpleAssemblers,
      true,
      'Purple Science from an empty map must build Production (Purple) Science assemblers'
    );

    simulateEngineUntil(
      engine,
      () => {
        const cur = countLabScienceInventory(engine);
        return cur.red > 0 && cur.green > 0;
      },
      400
    );
    const labs = countLabScienceInventory(engine);
    assert.ok(labs.poweredLabs >= SCIENCE_LAB_TARGET_COUNT, `Must power >= 4 Labs, got ${labs.poweredLabs}`);
    assert.ok(
      labs.red > 0 && labs.green > 0,
      `Must deliver live Red and Green Science to Labs during Purple empty-map bootstrap, got red=${labs.red}, green=${labs.green}`
    );

    // Verify zero Iron Plate Main Bus splitters on t=7 spill into t=8 when the tapped branch actually feeds Side B (t<=3),
    // and zero Copper Plate Main Bus splitters on t=10 spill West (t=11) only to U-turn back East toward Side B!
    const ironT0 = getMainBusLaneTForItem(seg!, 'iron_plate', 0)!;
    const copperT0 = getMainBusLaneTForItem(seg!, 'copper_plate', 0)!;
    const maxS = Math.max(seg!.nextSA, seg!.nextSB) + 8;
    const revSideADir = seg!.sideBDir;
    const revSpineDir = ((seg!.spineDir + 2) & 3) as CapytorioDirection;
    let ironWrongSideTurns = 0;
    let copperWestUTurns = 0;
    for (let s = 0; s <= maxS; s++) {
      const ironSpillWest = spineLocalToWorld(seg!, s, ironT0 + 1);
      const mIron = engine.getMachineAt(ironSpillWest.gx, ironSpillWest.gz);
      if (mIron && mIron.type === 'splitter' && mIron.dir === seg!.spineDir) {
        const branchExit = spineLocalToWorld(seg!, s + 1, ironT0 + 1);
        const bm = engine.getMachineAt(branchExit.gx, branchExit.gz);
        if (bm && (bm.type === 'belt' || bm.type === 'tunnel') && bm.dir === revSideADir) {
          ironWrongSideTurns++;
        }
      }
      const copperSpillWest = spineLocalToWorld(seg!, s, copperT0 + 1);
      const mCop = engine.getMachineAt(copperSpillWest.gx, copperSpillWest.gz);
      if (mCop && mCop.type === 'splitter' && mCop.dir === seg!.spineDir) {
        const branchExit = spineLocalToWorld(seg!, s + 1, copperT0 + 1);
        const bm = engine.getMachineAt(branchExit.gx, branchExit.gz);
        if (bm && (bm.type === 'belt' || bm.type === 'tunnel') && bm.dir === revSideADir) {
          copperWestUTurns++;
        }
      }
    }
    assert.equal(
      ironWrongSideTurns,
      0,
      `Iron Main Bus splitters must never spill West (t=8) only to turn back East toward Side B, found ${ironWrongSideTurns}`
    );
    assert.equal(
      copperWestUTurns,
      0,
      `Copper Main Bus splitters must never spill West (t=11) only to U-turn back East toward Side B, found ${copperWestUTurns}`
    );

    // Verify Electronic Circuits between Side B bays stay inside Side B setback (zero longitudinal runs in t=8..15)
    let circuitLongitudinalDetourBelts = 0;
    for (const m of engine.machines.values()) {
      if (m.type !== 'belt') continue;
      if (m.dir !== seg!.spineDir && m.dir !== revSpineDir) continue;
      if (!m.beltItems.some((bi) => bi.item === 'electronic_circuit')) continue;
      const loc = worldToSpineLocal(seg!, m.gx, m.gz);
      if (loc.s >= 0 && loc.s <= maxS && loc.t >= 8 && loc.t <= 15) {
        circuitLongitudinalDetourBelts++;
      }
    }
    assert.equal(
      circuitLongitudinalDetourBelts,
      0,
      `Electronic Circuits between Side B bays must stay inside Side B setback without longitudinal detours in t=8..15, found ${circuitLongitudinalDetourBelts}`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});



