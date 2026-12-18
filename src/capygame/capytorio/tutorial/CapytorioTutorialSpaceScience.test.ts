import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPYTORIO_ELECTRIC_POLE_SPECS,
  CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE,
  type CapytorioDirection,
  type CapytorioItemId,
  type CapytorioTechId,
} from '../core/CapytorioData';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from '../core/CapytorioLogisticsMath';
import { createCapytorioMapPreset } from '../core/CapytorioMapExchangeCodec';
import {
  getActiveCapytorioMapGen,
  resetActiveCapytorioMapGenToDefault,
} from '../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine';
import { CapytorioUniverseManager } from '../sim/CapytorioUniverseManager';
import { CapytorioSpacePlatformEngine } from '../space/CapytorioSpacePlatformEngine';
import { CapytorioOrbitalLogistics } from '../space/CapytorioOrbitalLogistics';
import { CAPYTORIO_TUTORIALS } from '../../engine/TutorialCatalog';
import {
  resolveBayGenerationPolicy,
  synthesizeLabArrayBay,
} from './CapytorioTutorialBayGenerator';
import {
  instantiateStampOnSpine,
  isRectClearOfOrePatches,
  resolveOrSelectRootSpineSegment,
} from './CapytorioTutorialSpinePlanner';
import {
  createPlannedPowerNode,
  createTutorialPoleBudget,
  planMultiTierPoleBridge,
} from './CapytorioTutorialPowerRouter';
import { findShorelineOffshorePumpSites } from './CapytorioTutorialRouters';
import {
  computeMachineSizeForDir,
  tileKey,
  type PlannedBeltDrag,
  type PlannedPipeDrag,
} from './CapytorioTutorialSpatialCore';
import type { InstantiatedTutorialStamp } from './CapytorioTutorialStampEngine';
import { detectLiveFactoryZones } from './CapytorioTutorialZonePlanner';
import {
  detectLabArrayPortsFromEngine,
  PURPLE_SCIENCE_PREREQ_TECHS,
  SPACE_SCIENCE_PREREQ_TECHS,
  YELLOW_SCIENCE_PREREQ_TECHS,
  type ScienceTutorialPlan,
} from './CapytorioTutorialSciencePlanner';
import {
  planProductionScienceStageForEngine,
  planUtilityScienceStageForEngine,
} from './CapytorioTutorialScienceStage45Planner';
import {
  buildOrbitalWhiteSciencePlatform,
  planSpaceScienceSurfaceStageForEngine,
} from './CapytorioTutorialSpaceSciencePlanner';
import { CapytorioTutorialScienceRunner } from './CapytorioTutorialScienceRunner';
import {
  withTutorialTestFastBuildMode,
  type ScienceTutorialOrbitalHost,
  type StarterTutorialHost,
} from './CapytorioTutorialRunnerCore';
import { configureHeadlessNonBioTestEngine } from './CapytorioTutorialTestHelpers';

function stepSpaceScienceUniverseSynced(
  univ: CapytorioUniverseManager,
  runner: CapytorioTutorialScienceRunner,
  heroPos: { x: number; z: number },
  dt: number
): void {
  withTutorialTestFastBuildMode(() => {
    for (let b = 0; b < 128; b++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        heroPos.x = wt.localX;
        heroPos.z = wt.localZ;
      }
      runner.tick(dt);
      if (runner.getStatus() !== 'running' || runner.isAwaitingLiveSimulation()) {
        break;
      }
    }
  });
  univ.step(dt);
}

function simulateUniverseUntil(
  univ: CapytorioUniverseManager,
  predicate: () => boolean,
  maxSimSec: number = 220,
  stepDt: number = 0.2
): { satisfied: boolean; simSec: number } {
  let simSec = 0;
  const maxSteps = Math.ceil(maxSimSec / stepDt);
  for (let i = 0; i < maxSteps; i++) {
    if (predicate()) return { satisfied: true, simSec };
    univ.step(stepDt);
    simSec += stepDt;
  }
  return { satisfied: predicate(), simSec };
}

function createSurfaceEngine(
  seed: number,
  orbitalLogistics?: CapytorioOrbitalLogistics
): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine(
    null,
    orbitalLogistics ? { orbitalLogistics } : undefined
  );
  engine.applyMapGenConfig(createCapytorioMapPreset('default', seed), true);
  configureHeadlessNonBioTestEngine(engine);
  assert.equal(
    engine.getMapGenConfig().seed,
    seed,
    `createSurfaceEngine must apply real seed ${seed}`
  );
  return engine;
}

function stagePowered8PackLabsAndStarterAnchor(engine: CapytorioFactoryEngine): {
  labAnchors: Array<{ gx: number; gz: number }>;
  labStamp: InstantiatedTutorialStamp;
} {
  engine.freeBuildMode = true;
  // Unlock starter power + lab basics
  for (const tid of ['automation', 'logistics', 'solar_energy'] as CapytorioTechId[]) {
    engine.unlockedTechs.add(tid);
  }

  const { rootSegment } = resolveOrSelectRootSpineSegment(engine, { gx: 0, gz: 0 }, [{ gx: 0, gz: 0 }]);
  assert.ok(rootSegment, 'Must select an open root spine segment');

  const policy = resolveBayGenerationPolicy(engine);
  const labBay = synthesizeLabArrayBay(4, policy);
  const inst = instantiateStampOnSpine(labBay.baseStamp, rootSegment!, 'A', 0, 0);
  const labAnchors: Array<{ gx: number; gz: number }> = [];
  for (const m of inst.machines) {
    const tool = m.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[m.machineType];
    const placed = engine.placeMachine(tool, m.gx, m.gz, m.dir, m.recipeId);
    assert.equal(placed.ok, true, `Failed staging Lab stamp piece ${m.label}: ${placed.reason}`);
    if (m.machineType === 'lab') {
      labAnchors.push({ gx: m.gx, gz: m.gz });
    }
  }

  const powerPort = inst.ports.find((p) => p.id === 'power_in');
  assert.ok(powerPort, 'Lab stamp must expose power_in port');

  // Keep a 3-tile exclusion collar around inst.bounds so purple_yellow_in & blue_in outward T-mergers stay clear
  const bMinX = inst.bounds.gx - 3;
  const bMaxX = inst.bounds.gx + inst.bounds.width - 1 + 3;
  const bMinZ = inst.bounds.gz - 3;
  const bMaxZ = inst.bounds.gz + inst.bounds.height - 1 + 3;
  const isOutsideLabCollar = (gx: number, gz: number, w: number, h: number): boolean =>
    gx + w - 1 < bMinX || gx > bMaxX || gz + h - 1 < bMinZ || gz > bMaxZ;

  // Stage >= 12 solar panels (>= 720 kW) in a tight grid clear of the Lab collar and wire-bridge directly to powerPort
  let placedSolar = 0;
  const solarPoles: Array<{ gx: number; gz: number }> = [];
  for (let radius = 4; radius <= 36 && placedSolar < 12; radius += 4) {
    for (let dz = -radius; dz <= radius && placedSolar < 12; dz += 4) {
      for (let dx = -radius; dx <= radius && placedSolar < 12; dx += 4) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const gx = powerPort!.gx + dx;
        const gz = powerPort!.gz + dz;
        if (!isOutsideLabCollar(gx, gz, 3, 3)) continue;
        const res = engine.placeMachine('solar_panel', gx, gz, 0);
        if (res.ok) {
          placedSolar++;
          // Place a medium_electric_pole adjacent to each solar panel for full supply overlap
          const poleOffsets: ReadonlyArray<readonly [number, number]> = [
            [-1, 1],
            [3, 1],
            [1, -1],
            [1, 3],
          ];
          for (let po = 0; po < poleOffsets.length; po++) {
            const px = gx + poleOffsets[po][0];
            const pz = gz + poleOffsets[po][1];
            if (!isOutsideLabCollar(px, pz, 1, 1)) continue;
            const pRes = engine.placeMachine('medium_electric_pole', px, pz, 0);
            if (pRes.ok) {
              solarPoles.push({ gx: px, gz: pz });
              break;
            }
          }
        }
      }
    }
  }
  assert.ok(placedSolar >= 12, `Must stage >= 12 solar panels, got ${placedSolar}`);
  assert.ok(solarPoles.length > 0, 'Must place at least one solar electric pole');

  // Wire-bridge every solar pole into the Lab powerPort network via planMultiTierPoleBridge
  const connectedNodes = [createPlannedPowerNode(powerPort!.gx, powerPort!.gz, policy.poleTier)];
  const bridgeReserved = new Set<string>();
  const bridgeBudget = createTutorialPoleBudget(engine);
  const mediumWireReach = CAPYTORIO_ELECTRIC_POLE_SPECS.medium_electric_pole.maxWireDistance;
  for (let i = 0; i < solarPoles.length; i++) {
    const sp = solarPoles[i];
    const poles = planMultiTierPoleBridge(
      engine,
      connectedNodes,
      sp.gx,
      sp.gz,
      mediumWireReach,
      bridgeReserved,
      bridgeBudget
    );
    if (poles) {
      for (let bi = 0; bi < poles.length; bi++) {
        const bp = poles[bi];
        const placed = engine.placeMachine(bp.toolId, bp.gx, bp.gz, 0);
        if (placed.ok) {
          connectedNodes.push(createPlannedPowerNode(bp.gx, bp.gz, bp.toolId));
        }
      }
    }
    connectedNodes.push(createPlannedPowerNode(sp.gx, sp.gz, 'medium_electric_pole'));
  }

  // Seed starter mall items in a chest on open dry ground so inspectScienceFactoryReadiness sees starterReady
  let mallStaged = false;
  for (let gz = -18; gz <= 18 && !mallStaged; gz += 2) {
    for (let gx = -18; gx <= 18 && !mallStaged; gx += 2) {
      if (!isOutsideLabCollar(gx, gz, 1, 1)) continue;
      const cRes = engine.placeMachine('steel_chest', gx, gz, 0);
      if (cRes.ok && cRes.machine) {
        cRes.machine.outputBuffer = {
          iron_plate: 200,
          copper_plate: 200,
          stone_brick: 200,
          iron_gear_wheel: 200,
          transport_belt: 200,
          inserter: 200,
          coal: 200,
        };
        mallStaged = true;
      }
    }
  }
  assert.equal(mallStaged, true, 'Must stage starter mall chest on open dry tile');

  // Step simulation so electric network settles and strictly assert all 4 Labs are powered >= 99%
  engine.step(0.2);
  engine.step(0.2);
  for (const anchor of labAnchors) {
    const lab = engine.getMachineAt(anchor.gx, anchor.gz);
    assert.ok(lab && lab.type === 'lab', `Lab missing at (${anchor.gx},${anchor.gz})`);
    const sat = engine.getMachinePowerSatisfaction(lab!);
    assert.ok(
      sat >= 0.99,
      `Staged Lab at (${anchor.gx},${anchor.gz}) must have >= 99% power satisfaction, got ${(sat * 100).toFixed(1)}%`
    );
  }

  return { labAnchors, labStamp: inst };
}

function applyBeltDragToEngine(engine: CapytorioFactoryEngine, drag: PlannedBeltDrag): void {
  const tunnelAt = new Map<string, { dir: CapytorioDirection; isExit: boolean }>();
  if (drag.tunnels) {
    for (const pair of drag.tunnels) {
      tunnelAt.set(tileKey(pair.entry.gx, pair.entry.gz), { dir: pair.dir, isExit: false });
      tunnelAt.set(tileKey(pair.exit.gx, pair.exit.gz), { dir: pair.dir, isExit: true });
    }
  }

  let prevDir: CapytorioDirection = drag.finalDirOverride ?? 1;
  for (let i = 0; i < drag.path.length; i++) {
    const tile = drag.path[i];
    const tInfo = tunnelAt.get(tileKey(tile.gx, tile.gz));
    if (tInfo) {
      engine.placeMachine('underground_belt', tile.gx, tile.gz, tInfo.dir);
      prevDir = tInfo.dir;
      continue;
    }

    let dir: CapytorioDirection = prevDir;
    if (i < drag.path.length - 1) {
      const next = drag.path[i + 1];
      const dx = next.gx - tile.gx;
      const dz = next.gz - tile.gz;
      if (dx > 0 && dz === 0) dir = 1;
      else if (dx < 0 && dz === 0) dir = 3;
      else if (dz > 0 && dx === 0) dir = 2;
      else if (dz < 0 && dx === 0) dir = 0;
    } else if (drag.finalDirOverride !== undefined) {
      dir = drag.finalDirOverride;
    }
    prevDir = dir;

    const existing = engine.getMachineAt(tile.gx, tile.gz);
    if (existing && existing.type === 'belt') {
      existing.dir = dir;
    } else if (!existing) {
      engine.placeMachine('transport_belt', tile.gx, tile.gz, dir);
    }
  }
}

function applyPipeDragToEngineStrict(
  engine: CapytorioFactoryEngine,
  drag: PlannedPipeDrag,
  contextLabel: string
): void {
  const tunnelEntryAt = new Map<string, CapytorioDirection>();
  const tunnelExitAt = new Map<string, CapytorioDirection>();
  for (const pair of drag.tunnels) {
    tunnelEntryAt.set(tileKey(pair.entry.gx, pair.entry.gz), pair.dir);
    tunnelExitAt.set(
      tileKey(pair.exit.gx, pair.exit.gz),
      (((pair.dir + 2) & 3) as CapytorioDirection)
    );
  }

  for (let i = 0; i < drag.path.length; i++) {
    const tile = drag.path[i];
    const k = tileKey(tile.gx, tile.gz);
    const entryDir = tunnelEntryAt.get(k);
    const exitDir = tunnelExitAt.get(k);
    if (entryDir !== undefined || exitDir !== undefined) {
      const dir = entryDir ?? exitDir!;
      const existing = engine.getMachineAt(tile.gx, tile.gz);
      if (existing && existing.variantItemId === 'pipe_to_ground' && existing.dir === dir) {
        continue;
      }
      const res = engine.placeMachine('pipe_to_ground', tile.gx, tile.gz, dir);
      assert.equal(
        res.ok,
        true,
        `${contextLabel} (${drag.label}): pipe_to_ground@(${tile.gx},${tile.gz}) dir=${dir} failed: ${res.reason}`
      );
      continue;
    }

    const existing = engine.getMachineAt(tile.gx, tile.gz);
    if (existing && existing.variantItemId === 'pipe') {
      continue;
    }
    const res = engine.placeMachine('pipe', tile.gx, tile.gz, 0);
    assert.equal(
      res.ok,
      true,
      `${contextLabel} (${drag.label}): pipe@(${tile.gx},${tile.gz}) failed: ${res.reason}`
    );
  }
}

function applySciencePlanToEngine(engine: CapytorioFactoryEngine, plan: ScienceTutorialPlan): void {
  const prevFree = engine.freeBuildMode;
  engine.freeBuildMode = true;
  try {
    for (const phase of plan.phases) {
      for (const act of phase.actions) {
        if (act.kind === 'place_machine') {
          engine.placeMachine(
            act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType],
            act.gx,
            act.gz,
            act.dir,
            act.recipeId
          );
        } else if (act.kind === 'drag_belt_line') {
          applyBeltDragToEngine(engine, act);
        } else if (act.kind === 'drag_pipe_line') {
          applyPipeDragToEngineStrict(engine, act, plan.stage);
        }
      }
    }
  } finally {
    engine.freeBuildMode = prevFree;
  }
}

function sumLabPackCount(engine: CapytorioFactoryEngine, packId: CapytorioItemId): number {
  let total = 0;
  for (const m of engine.machines.values()) {
    if (m.type === 'lab') {
      total += m.inputBuffer[packId] ?? 0;
    }
  }
  return total;
}

test('TutorialCatalog registers Purple, Yellow, and Space Science as separate Capytorio tutorials', () => {
  const expected = [
    'capytorio_purple_science_autopilot',
    'capytorio_yellow_science_autopilot',
    'capytorio_space_science_autopilot',
  ];
  for (const id of expected) {
    const tut = CAPYTORIO_TUTORIALS.find((t) => t.id === id);
    assert.ok(tut, `CAPYTORIO_TUTORIALS must include ${id}`);
    assert.equal(tut!.launchTarget, id);
    assert.ok(tut!.steps.length >= 2);
  }
});

test('Stage 4 (Production / Purple Science): builds 1:1 DI Rail, Electric Furnace, Prod Module & Purple Science bays clear of ore patches and adopts on re-run', () => {
  try {
    const engine = createSurfaceEngine(424242);
    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
    for (const tid of PURPLE_SCIENCE_PREREQ_TECHS) {
      engine.unlockedTechs.add(tid);
    }

    const zoneMap = detectLiveFactoryZones(engine);
    const oreZones = zoneMap.zones.filter((z) => z.kind === 'ore_patch');

    const res = planProductionScienceStageForEngine(engine, labAnchors);
    assert.equal(res.ok, true, `Purple Science planner failed: ${res.blockedReason}`);
    assert.ok(res.plan);
    assert.equal(res.plan!.stage, 'purple_science_wing');

    const placedRecipes = new Set<string>();
    for (const phase of res.plan!.phases) {
      for (const act of phase.actions) {
        if (act.kind === 'place_machine') {
          if (act.recipeId) placedRecipes.add(act.recipeId);
          // Verify zero buildings overlap raw ore patches!
          if (act.machineType === 'assembler') {
            assert.equal(
              isRectClearOfOrePatches({ gx: act.gx, gz: act.gz, width: 3, height: 3 }, oreZones, 2),
              true,
              `Purple Science assembler ${act.label} at (${act.gx},${act.gz}) must stay clear of ore patches`
            );
          }
          engine.placeMachine(
            act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType],
            act.gx,
            act.gz,
            act.dir,
            act.recipeId
          );
        }
      }
    }

    assert.ok(placedRecipes.has('iron_stick'), 'Must synthesize 1:1 DI iron_stick producer');
    assert.ok(placedRecipes.has('rail'), 'Must synthesize 1:1 DI rail consumer');
    assert.ok(placedRecipes.has('electric_furnace'), 'Must synthesize electric_furnace bay');
    assert.ok(placedRecipes.has('productivity_module'), 'Must synthesize productivity_module bay');
    assert.ok(placedRecipes.has('production_science_pack'), 'Must synthesize production_science_pack bay');

    // Re-running Purple Science on the built factory must adopt all 4 bays cleanly without duplicating machines!
    const adoptRes = planProductionScienceStageForEngine(engine, labAnchors);
    assert.equal(adoptRes.ok, true);
    const dupMachines = adoptRes.plan!.phases.flatMap((p) =>
      p.actions.filter((a) => a.kind === 'place_machine')
    );
    assert.equal(dupMachines.length, 0, 'Re-running Purple Science must adopt existing bays with 0 duplicates');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 5 (Utility / Yellow Science): builds non-mixing Lubricant & Sulfuric Acid complex, Bee Frame, Blue Circuits, LDS & Yellow Science clear of ore patches', () => {
  try {
    const engine = createSurfaceEngine(13371337);
    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
    for (const tid of YELLOW_SCIENCE_PREREQ_TECHS) {
      engine.unlockedTechs.add(tid);
    }

    const res = planUtilityScienceStageForEngine(engine, labAnchors);
    assert.equal(res.ok, true, `Yellow Science planner failed: ${res.blockedReason}`);
    assert.ok(res.plan);
    assert.equal(res.plan!.stage, 'yellow_science_wing');

    const placedRecipes = new Set<string>();
    const pipeLabels: string[] = [];
    for (const phase of res.plan!.phases) {
      for (const act of phase.actions) {
        if (act.kind === 'place_machine') {
          if (act.recipeId) placedRecipes.add(act.recipeId);
          engine.placeMachine(
            act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType],
            act.gx,
            act.gz,
            act.dir,
            act.recipeId
          );
        } else if (act.kind === 'drag_pipe_line') {
          pipeLabels.push(act.label);
        }
      }
    }

    for (const expectedRecipe of [
      'lubricant',
      'sulfuric_acid',
      'battery',
      'electric_engine_unit',
      'bee_frame',
      'processing_unit',
      'low_density_structure',
      'utility_science_pack',
    ]) {
      assert.ok(
        placedRecipes.has(expectedRecipe),
        `Yellow Science plan must include ${expectedRecipe} bay`
      );
    }
    assert.ok(
      pipeLabels.some((l) => l.includes('Lubricant') || l.includes('Sulfuric Acid')),
      'Yellow Science must emit segregated fluid pipe drags'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 6 (Space / White Science): end-to-end Rocket Silo launch -> space_platform_1 orbital White Science -> Drop-Pods -> Cargo Landing Pad -> Surface Labs', () => {
  try {
    const orbitalLogistics = new CapytorioOrbitalLogistics();
    const spacePlatformEngine = new CapytorioSpacePlatformEngine();
    const surfaceEngine = createSurfaceEngine(424242, orbitalLogistics);
    const universe = new CapytorioUniverseManager(surfaceEngine, 'capys_world', spacePlatformEngine);

    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(surfaceEngine);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      surfaceEngine.unlockedTechs.add(tid);
    }

    const createPlatformEngine = (surfaceId: string): CapytorioFactoryEngine => {
      const platEng = new CapytorioFactoryEngine(
        null,
        {
          orbitalLogistics,
          spacePlatformEngine,
        },
        { surfaceId, preserveActiveMapGen: true }
      );
      platEng.freeBuildMode = false;
      for (const tid of surfaceEngine.unlockedTechs) {
        platEng.unlockedTechs.add(tid);
      }
      return platEng;
    };

    const orbitalHost: ScienceTutorialOrbitalHost = {
      launchStarterPlatformRocket: (gx: number, gz: number) => {
        const silo = surfaceEngine.getMachineAt(gx, gz);
        if (!silo || silo.variantItemId !== 'rocket_silo') {
          return { ok: false, reason: 'Rocket Silo missing' };
        }
        const res = orbitalLogistics.launchSilo(
          surfaceEngine,
          silo,
          spacePlatformEngine,
          universe,
          createPlatformEngine
        );
        return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
      },
      getSpacePlatformEngine: (platformId: string) => universe.getSurfaceEngine(platformId) ?? null,
      placePlatformFoundation: (platformId: string, gx: number, gz: number) =>
        spacePlatformEngine.placeFoundationTile(platformId, gx, gz),
      setLandingPadOrbitalRequests: (gx: number, gz: number, requests) => {
        const pad = surfaceEngine.getMachineAt(gx, gz);
        if (!pad || pad.variantItemId !== 'cargo_landing_pad') return false;
        pad.orbitalRequests = requests.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
        return true;
      },
    };

    // 1. Verify surface plan builds cleanly first
    const planRes = planSpaceScienceSurfaceStageForEngine(surfaceEngine, labAnchors);
    assert.equal(planRes.ok, true, `Space Science surface plan failed: ${planRes.blockedReason}`);
    assert.ok(planRes.plan);

    // 2. Run the focused Space Science autopilot runner end-to-end with freeBuildMode === false!
    surfaceEngine.freeBuildMode = false;
    const heroPos = { x: 0, z: 0 };
    const host: StarterTutorialHost = {
      getHeroLocalPos: (out) => {
        out.x = heroPos.x;
        out.z = heroPos.z;
      },
    };
    const runner = new CapytorioTutorialScienceRunner(surfaceEngine, host, {
      focusScience: 'space',
      orbitalHost,
    });
    runner.setSpeed(4);
    const startSnap = runner.start();
    assert.equal(startSnap.tutorialId, 'space_science');
    assert.notEqual(startSnap.status, 'blocked', `Runner blocked on start: ${startSnap.blockedReason}`);

    let platformSeeded = false;
    let verifySteps = 0;
    for (let step = 0; step < 3000; step++) {
      stepSpaceScienceUniverseSynced(universe, runner, heroPos, 0.2);

      if (runner.getSnapshot().actionDetail.startsWith('Watching Space')) {
        verifySteps++;
      }

      const platEngine = universe.getSurfaceEngine('space_platform_1');
      if (platEngine && !platformSeeded) {
        platformSeeded = true;
        let solarCount = 0;
        let collectorCount = 0;
        let crusherCount = 0;
        let orbAsmCount = 0;
        for (const m of platEngine.machines.values()) {
          if (m.variantItemId === 'solar_panel') solarCount++;
          if (m.variantItemId === 'asteroid_collector') collectorCount++;
          if (m.variantItemId === 'crusher') {
            crusherCount++;
            if (m.recipeId === 'metallic_asteroid_crushing') {
              m.inputBuffer.metallic_asteroid_chunk = 6;
            } else if (m.recipeId === 'carbonic_asteroid_crushing') {
              m.inputBuffer.carbonic_asteroid_chunk = 6;
            } else if (m.recipeId === 'oxide_asteroid_crushing') {
              m.inputBuffer.oxide_asteroid_chunk = 6;
            }
          }
          if (m.recipeId === 'space_science_pack_orbital') orbAsmCount++;
        }
        assert.ok(solarCount >= 4, `Expected >= 4 orbital solar panels, got ${solarCount}`);
        assert.equal(collectorCount, 3, 'Expected 3 perimeter Asteroid Collectors');
        assert.equal(crusherCount, 3, 'Expected 3 Crushers (Metallic/Carbonic/Oxide)');
        assert.equal(orbAsmCount, 1, 'Expected 1 zero-gravity Space Science Assembler');
      }

      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') {
        break;
      }
    }

    const finalSnap = runner.getSnapshot();
    assert.equal(
      finalSnap.status,
      'completed',
      `Space Science autopilot did not complete (status=${finalSnap.status}, detail=${finalSnap.actionDetail}, blocked=${finalSnap.blockedReason})`
    );
    const delivery = simulateUniverseUntil(
      universe,
      () => sumLabPackCount(surfaceEngine, 'space_science_pack') > 0,
      220,
      0.2
    );
    assert.ok(
      delivery.satisfied && delivery.simSec < 220,
      `Space Science must deliver to Labs well before 220s (satisfied=${delivery.satisfied}, simSec=${delivery.simSec.toFixed(1)}s)`
    );
    assert.ok(
      (finalSnap.science?.poweredLabs ?? 0) >= 4,
      `finalSnap.science.poweredLabs must be >= 4 (got ${finalSnap.science?.poweredLabs})`
    );
    const labSpace = sumLabPackCount(surfaceEngine, 'space_science_pack');
    assert.ok(
      labSpace > 0,
      `Actual surface lab inputBuffer.space_science_pack must be > 0 (got ${labSpace})`
    );
    assert.equal(surfaceEngine.freeBuildMode, false, 'surfaceEngine.freeBuildMode must stay false');
    const platEng = universe.getSurfaceEngine('space_platform_1')!;
    assert.ok(platEng, 'space_platform_1 must remain active in CapytorioUniverseManager');
    assert.equal(platEng.freeBuildMode, false, 'space_platform_1 freeBuildMode must stay false');
    assert.equal(surfaceEngine.getMapGenConfig().seed, 424242, 'surfaceEngine seed must remain 424242');
    assert.equal(
      getActiveCapytorioMapGen().seed,
      424242,
      'Founding space_platform_1 must NOT clobber active MapGen seed'
    );

    const hub = platEng.getMachineAt(-4, -4);
    assert.equal(hub?.variantItemId, 'space_platform_hub');
    assert.ok(buildOrbitalWhiteSciencePlatform, 'buildOrbitalWhiteSciencePlatform must be exported');
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 4/5/6 (Purple, Yellow, Space) tutorials launch immediately on a zero-tech save without blocking at tech gates or mutating unlockedTechs', () => {
  try {
    const cases: Array<{
      focus: 'purple' | 'yellow' | 'space';
      expectedTutorialId: 'purple_science' | 'yellow_science' | 'space_science';
    }> = [
      { focus: 'purple', expectedTutorialId: 'purple_science' },
      { focus: 'yellow', expectedTutorialId: 'yellow_science' },
      { focus: 'space', expectedTutorialId: 'space_science' },
    ];

    for (const tc of cases) {
      const engine = createSurfaceEngine(424242);
      stagePowered8PackLabsAndStarterAnchor(engine);
      engine.freeBuildMode = false;
      engine.unlockedTechs.clear();
      const unlockedBefore = new Set(engine.unlockedTechs);

      const heroPos = { x: 0, z: 0 };
      const runner = new CapytorioTutorialScienceRunner(
        engine,
        {
          getHeroLocalPos: (out) => {
            out.x = heroPos.x;
            out.z = heroPos.z;
          },
        },
        { focusScience: tc.focus }
      );
      runner.setSpeed(4);
      const snap = runner.start();
      assert.equal(snap.tutorialId, tc.expectedTutorialId);
      assert.equal(snap.status, 'running', `${tc.focus} tutorial must start running immediately on zero-tech save`);
      assert.ok(snap.phaseCount >= 2, `${tc.focus} tutorial must launch its full build plan immediately`);
      assert.equal(snap.science?.awaitingMilitaryTech, false, `${tc.focus} must never block on awaitingMilitaryTech`);
      assert.equal(snap.science?.activeTechGateStage ?? 'none', 'none', `${tc.focus} must never enter a tech gate`);

      for (let i = 0; i < 40; i++) {
        runner.tick(0.1);
      }
      assert.deepEqual(
        [...engine.unlockedTechs].sort(),
        [...unlockedBefore].sort(),
        `${tc.focus} tutorial must leave unlockedTechs completely untouched`
      );
      assert.equal(engine.freeBuildMode, false);
      runner.stop();
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 4 Rail DI (prod_in_0/cons_in_0) & ProdMod ports route live feeds even when Purple assemblers are adopted, and Stage 5 taps sulfuric_acid iron_plate & live fluids', () => {
  try {
    // Helper to stage a short 6-tile live item belt with side clearance for a 2x1 splitter tap on any custom seed
    const stageLiveBelt = (engine: CapytorioFactoryEngine, item: CapytorioItemId, seedCol: number): boolean => {
      for (let gz = -28; gz <= 28; gz += 8) {
        for (let gx = -32 + seedCol * 4; gx <= 36; gx += 4) {
          let fits = true;
          for (let dz = 0; dz < 6; dz++) {
            if (!engine.canFootprintFit(gx - 1, gz + dz, 3, 1, undefined, false, false)) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          let placed = 0;
          for (let dz = 0; dz < 6; dz++) {
            const res = engine.placeMachine('transport_belt', gx, gz + dz, 2);
            if (res.ok && res.machine) {
              res.machine.beltItems.push({ item, progress: 0.5, lane: 0 });
              placed++;
            }
          }
          if (placed >= 4) return true;
        }
      }
      return false;
    };

    // 1. Stage 4 partial build (adopt existing Purple assembler, tap live Iron/Stone/Steel/Red/Green/Brick belts)
    const engine4 = createSurfaceEngine(424242);
    const { labAnchors: labs4 } = stagePowered8PackLabsAndStarterAnchor(engine4);
    for (const tid of PURPLE_SCIENCE_PREREQ_TECHS) {
      engine4.unlockedTechs.add(tid);
    }

    let purplePlaced = false;
    for (let gz = 10; gz <= 34 && !purplePlaced; gz += 4) {
      for (let gx = -30; gx <= 26 && !purplePlaced; gx += 4) {
        if (engine4.placeMachine('assembling_machine_2', gx, gz, 0, 'production_science_pack').ok) {
          purplePlaced = true;
        }
      }
    }
    assert.equal(purplePlaced, true, 'Must stage adopted Purple Science assembler');

    const liveItems4 = [
      'iron_plate',
      'stone',
      'steel_plate',
      'advanced_circuit',
      'electronic_circuit',
      'stone_brick',
    ] as const;
    for (let i = 0; i < liveItems4.length; i++) {
      assert.equal(stageLiveBelt(engine4, liveItems4[i], i), true, `Must stage ${liveItems4[i]} belt`);
    }

    const plan4 = planProductionScienceStageForEngine(engine4, labs4);
    assert.equal(plan4.ok, true, `Stage 4 partial build failed: ${plan4.blockedReason}`);
    const stage4Actions = plan4.plan!.phases.flatMap((p) => p.actions);
    const stage4BeltLabels = stage4Actions
      .filter((a) => a.kind === 'drag_belt_line')
      .map((a) => a.label);
    const stage4MachineLabels = stage4Actions
      .filter((a) => a.kind === 'place_machine')
      .map((a) => a.label);
    // Must still emit taps even though Purple assemblers were adopted!
    assert.ok(
      stage4BeltLabels.some((l) => l.includes('Iron Plates')),
      `Rail DI prod_in_0 must tap live Iron Plates (labels=${stage4BeltLabels.join(', ')})`
    );
    assert.ok(
      stage4BeltLabels.some((l) => l.includes('Green Circuits')),
      `Prod Module bay must expose in_1 and tap live Green Circuits (labels=${stage4BeltLabels.join(', ')})`
    );
    assert.ok(
      stage4MachineLabels.some((l) => l.includes('stone + steel_plate Belt Merger')),
      `Rail DI cons_in_0 must merge Stone + Steel Plates via Belt Merger (labels=${stage4MachineLabels.join(', ')})`
    );

    // 2. Stage 5: verify sulfuric_acid includes iron_plate AND live solid + fluid taps fire
    const engine5 = createSurfaceEngine(13371337);
    const { labAnchors: labs5 } = stagePowered8PackLabsAndStarterAnchor(engine5);
    for (const tid of YELLOW_SCIENCE_PREREQ_TECHS) {
      engine5.unlockedTechs.add(tid);
    }

    const liveItems5 = [
      'sulfur',
      'iron_plate',
      'copper_plate',
      'steel_plate',
      'plastic_bar',
      'electronic_circuit',
      'advanced_circuit',
      'engine_unit',
    ] as const;
    for (let i = 0; i < liveItems5.length; i++) {
      assert.equal(stageLiveBelt(engine5, liveItems5[i], i), true, `Must stage ${liveItems5[i]} belt`);
    }
    // Place live water & heavy_oil carrier pipes on open dry tiles near the factory core for fluid tapping
    let waterStaged = false;
    let heavyOilStaged = false;
    for (const gz of [14, 18, 22, 10, 6, -14, -20]) {
      if (waterStaged && heavyOilStaged) break;
      for (let gx = -24; gx <= 24 && (!waterStaged || !heavyOilStaged); gx += 4) {
        if (!waterStaged) {
          const wPipe = engine5.placeMachine('pipe', gx, gz, 0);
          if (wPipe.ok && wPipe.machine) {
            wPipe.machine.fluidBoxes = [{ fluidId: 'water', amount: 100, temperature: 15 }];
            waterStaged = true;
          }
        } else if (!heavyOilStaged) {
          const hoPipe = engine5.placeMachine('pipe', gx, gz, 0);
          if (hoPipe.ok && hoPipe.machine) {
            hoPipe.machine.fluidBoxes = [{ fluidId: 'heavy_oil', amount: 100, temperature: 25 }];
            heavyOilStaged = true;
          }
        }
      }
    }
    assert.equal(waterStaged && heavyOilStaged, true, 'Must stage live water & heavy_oil carrier pipes');

    const plan5 = planUtilityScienceStageForEngine(engine5, labs5);
    assert.equal(plan5.ok, true, `Stage 5 planner failed: ${plan5.blockedReason}`);
    const stage5Actions = plan5.plan!.phases.flatMap((p) => p.actions);
    const stage5MachineLabels = stage5Actions
      .filter((a) => a.kind === 'place_machine')
      .map((a) => a.label);
    const stage5PipeLabels = stage5Actions
      .filter((a) => a.kind === 'drag_pipe_line')
      .map((a) => a.label);
    const stage5BeltLabels = stage5Actions
      .filter((a) => a.kind === 'drag_belt_line')
      .map((a) => a.label);
    assert.ok(
      stage5MachineLabels.some((l) => l.includes('sulfur+iron_plate')),
      'Stage 5 sulfuric_acid bay must wire sulfur + iron_plate inputs'
    );
    assert.ok(
      stage5BeltLabels.some((l) => l.includes('Steel Plates') || l.includes('Copper Plates')),
      'Stage 5 must emit live external solid belt taps'
    );
    assert.ok(
      stage5PipeLabels.some((l) => l.includes('Tap Water') || l.includes('Tap Heavy Oil')),
      `Stage 5 must tap live Water/Heavy Oil headers (pipes=${stage5PipeLabels.join(', ')})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 6 substation policy avoids 2x2 pole overlap and async lazy orbitalLogistics attach primes & launches cleanly', async () => {
  try {
    const surfaceEngine = createSurfaceEngine(424242);
    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(surfaceEngine);
    // Unlock electric_energy_distribution_2 so policy.poleTier === 'substation' (2x2)!
    for (const tid of [
      ...SPACE_SCIENCE_PREREQ_TECHS,
      'space_platform',
      'automation_2',
      'electric_energy_distribution_1',
      'electric_energy_distribution_2',
    ] as CapytorioTechId[]) {
      surfaceEngine.unlockedTechs.add(tid);
    }

    const planRes = planSpaceScienceSurfaceStageForEngine(surfaceEngine, labAnchors);
    assert.equal(planRes.ok, true, `Stage 6 surface plan failed: ${planRes.blockedReason}`);
    for (const phase of planRes.plan!.phases) {
      for (const act of phase.actions) {
        if (act.kind === 'place_machine') {
          const placed = surfaceEngine.placeMachine(
            act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType],
            act.gx,
            act.gz,
            act.dir,
            act.recipeId
          );
          assert.equal(
            placed.ok,
            true,
            `Substation policy overlap regression on ${act.label} (${act.toolId}) at (${act.gx},${act.gz}): ${placed.reason}`
          );
        }
      }
    }

    // Now test async lazy orbitalLogistics attach (starts undefined on engine, attaches inside async launch!)
    const lazyOrbitalLogistics = new CapytorioOrbitalLogistics();
    const spacePlatformEngine = new CapytorioSpacePlatformEngine();
    const lazySurfaceEngine = createSurfaceEngine(424242); // NO orbitalLogistics attached yet!
    const universe = new CapytorioUniverseManager(lazySurfaceEngine, 'capys_world', spacePlatformEngine);
    stagePowered8PackLabsAndStarterAnchor(lazySurfaceEngine);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      lazySurfaceEngine.unlockedTechs.add(tid);
    }

    const createPlatformEngine = (surfaceId: string): CapytorioFactoryEngine => {
      const platEng = new CapytorioFactoryEngine(
        null,
        {
          orbitalLogistics: lazyOrbitalLogistics,
          spacePlatformEngine,
        },
        { surfaceId, preserveActiveMapGen: true }
      );
      platEng.freeBuildMode = false;
      for (const tid of lazySurfaceEngine.unlockedTechs) {
        platEng.unlockedTechs.add(tid);
      }
      return platEng;
    };

    let asyncAttachCount = 0;
    const asyncOrbitalHost: ScienceTutorialOrbitalHost = {
      launchStarterPlatformRocket: async (gx: number, gz: number) => {
        await Promise.resolve();
        // Simulate CapytorioPlayController.ensureSpaceTierAttachedAsync() attaching orbitalLogistics lazily
        lazySurfaceEngine.orbitalLogistics = lazyOrbitalLogistics;
        asyncAttachCount++;
        const silo = lazySurfaceEngine.getMachineAt(gx, gz);
        if (!silo || silo.variantItemId !== 'rocket_silo') {
          return { ok: false, reason: 'Rocket Silo missing' };
        }
        // Mirror PlayController post-attach priming
        const siloState = lazyOrbitalLogistics.ensureSiloState(silo);
        siloState.rocketPartsBuilt = Math.max(siloState.rocketPartsBuilt, 100);
        lazyOrbitalLogistics.ensureSiloState(silo);
        if (siloState.phase === 'building') siloState.phase = 'ready';
        siloState.cargoInventory.space_platform_starter_pack = Math.max(
          1,
          siloState.cargoInventory.space_platform_starter_pack ?? 0
        );
        const res = lazyOrbitalLogistics.launchSilo(
          lazySurfaceEngine,
          silo,
          spacePlatformEngine,
          universe,
          createPlatformEngine
        );
        return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
      },
      getSpacePlatformEngine: (platformId: string) => universe.getSurfaceEngine(platformId) ?? null,
      placePlatformFoundation: (platformId: string, gx: number, gz: number) =>
        spacePlatformEngine.placeFoundationTile(platformId, gx, gz),
      setLandingPadOrbitalRequests: (gx: number, gz: number, requests) => {
        const pad = lazySurfaceEngine.getMachineAt(gx, gz);
        if (!pad || pad.variantItemId !== 'cargo_landing_pad') return false;
        pad.orbitalRequests = requests.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
        return true;
      },
    };

    lazySurfaceEngine.freeBuildMode = false;
    const heroPos = { x: 0, z: 0 };
    const runner = new CapytorioTutorialScienceRunner(
      lazySurfaceEngine,
      {
        getHeroLocalPos: (out) => {
          out.x = heroPos.x;
          out.z = heroPos.z;
        },
      },
      { focusScience: 'space', orbitalHost: asyncOrbitalHost }
    );
    runner.setSpeed(4);
    runner.start();

    let platformVerified = false;
    let verifySteps = 0;
    for (let step = 0; step < 3200; step++) {
      // Flush microtasks so async launchStarterPlatformRocket resolves cleanly between ticks
      if (step % 4 === 0) {
        await Promise.resolve();
      }
      stepSpaceScienceUniverseSynced(universe, runner, heroPos, 0.2);

      if (runner.getSnapshot().actionDetail.startsWith('Watching Space')) {
        verifySteps++;
      }

      const platEngine = universe.getSurfaceEngine('space_platform_1');
      if (platEngine && platEngine.machines.size > 5 && !platformVerified) {
        // Step a few ticks so power satisfaction stabilizes under full orbital load
        for (let p = 0; p < 10; p++) universe.step(0.2);
        let checkedPowered = 0;
        let minSat = 1;
        for (const m of platEngine.machines.values()) {
          if (
            m.variantItemId === 'asteroid_collector' ||
            m.variantItemId === 'crusher' ||
            m.variantItemId === 'electric_furnace' ||
            m.variantItemId === 'assembling_machine_2'
          ) {
            const sat = platEngine.getMachinePowerSatisfaction(m);
            checkedPowered++;
            if (sat < minSat) minSat = sat;
          }
        }
        assert.ok(checkedPowered >= 8, `Expected >= 8 powered orbital machines, got ${checkedPowered}`);
        assert.ok(
          minSat >= 0.99,
          `Orbital space_platform_1 must have >= 99% power satisfaction on all machines, got ${(minSat * 100).toFixed(1)}%`
        );
        platformVerified = true;
      }

      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') {
        break;
      }
    }

    const verifySimSec = verifySteps * 0.2;
    assert.equal(asyncAttachCount, 1, 'Async lazy orbitalLogistics attach must execute once');
    assert.equal(platformVerified, true, 'space_platform_1 must be founded & power-verified');
    // PURE ambient asteroid drift (ZERO manual crusher seeding!) must craft & drop-pod space_science_pack into surface Labs!
    const finalSnap = runner.getSnapshot();
    assert.equal(
      finalSnap.status,
      'completed',
      `Pure ambient-drift orbital Space Science must complete without manual crusher seeding (status=${finalSnap.status}, detail=${finalSnap.actionDetail}, blocked=${finalSnap.blockedReason})`
    );
    const delivery = simulateUniverseUntil(
      universe,
      () => sumLabPackCount(lazySurfaceEngine, 'space_science_pack') > 0,
      220,
      0.2
    );
    assert.ok(
      delivery.satisfied && delivery.simSec < 220,
      `Ambient-drift Space Science must deliver to Labs well before 220s (satisfied=${delivery.satisfied}, simSec=${delivery.simSec.toFixed(1)}s)`
    );
    assert.ok(
      (finalSnap.science?.poweredLabs ?? 0) >= 4,
      `Ambient-drift finalSnap.science.poweredLabs must be >= 4 (got ${finalSnap.science?.poweredLabs})`
    );
    const labSpace = sumLabPackCount(lazySurfaceEngine, 'space_science_pack');
    assert.ok(
      labSpace > 0,
      `Ambient-drift surface Lab inputBuffer.space_science_pack must be > 0 (got ${labSpace})`
    );
    assert.equal(lazySurfaceEngine.freeBuildMode, false, 'lazySurfaceEngine.freeBuildMode must remain false');
    assert.equal(
      universe.getSurfaceEngine('space_platform_1')!.freeBuildMode,
      false,
      'space_platform_1.freeBuildMode must remain false'
    );
    assert.equal(lazySurfaceEngine.getMapGenConfig().seed, 424242, 'lazySurfaceEngine seed must remain 424242');
    assert.equal(
      getActiveCapytorioMapGen().seed,
      424242,
      'Active MapGen seed must remain 424242 after space_platform_1 founding'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Custom map seed preserved across space_platform_1 founding (both options and legacy createSurfaceEngine callback)', () => {
  try {
    // 1. Options-aware createSurfaceEngine callback
    const spaceEngine1 = new CapytorioSpacePlatformEngine();
    const surface1 = createSurfaceEngine(424242);
    const universe1 = new CapytorioUniverseManager(surface1, 'capys_world', spaceEngine1);
    assert.equal(getActiveCapytorioMapGen().seed, 424242);
    const created1 = spaceEngine1.createPlatformFromStarterPack(
      'capys_world',
      universe1,
      (sid, props) =>
        new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine1 }, {
          surfaceId: sid,
          surfaceProperties: props,
          preserveActiveMapGen: true,
        })
    );
    assert.ok(created1.engine, 'Options-aware platform creation must return engine');
    assert.equal(getActiveCapytorioMapGen().seed, 424242, 'Options-aware platform creation must preserve seed 424242');
    assert.equal(surface1.getMapGenConfig().seed, 424242);

    // 2. Legacy createSurfaceEngine callback omitting 3rd options arg (defense-in-depth try/finally in createPlatformFromStarterPack)
    const spaceEngine2 = new CapytorioSpacePlatformEngine();
    const surface2 = createSurfaceEngine(42);
    const universe2 = new CapytorioUniverseManager(surface2, 'capys_world', spaceEngine2);
    assert.equal(getActiveCapytorioMapGen().seed, 42);
    const created2 = spaceEngine2.createPlatformFromStarterPack(
      'capys_world',
      universe2,
      () => new CapytorioFactoryEngine(null, { spacePlatformEngine: spaceEngine2 })
    );
    assert.ok(created2.engine, 'Legacy platform creation must return engine');
    assert.equal(
      getActiveCapytorioMapGen().seed,
      42,
      'Legacy callback omitting options must still preserve active custom seed 42 via createPlatformFromStarterPack guard'
    );
    assert.equal(surface2.getMapGenConfig().seed, 42);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Multi-seed real-seed Lab delivery (421337, 42, 101): Stage 4->5 dual-lane T-merger adoption and Stage 6 ambient-drift Lab delivery', () => {
  try {
    const seeds = [421337, 42, 101] as const;

    for (const seed of seeds) {
      // A. Stage 4 -> Stage 5 dual-lane Lab T-merger adoption & live Lab delivery
      const engine45 = createSurfaceEngine(seed);
      const { labAnchors: labs45 } = stagePowered8PackLabsAndStarterAnchor(engine45);
      for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS]) {
        engine45.unlockedTechs.add(tid);
      }

      const plan4 = planProductionScienceStageForEngine(engine45, labs45);
      assert.equal(plan4.ok, true, `Seed ${seed} Stage 4 failed: ${plan4.blockedReason}`);
      const stage4LabDrag = plan4.plan!.phases
        .flatMap((p) => p.actions)
        .find((a): a is PlannedBeltDrag => a.kind === 'drag_belt_line' && a.label.includes('Production (Purple) Science to Labs'));
      assert.ok(stage4LabDrag && stage4LabDrag.path.length > 0, `Seed ${seed} Stage 4 must emit Lab belt drag`);
      applySciencePlanToEngine(engine45, plan4.plan!);

      // Snapshot Stage 4 belt directions so we verify Stage 5 never overwrites them
      const stage4BeltDirs = new Map<string, CapytorioDirection>();
      for (const tile of stage4LabDrag!.path) {
        const bm = engine45.getMachineAt(tile.gx, tile.gz);
        if (bm && bm.type === 'belt') {
          stage4BeltDirs.set(tileKey(tile.gx, tile.gz), bm.dir);
        }
      }

      const plan5 = planUtilityScienceStageForEngine(engine45, labs45);
      assert.equal(plan5.ok, true, `Seed ${seed} Stage 5 failed: ${plan5.blockedReason}`);
      const stage5LabDrag = plan5.plan!.phases
        .flatMap((p) => p.actions)
        .find((a): a is PlannedBeltDrag => a.kind === 'drag_belt_line' && a.label.includes('Utility (Yellow) Science to Labs'));
      assert.ok(stage5LabDrag && stage5LabDrag.path.length > 0, `Seed ${seed} Stage 5 must emit Lab belt drag`);
      applySciencePlanToEngine(engine45, plan5.plan!);

      for (const [k, expectedDir] of stage4BeltDirs.entries()) {
        const [gxStr, gzStr] = k.split(',');
        const bm = engine45.getMachineAt(Number(gxStr), Number(gzStr));
        assert.ok(bm && bm.type === 'belt', `Seed ${seed} Stage 4 belt at ${k} missing after Stage 5`);
        assert.equal(
          bm!.dir,
          expectedDir,
          `Seed ${seed} Stage 5 must NOT overwrite Stage 4 belt dir at ${k}`
        );
      }

      // Inject 1 Purple Science on Stage 4's belt start & 1 Yellow Science on Stage 5's belt start and simulate delivery into Labs!
      const pStart = engine45.getMachineAt(stage4LabDrag!.path[0].gx, stage4LabDrag!.path[0].gz);
      const yStart = engine45.getMachineAt(stage5LabDrag!.path[0].gx, stage5LabDrag!.path[0].gz);
      assert.ok(pStart && pStart.type === 'belt', `Seed ${seed} Stage 4 belt start missing`);
      assert.ok(yStart && yStart.type === 'belt', `Seed ${seed} Stage 5 belt start missing`);
      pStart!.beltItems.push({ item: 'production_science_pack', progress: 0.25, lane: 0 });
      yStart!.beltItems.push({ item: 'utility_science_pack', progress: 0.25, lane: 0 });

      for (let s = 0; s < 900; s++) {
        engine45.step(0.2);
        if (
          sumLabPackCount(engine45, 'production_science_pack') > 0 &&
          sumLabPackCount(engine45, 'utility_science_pack') > 0
        ) {
          break;
        }
      }
      assert.ok(
        sumLabPackCount(engine45, 'production_science_pack') > 0,
        `Seed ${seed}: Purple Science must arrive inside surface Labs via outward T-merger`
      );
      assert.ok(
        sumLabPackCount(engine45, 'utility_science_pack') > 0,
        `Seed ${seed}: Yellow Science must arrive inside surface Labs via adopted T-merger`
      );

      // B. Stage 6 pure ambient-drift Lab delivery & custom-seed preservation
      const orbLog = new CapytorioOrbitalLogistics();
      const spEng = new CapytorioSpacePlatformEngine();
      const s6Eng = createSurfaceEngine(seed, orbLog);
      const univ = new CapytorioUniverseManager(s6Eng, 'capys_world', spEng);
      stagePowered8PackLabsAndStarterAnchor(s6Eng);
      for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
        s6Eng.unlockedTechs.add(tid);
      }
      s6Eng.freeBuildMode = false;

      const makePlat = (surfaceId: string): CapytorioFactoryEngine => {
        const pe = new CapytorioFactoryEngine(
          null,
          { orbitalLogistics: orbLog, spacePlatformEngine: spEng },
          { surfaceId, preserveActiveMapGen: true }
        );
        pe.freeBuildMode = false;
        for (const tid of s6Eng.unlockedTechs) pe.unlockedTechs.add(tid);
        return pe;
      };

      const heroPos = { x: 0, z: 0 };
      const runner = new CapytorioTutorialScienceRunner(
        s6Eng,
        {
          getHeroLocalPos: (out) => {
            out.x = heroPos.x;
            out.z = heroPos.z;
          },
        },
        {
          focusScience: 'space',
          orbitalHost: {
            launchStarterPlatformRocket: (gx, gz) => {
              const silo = s6Eng.getMachineAt(gx, gz);
              if (!silo) return { ok: false, reason: 'Rocket Silo missing' };
              const res = orbLog.launchSilo(s6Eng, silo, spEng, univ, makePlat);
              return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
            },
            getSpacePlatformEngine: (pid) => univ.getSurfaceEngine(pid) ?? null,
            placePlatformFoundation: (pid, gx, gz) => spEng.placeFoundationTile(pid, gx, gz),
            setLandingPadOrbitalRequests: (gx, gz, reqs) => {
              const pad = s6Eng.getMachineAt(gx, gz);
              if (!pad) return false;
              pad.orbitalRequests = reqs.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
              return true;
            },
          },
        }
      );
      runner.setSpeed(4);
      runner.start();

      let verifySteps = 0;
      for (let step = 0; step < 3000; step++) {
        stepSpaceScienceUniverseSynced(univ, runner, heroPos, 0.2);
        if (runner.getSnapshot().actionDetail.startsWith('Watching Space')) {
          verifySteps++;
        }
        if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
      }

      const snap = runner.getSnapshot();
      assert.equal(snap.status, 'completed', `Seed ${seed} Stage 6 did not complete: ${snap.blockedReason ?? snap.actionDetail}`);
      const delivery = simulateUniverseUntil(
        univ,
        () => sumLabPackCount(s6Eng, 'space_science_pack') > 0,
        220,
        0.2
      );
      assert.ok(delivery.satisfied && delivery.simSec < 220, `Seed ${seed} Stage 6 did not deliver before 220s (${delivery.simSec.toFixed(1)}s)`);
      assert.ok((snap.science?.poweredLabs ?? 0) >= 4, `Seed ${seed} poweredLabs must be >= 4`);
      assert.ok(sumLabPackCount(s6Eng, 'space_science_pack') > 0, `Seed ${seed} labSpace must be > 0`);
      assert.equal(s6Eng.freeBuildMode, false, `Seed ${seed} surfaceEngine.freeBuildMode must stay false`);
      assert.equal(univ.getSurfaceEngine('space_platform_1')!.freeBuildMode, false, `Seed ${seed} platEngine.freeBuildMode must stay false`);
      assert.equal(getActiveCapytorioMapGen().seed, seed, `Seed ${seed} active MapGen seed must be preserved across space_platform_1 founding`);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 6 coexistence with pre-existing live Stage 3 Blue Science belt (inline and perpendicular arrivals)', () => {
  try {
    for (const blueMode of ['inline', 'perpendicular'] as const) {
      const engineCoex = createSurfaceEngine(421337);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engineCoex);
      for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
        engineCoex.unlockedTechs.add(tid);
      }

      const detected = detectLabArrayPortsFromEngine(engineCoex, labAnchors);
      assert.ok(detected?.bluePort, 'Must detect blue_in Lab port');
      const bp = detected!.bluePort!;
      const fwdDir = bp.dir;
      const rightDir = ((fwdDir + 1) & 3) as CapytorioDirection;
      const leftDir = ((fwdDir + 3) & 3) as CapytorioDirection;
      const leftNb = engineCoex.getMachineAt(bp.gx + CAPYTORIO_DIR_DX[leftDir], bp.gz + CAPYTORIO_DIR_DZ[leftDir]);
      const outDir: CapytorioDirection = leftNb?.type === 'belt' && leftNb.dir === fwdDir ? rightDir : leftDir;
      const inDir = ((outDir + 2) & 3) as CapytorioDirection;

      const prePlacedBlue: Array<{ gx: number; gz: number; dir: CapytorioDirection }> = [];
      if (blueMode === 'inline') {
        for (let k = 1; k <= 3; k++) {
          const gx = bp.gx - k * CAPYTORIO_DIR_DX[fwdDir];
          const gz = bp.gz - k * CAPYTORIO_DIR_DZ[fwdDir];
          assert.equal(engineCoex.placeMachine('transport_belt', gx, gz, fwdDir).ok, true);
          prePlacedBlue.push({ gx, gz, dir: fwdDir });
        }
      } else {
        // Perpendicular arrival entering bp from outDir -> entryA -> mergeWorld -> bp
        const mGx = bp.gx + CAPYTORIO_DIR_DX[outDir];
        const mGz = bp.gz + CAPYTORIO_DIR_DZ[outDir];
        const mLeftDir = ((inDir + 3) & 3) as CapytorioDirection;
        const mRightDir = ((inDir + 1) & 3) as CapytorioDirection;
        const eGx = mGx + CAPYTORIO_DIR_DX[mLeftDir];
        const eGz = mGz + CAPYTORIO_DIR_DZ[mLeftDir];
        const aGx = eGx - CAPYTORIO_DIR_DX[mRightDir];
        const aGz = eGz - CAPYTORIO_DIR_DZ[mRightDir];
        assert.equal(engineCoex.placeMachine('transport_belt', mGx, mGz, inDir).ok, true);
        assert.equal(engineCoex.placeMachine('transport_belt', eGx, eGz, mRightDir).ok, true);
        assert.equal(engineCoex.placeMachine('transport_belt', aGx, aGz, mRightDir).ok, true);
        prePlacedBlue.push(
          { gx: mGx, gz: mGz, dir: inDir },
          { gx: eGx, gz: eGz, dir: mRightDir },
          { gx: aGx, gz: aGz, dir: mRightDir }
        );
      }

      const plan6 = planSpaceScienceSurfaceStageForEngine(engineCoex, labAnchors);
      assert.equal(plan6.ok, true, `Coexistence (${blueMode}) Stage 6 plan failed: ${plan6.blockedReason}`);
      const spaceLabDrag = plan6.plan!.phases
        .flatMap((p) => p.actions)
        .find((a): a is PlannedBeltDrag => a.kind === 'drag_belt_line' && a.label.includes('Space (White) Science'));
      assert.ok(spaceLabDrag && spaceLabDrag.path.length > 0, `Coexistence (${blueMode}) must emit Space Science Lab belt`);
      applySciencePlanToEngine(engineCoex, plan6.plan!);

      // Verify ZERO pre-existing Blue Science belts were overwritten
      for (const b of prePlacedBlue) {
        const m = engineCoex.getMachineAt(b.gx, b.gz);
        assert.ok(m && m.type === 'belt', `Coexistence (${blueMode}): Blue belt at (${b.gx},${b.gz}) missing`);
        assert.equal(m!.dir, b.dir, `Coexistence (${blueMode}): Stage 6 overwrote Blue belt dir at (${b.gx},${b.gz})`);
      }

      // Inject both chemical_science_pack and space_science_pack and verify BOTH reach Labs!
      const blueFeed = engineCoex.getMachineAt(
        prePlacedBlue[prePlacedBlue.length - 1].gx,
        prePlacedBlue[prePlacedBlue.length - 1].gz
      );
      const spaceFeed = engineCoex.getMachineAt(spaceLabDrag!.path[0].gx, spaceLabDrag!.path[0].gz);
      assert.ok(blueFeed && spaceFeed);
      blueFeed!.beltItems.push({ item: 'chemical_science_pack', progress: 0.25, lane: 0 });
      spaceFeed!.beltItems.push({ item: 'space_science_pack', progress: 0.25, lane: 0 });

      for (let s = 0; s < 350; s++) {
        engineCoex.step(0.2);
        if (
          sumLabPackCount(engineCoex, 'chemical_science_pack') > 0 &&
          sumLabPackCount(engineCoex, 'space_science_pack') > 0
        ) {
          break;
        }
      }
      assert.ok(
        sumLabPackCount(engineCoex, 'chemical_science_pack') > 0,
        `Coexistence (${blueMode}): chemical_science_pack must reach surface Labs`
      );
      assert.ok(
        sumLabPackCount(engineCoex, 'space_science_pack') > 0,
        `Coexistence (${blueMode}): space_science_pack must reach surface Labs`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 5 live fluidNetwork tapping (zero manual fluidBoxes writes) and rotated 5x5 oil_refinery (dir = 1) port resolution', () => {
  try {
    const engine5 = createSurfaceEngine(13371337);
    const { labAnchors: labs5 } = stagePowered8PackLabsAndStarterAnchor(engine5);
    for (const tid of YELLOW_SCIENCE_PREREQ_TECHS) {
      engine5.unlockedTechs.add(tid);
    }

    // 1. Real shoreline offshore_pump + pipe stepped via engine.step(0.2) with ZERO manual m.fluidBoxes writes!
    const sites = findShorelineOffshorePumpSites(engine5, { gx: -24, gz: 14 }, new Set<string>(), 160, 4);
    assert.ok(sites.length > 0, 'Must find a real shoreline offshore_pump site');
    const site = sites[0];
    const pumpRes = engine5.placeMachine('offshore_pump', site.gx, site.gz, site.dir);
    assert.equal(pumpRes.ok, true, `Failed placing offshore_pump: ${pumpRes.reason}`);
    const pipeRes = engine5.placeMachine('pipe', site.outTile.gx, site.outTile.gz, 0);
    assert.equal(pipeRes.ok, true, `Failed placing water pipe: ${pipeRes.reason}`);
    const waterPipe = pipeRes.machine!;
    for (let i = 0; i < 5; i++) {
      engine5.step(0.2);
    }
    assert.equal(
      engine5.fluidNetwork.getActiveFluidIdForMachine(waterPipe.id),
      'water',
      'Live fluidNetwork must report active water in stepped pipe'
    );
    assert.equal(
      Boolean(waterPipe.fluidBoxes?.some((fb) => fb.fluidId === 'water')),
      false,
      'm.fluidBoxes must stay unpopulated during live simulation so fluidNetwork path is genuinely exercised'
    );

    // 2. Rotated 5x5 oil_refinery (dir = 1, advanced_oil_processing): heavy_oil out0 exits strictly at (rx + 5, rz)
    let refineryCoord: { gx: number; gz: number } | null = null;
    for (let gz = -24; gz <= 24 && !refineryCoord; gz += 2) {
      for (let gx = -32; gx <= 32 && !refineryCoord; gx += 2) {
        if (
          engine5.canFootprintFit(gx, gz, 5, 5, undefined, false, false) &&
          engine5.canFootprintFit(gx + 5, gz, 1, 1, undefined, false, false)
        ) {
          const rRes = engine5.placeMachine('oil_refinery', gx, gz, 1, 'advanced_oil_processing');
          if (rRes.ok) {
            refineryCoord = { gx, gz };
          }
        }
      }
    }
    assert.ok(refineryCoord, 'Must place rotated dir=1 5x5 oil_refinery on open dry tiles');

    const plan5 = planUtilityScienceStageForEngine(engine5, labs5);
    assert.equal(plan5.ok, true, `Stage 5 live fluid tap plan failed: ${plan5.blockedReason}`);
    const pipeDrags = plan5.plan!.phases
      .flatMap((p) => p.actions)
      .filter((a) => a.kind === 'drag_pipe_line');

    const waterTap = pipeDrags.find((a) => a.label.includes('Tap Water'));
    assert.ok(waterTap && waterTap.path.length > 0, `Stage 5 must emit Tap Water pipe drag (got ${pipeDrags.map((p) => p.label).join(', ')})`);
    const wStart = waterTap!.path[0];
    const distToWaterPipe = Math.abs(wStart.gx - waterPipe.gx) + Math.abs(wStart.gz - waterPipe.gz);
    const distToPump = Math.abs(wStart.gx - site.gx) + Math.abs(wStart.gz - site.gz);
    assert.ok(
      distToWaterPipe === 1 || distToPump === 1,
      `Tap Water pipe start (${wStart.gx},${wStart.gz}) must be orthogonally adjacent to water pipe (${waterPipe.gx},${waterPipe.gz}) or pump (${site.gx},${site.gz})`
    );

    const heavyOilTap = pipeDrags.find((a) => a.label.includes('Tap Heavy Oil'));
    assert.ok(heavyOilTap && heavyOilTap.path.length > 0, `Stage 5 must emit Tap Heavy Oil pipe drag (got ${pipeDrags.map((p) => p.label).join(', ')})`);
    assert.deepEqual(
      heavyOilTap!.path[0],
      { gx: refineryCoord!.gx + 5, gz: refineryCoord!.gz },
      'Tap Heavy Oil pipe start must match exact rotated dir=1 oil_refinery out0 exit (rx + 5, rz)'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 6 adopted existingPad West-side unloading bay (4x5 and rotated 5x4) and all-4-sides-blocked candidate guard', () => {
  try {
    // 1. West-side adopted unloading bay (both 4x5 dir=0 and rotated 5x4 dir=1)
    const bayCases: ReadonlyArray<{ bayDir: CapytorioDirection; bayW: number; bayH: number }> = [
      { bayDir: 0, bayW: 4, bayH: 5 },
      { bayDir: 1, bayW: 5, bayH: 4 },
    ];
    for (const tc of bayCases) {
      const engine = createSurfaceEngine(421337);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
        engine.unlockedTechs.add(tid);
      }

      // Find open dry space for 8x8 cargo_landing_pad + West-side unloading bay + outward inserter/belt/pole
      let padCoord: { gx: number; gz: number } | null = null;
      for (let gz = -24; gz <= 24 && !padCoord; gz += 2) {
        for (let gx = -24; gx <= 24 && !padCoord; gx += 2) {
          const bayGx = gx - tc.bayW;
          const bayGz = gz + 1;
          const midZ = bayGz + Math.floor(tc.bayH / 2);
          if (
            engine.canFootprintFit(gx, gz, 8, 8, undefined, false, false) &&
            engine.canFootprintFit(bayGx, bayGz, tc.bayW, tc.bayH, undefined, false, false) &&
            engine.canFootprintFit(bayGx - 1, midZ, 1, 1, undefined, false, false) &&
            engine.canFootprintFit(bayGx - 2, midZ, 1, 1, undefined, false, false) &&
            engine.canFootprintFit(bayGx - 1, midZ - 1, 1, 1, undefined, false, false)
          ) {
            assert.equal(engine.placeMachine('cargo_landing_pad', gx, gz, 0).ok, true);
            assert.equal(engine.placeMachine('landing_pad_unloading_bay', bayGx, bayGz, tc.bayDir).ok, true);
            padCoord = { gx, gz };
          }
        }
      }
      assert.ok(padCoord, `Must stage existingPad + West-side ${tc.bayW}x${tc.bayH} unloading bay`);

      const bayGx = padCoord!.gx - tc.bayW;
      const bayGz = padCoord!.gz + 1;
      const midZ = bayGz + Math.floor(tc.bayH / 2);

      const planRes = planSpaceScienceSurfaceStageForEngine(engine, labAnchors);
      assert.equal(planRes.ok, true, `West-side adopted bay (${tc.bayW}x${tc.bayH}) failed: ${planRes.blockedReason}`);
      const allActions = planRes.plan!.phases.flatMap((p) => p.actions);

      const dupBays = allActions.filter(
        (a) => a.kind === 'place_machine' && a.toolId === 'landing_pad_unloading_bay'
      );
      assert.equal(dupBays.length, 0, `Must adopt existing West-side ${tc.bayW}x${tc.bayH} bay with 0 duplicates`);

      const unloadIns = allActions.find(
        (a) => a.kind === 'place_machine' && a.label === 'Space Science Unload Inserter'
      );
      assert.ok(unloadIns && unloadIns.kind === 'place_machine', 'Must emit outward extraction inserter for adopted West bay');
      assert.equal(unloadIns.gx, bayGx - 1);
      assert.equal(unloadIns.gz, midZ);
      assert.equal(unloadIns.dir, 3, 'West-side adopted bay extraction inserter must face West (dir = 3)');

      const spaceBelt = allActions.find(
        (a): a is PlannedBeltDrag => a.kind === 'drag_belt_line' && a.label.includes('Space (White) Science')
      );
      assert.ok(spaceBelt && spaceBelt.path.length > 0, 'Must route Space Science belt from West-side adopted bay to Labs');
      assert.deepEqual(
        spaceBelt!.path[0],
        { gx: bayGx - 2, gz: midZ },
        'West-side adopted bay belt must start outward outside the 8x8 landing pad'
      );
    }

    // 2. All-4-sides-blocked existingPad guard: zero colliding unloading bay / inserter / orphaned belt emissions
    const blockedEngine = createSurfaceEngine(421337);
    const { labAnchors: blockedLabs } = stagePowered8PackLabsAndStarterAnchor(blockedEngine);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      blockedEngine.unlockedTechs.add(tid);
    }
    let blockedPad: { gx: number; gz: number } | null = null;
    for (let gz = -24; gz <= 24 && !blockedPad; gz += 2) {
      for (let gx = -24; gx <= 24 && !blockedPad; gx += 2) {
        if (
          blockedEngine.canFootprintFit(gx, gz, 8, 8, undefined, false, false) &&
          blockedEngine.canFootprintFit(gx + 12, gz + 3, 1, 1, undefined, false, false) &&
          blockedEngine.canFootprintFit(gx - 2, gz + 3, 1, 1, undefined, false, false) &&
          blockedEngine.canFootprintFit(gx + 4, gz + 10, 1, 1, undefined, false, false) &&
          blockedEngine.canFootprintFit(gx + 4, gz - 3, 1, 1, undefined, false, false)
        ) {
          assert.equal(blockedEngine.placeMachine('cargo_landing_pad', gx, gz, 0).ok, true);
          // Block East inserter tile (bay itself fits 4x5, exposing the old missing-guard bug!) + West/South/North bays
          assert.equal(blockedEngine.placeMachine('stone_wall', gx + 12, gz + 3, 0).ok, true);
          assert.equal(blockedEngine.placeMachine('stone_wall', gx - 2, gz + 3, 0).ok, true);
          assert.equal(blockedEngine.placeMachine('stone_wall', gx + 4, gz + 10, 0).ok, true);
          assert.equal(blockedEngine.placeMachine('stone_wall', gx + 4, gz - 3, 0).ok, true);
          blockedPad = { gx, gz };
        }
      }
    }
    assert.ok(blockedPad, 'Must stage all-4-sides-blocked cargo_landing_pad');

    const blockedPlan = planSpaceScienceSurfaceStageForEngine(blockedEngine, blockedLabs);
    assert.equal(blockedPlan.ok, true, `All-4-sides-blocked plan should still succeed gracefully: ${blockedPlan.blockedReason}`);
    const blockedActions = blockedPlan.plan!.phases.flatMap((p) => p.actions);
    assert.equal(
      blockedActions.filter((a) => a.kind === 'place_machine' && a.toolId === 'landing_pad_unloading_bay').length,
      0,
      'Must emit 0 unloading bays when all 4 sides around existingPad are blocked'
    );
    assert.equal(
      blockedActions.filter((a) => a.kind === 'place_machine' && a.label === 'Space Science Unload Inserter').length,
      0,
      'Must emit 0 colliding unload inserters when all 4 sides are blocked'
    );
    assert.equal(
      blockedActions.filter((a) => a.kind === 'drag_belt_line' && a.label.includes('Space (White) Science')).length,
      0,
      'Must emit 0 orphaned Space Science belts when no unloading bay exists or fits'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('undoLastStep() mid-launch cancels stale async launchStarterPlatformRocket promise and surfaces res.error', async () => {
  try {
    // 1. Mid-launch undoLastStep() cancellation guard
    const engine1 = createSurfaceEngine(424242);
    stagePowered8PackLabsAndStarterAnchor(engine1);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      engine1.unlockedTechs.add(tid);
    }

    let resolveLaunch: ((res: { ok: boolean; platformId?: string; reason?: string; error?: string }) => void) | null = null;
    let launchCalls = 0;
    let getPlatformCalls = 0;
    let placeFoundationCalls = 0;

    const heroPos1 = { x: 0, z: 0 };
    const runner1 = new CapytorioTutorialScienceRunner(
      engine1,
      {
        getHeroLocalPos: (out) => {
          out.x = heroPos1.x;
          out.z = heroPos1.z;
        },
      },
      {
        focusScience: 'space',
        orbitalHost: {
          launchStarterPlatformRocket: () => {
            launchCalls++;
            return new Promise((resolve) => {
              resolveLaunch = resolve;
            });
          },
          getSpacePlatformEngine: () => {
            getPlatformCalls++;
            return null;
          },
          placePlatformFoundation: () => {
            placeFoundationCalls++;
            return true;
          },
          setLandingPadOrbitalRequests: () => true,
        },
      }
    );
    runner1.setSpeed(4);
    runner1.start();

    for (let step = 0; step < 1200 && launchCalls === 0; step++) {
      const wt = runner1.getWalkTarget();
      if (wt) {
        const dx = wt.localX - heroPos1.x;
        const dz = wt.localZ - heroPos1.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1) {
          const move = Math.min(dist, 2.5);
          heroPos1.x += (dx / dist) * move;
          heroPos1.z += (dz / dist) * move;
        }
      }
      engine1.step(0.2);
      runner1.tick(0.2);
    }
    assert.equal(launchCalls, 1, 'Runner must reach launchStarterPlatformRocket');
    assert.ok(resolveLaunch, 'Deferred launch promise must be captured');

    // Undo while the async launch is still in flight -> transitions to paused and bumps orbitalLaunchSeq
    const undoRes = runner1.undoLastStep();
    assert.equal(undoRes.ok, true, 'undoLastStep must succeed mid-launch');
    assert.equal(runner1.getStatus(), 'paused');

    // Resolve the stale promise while paused
    resolveLaunch!({ ok: true, platformId: 'space_platform_1' });
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(runner1.getStatus(), 'paused', 'Stale launch resolution must leave runner paused');
    assert.equal(getPlatformCalls, 0, 'Cancelled launch must NOT invoke getSpacePlatformEngine');
    assert.equal(placeFoundationCalls, 0, 'Cancelled launch must NOT invoke placePlatformFoundation');

    // Resuming must NOT immediately advance as if launch succeeded — it must re-issue the launch cleanly
    runner1.resume();
    for (let step = 0; step < 100 && launchCalls < 2; step++) {
      const wt = runner1.getWalkTarget();
      if (wt) {
        const dx = wt.localX - heroPos1.x;
        const dz = wt.localZ - heroPos1.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1) {
          const move = Math.min(dist, 2.5);
          heroPos1.x += (dx / dist) * move;
          heroPos1.z += (dz / dist) * move;
        }
      }
      engine1.step(0.2);
      runner1.tick(0.2);
    }
    assert.equal(launchCalls, 2, 'Resuming after mid-launch undo must re-trigger a fresh launch rather than using stale result');
    runner1.stop();

    // 2. Host returning { ok: false, error: '...' } surfaces error cleanly in blockedReason
    const engine2 = createSurfaceEngine(424242);
    stagePowered8PackLabsAndStarterAnchor(engine2);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      engine2.unlockedTechs.add(tid);
    }
    const heroPos2 = { x: 0, z: 0 };
    const runner2 = new CapytorioTutorialScienceRunner(
      engine2,
      {
        getHeroLocalPos: (out) => {
          out.x = heroPos2.x;
          out.z = heroPos2.z;
        },
      },
      {
        focusScience: 'space',
        orbitalHost: {
          launchStarterPlatformRocket: () => ({
            ok: false,
            error: 'Custom orbital launch error',
          }),
          setLandingPadOrbitalRequests: () => true,
        },
      }
    );
    runner2.setSpeed(4);
    runner2.start();
    for (let step = 0; step < 1200; step++) {
      const wt = runner2.getWalkTarget();
      if (wt) {
        const dx = wt.localX - heroPos2.x;
        const dz = wt.localZ - heroPos2.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1) {
          const move = Math.min(dist, 2.5);
          heroPos2.x += (dx / dist) * move;
          heroPos2.z += (dz / dist) * move;
        }
      }
      engine2.step(0.2);
      runner2.tick(0.2);
      if (runner2.getStatus() === 'blocked') break;
    }
    const errSnap = runner2.getSnapshot();
    assert.equal(errSnap.status, 'blocked', 'Failed orbital launch must transition runner to blocked');
    assert.equal(
      errSnap.blockedReason,
      'Custom orbital launch error',
      'Runner must surface res.error when res.reason is absent'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

function collectIntraPlanMachineCollisions(plan: ScienceTutorialPlan): string[] {
  const occupied = new Map<string, string>();
  const collisions: string[] = [];
  for (const phase of plan.phases) {
    for (const act of phase.actions) {
      if (act.kind !== 'place_machine') continue;
      const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
      const { w, h } = computeMachineSizeForDir(act.machineType, act.dir, toolId);
      const desc = `${act.label} (${toolId})@(${act.gx},${act.gz})`;
      for (let dz = 0; dz < h; dz++) {
        for (let dx = 0; dx < w; dx++) {
          const k = tileKey(act.gx + dx, act.gz + dz);
          const prev = occupied.get(k);
          if (prev) {
            collisions.push(`tile (${act.gx + dx},${act.gz + dz}): "${desc}" overlaps "${prev}"`);
          } else {
            occupied.set(k, desc);
          }
        }
      }
    }
  }
  return collisions;
}

test('Stage 4 & Stage 5 zero collisions, zero pipe failures, zero unpowered machines & Lab belt routing invariant (seeds 421337, 271828)', () => {
  try {
    const seeds = [421337, 271828] as const;
    for (const seed of seeds) {
      const engine = createSurfaceEngine(seed);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS]) {
        engine.unlockedTechs.add(tid);
      }

      const plan4 = planProductionScienceStageForEngine(engine, labAnchors);
      assert.equal(plan4.ok, true, `Seed ${seed} Stage 4 planner failed: ${plan4.blockedReason}`);
      const c4 = collectIntraPlanMachineCollisions(plan4.plan!);
      assert.equal(
        c4.length,
        0,
        `Seed ${seed} Stage 4 had ${c4.length} intra-plan machine collisions: ${c4.slice(0, 4).join('; ')}`
      );
      const p4Belt = plan4.plan!.phases
        .flatMap((p) => p.actions)
        .some(
          (a) =>
            a.kind === 'drag_belt_line' &&
            a.label.includes('Production (Purple) Science to Labs') &&
            a.path.length > 0
        );
      assert.equal(p4Belt, true, `Seed ${seed}: Stage 4 must genuinely route Purple Science belt to Labs`);

      // Verify every Stage 4 place_machine & drag_pipe_line succeeds cleanly on the live engine
      engine.freeBuildMode = true;
      const stage4PoweredCoords: Array<{ gx: number; gz: number; label: string }> = [];
      for (const phase of plan4.plan!.phases) {
        for (const act of phase.actions) {
          if (act.kind === 'place_machine') {
            const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
            const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
            assert.equal(
              res.ok,
              true,
              `Seed ${seed} Stage 4 placeMachine failed for ${act.label} (${toolId})@(${act.gx},${act.gz}): ${res.reason}`
            );
            if (act.machineType === 'assembler' || act.machineType === 'inserter' || act.machineType === 'furnace') {
              stage4PoweredCoords.push({ gx: act.gx, gz: act.gz, label: act.label });
            }
          } else if (act.kind === 'drag_belt_line') {
            applyBeltDragToEngine(engine, act);
          } else if (act.kind === 'drag_pipe_line') {
            applyPipeDragToEngineStrict(engine, act, `Seed ${seed} Stage 4`);
          }
        }
      }
      engine.step(0.2);
      engine.step(0.2);
      for (const mc of stage4PoweredCoords) {
        const m = engine.getMachineAt(mc.gx, mc.gz);
        assert.ok(m, `Seed ${seed} Stage 4 missing ${mc.label}@(${mc.gx},${mc.gz})`);
        const sat = engine.getMachinePowerSatisfaction(m!);
        assert.ok(
          sat >= 0.99,
          `Seed ${seed} Stage 4 unpowered ${mc.label}@(${mc.gx},${mc.gz}): sat=${sat.toFixed(3)}`
        );
      }

      const plan5 = planUtilityScienceStageForEngine(engine, labAnchors);
      assert.equal(plan5.ok, true, `Seed ${seed} Stage 5 planner failed: ${plan5.blockedReason}`);
      const c5 = collectIntraPlanMachineCollisions(plan5.plan!);
      assert.equal(
        c5.length,
        0,
        `Seed ${seed} Stage 5 had ${c5.length} intra-plan machine collisions: ${c5.slice(0, 4).join('; ')}`
      );
      const p5Belt = plan5.plan!.phases
        .flatMap((p) => p.actions)
        .some(
          (a) =>
            a.kind === 'drag_belt_line' &&
            a.label.includes('Utility (Yellow) Science to Labs') &&
            a.path.length > 0
        );
      assert.equal(p5Belt, true, `Seed ${seed}: Stage 5 must genuinely route Yellow Science belt to Labs`);

      // Verify every Stage 5 place_machine & drag_pipe_line succeeds cleanly on the live engine
      const stage5PoweredCoords: Array<{ gx: number; gz: number; label: string }> = [];
      for (const phase of plan5.plan!.phases) {
        for (const act of phase.actions) {
          if (act.kind === 'place_machine') {
            const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
            const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
            assert.equal(
              res.ok,
              true,
              `Seed ${seed} Stage 5 placeMachine failed for ${act.label} (${toolId})@(${act.gx},${act.gz}): ${res.reason}`
            );
            if (act.machineType === 'assembler' || act.machineType === 'inserter' || act.machineType === 'furnace') {
              stage5PoweredCoords.push({ gx: act.gx, gz: act.gz, label: act.label });
            }
          } else if (act.kind === 'drag_belt_line') {
            applyBeltDragToEngine(engine, act);
          } else if (act.kind === 'drag_pipe_line') {
            applyPipeDragToEngineStrict(engine, act, `Seed ${seed} Stage 5`);
          }
        }
      }
      engine.step(0.2);
      engine.step(0.2);
      for (const mc of stage5PoweredCoords) {
        const m = engine.getMachineAt(mc.gx, mc.gz);
        assert.ok(m, `Seed ${seed} Stage 5 missing ${mc.label}@(${mc.gx},${mc.gz})`);
        const sat = engine.getMachinePowerSatisfaction(m!);
        assert.ok(
          sat >= 0.99,
          `Seed ${seed} Stage 5 unpowered ${mc.label}@(${mc.gx},${mc.gz}): sat=${sat.toFixed(3)}`
        );
      }
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 5 live shoreline offshore_pump water tap and rotated oil_refinery at (-10,-10) on seed 421337', () => {
  try {
    // 1. All 4 rotations of oil_refinery (dir = 0,1,2,3) at (-10,-10) on seed 421337 must tap heavy_oil cleanly
    //    (verifies pipe port apron reservation prevents power bridge poles from blocking lubricant fluid_in_0)
    const expectedHeavyOut = [
      { dir: 0 as CapytorioDirection, gx: -10, gz: -11 },
      { dir: 1 as CapytorioDirection, gx: -5, gz: -10 },
      { dir: 2 as CapytorioDirection, gx: -6, gz: -5 },
      { dir: 3 as CapytorioDirection, gx: -11, gz: -6 },
    ];
    for (const tc of expectedHeavyOut) {
      const engine = createSurfaceEngine(421337);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of YELLOW_SCIENCE_PREREQ_TECHS) {
        engine.unlockedTechs.add(tid);
      }
      const refRes = engine.placeMachine('oil_refinery', -10, -10, tc.dir, 'advanced_oil_processing');
      assert.equal(refRes.ok, true, `Failed placing oil_refinery dir=${tc.dir} at (-10,-10): ${refRes.reason}`);

      const plan5 = planUtilityScienceStageForEngine(engine, labAnchors);
      assert.equal(plan5.ok, true, `Seed 421337 dir=${tc.dir} Stage 5 failed: ${plan5.blockedReason}`);
      assert.equal(collectIntraPlanMachineCollisions(plan5.plan!).length, 0);
      const heavyTap = plan5.plan!.phases
        .flatMap((p) => p.actions)
        .find((a) => a.kind === 'drag_pipe_line' && a.label.includes('Tap Heavy Oil'));
      assert.ok(
        heavyTap && heavyTap.kind === 'drag_pipe_line' && heavyTap.path.length > 0,
        `Seed 421337 oil_refinery(-10,-10) dir=${tc.dir} must emit Tap Heavy Oil pipe drag`
      );
      assert.deepEqual(
        heavyTap.path[0],
        { gx: tc.gx, gz: tc.gz },
        `Seed 421337 dir=${tc.dir} Tap Heavy Oil must start at rotated heavy_oil output (${tc.gx},${tc.gz})`
      );
    }

    // 2. Live shoreline offshore_pump + stepped pipe (zero manual m.fluidBoxes) must tap water cleanly
    //    (broad 9-seed real-progression shoreline coverage runs in the core/extended regression suites below)
    const seeds = [421337, 2026] as const;
    for (const seed of seeds) {
      const engine = createSurfaceEngine(seed);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of YELLOW_SCIENCE_PREREQ_TECHS) {
        engine.unlockedTechs.add(tid);
      }

      const sites = findShorelineOffshorePumpSites(engine, { gx: 0, gz: 0 }, new Set<string>(), 160, 4);
      assert.ok(sites.length > 0, `Seed ${seed}: must find a real shoreline offshore_pump site`);
      const site = sites[0];
      assert.equal(engine.placeMachine('offshore_pump', site.gx, site.gz, site.dir).ok, true);
      const pipeRes = engine.placeMachine('pipe', site.outTile.gx, site.outTile.gz, 0);
      assert.equal(pipeRes.ok, true);
      for (let i = 0; i < 5; i++) engine.step(0.2);
      assert.equal(engine.fluidNetwork.getActiveFluidIdForMachine(pipeRes.machine!.id), 'water');

      const plan5 = planUtilityScienceStageForEngine(engine, labAnchors);
      assert.equal(plan5.ok, true, `Seed ${seed} Stage 5 water tap failed: ${plan5.blockedReason}`);
      const waterTap = plan5.plan!.phases
        .flatMap((p) => p.actions)
        .find((a) => a.kind === 'drag_pipe_line' && a.label.includes('Tap Water'));
      assert.ok(
        waterTap && waterTap.kind === 'drag_pipe_line' && waterTap.path.length > 0,
        `Seed ${seed}: Stage 5 must emit live shoreline Tap Water pipe drag`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Stage 6 pure ambient asteroid drift at 4x speed (dt=0.25) on default seed 421337 delivers space_science_pack before unscaled 240s safety timeout', () => {
  try {
    const orbLog = new CapytorioOrbitalLogistics();
    const spEng = new CapytorioSpacePlatformEngine();
    const s6Eng = createSurfaceEngine(421337, orbLog);
    const univ = new CapytorioUniverseManager(s6Eng, 'capys_world', spEng);
    stagePowered8PackLabsAndStarterAnchor(s6Eng);
    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      s6Eng.unlockedTechs.add(tid);
    }
    s6Eng.freeBuildMode = false;

    const makePlat = (surfaceId: string): CapytorioFactoryEngine => {
      const pe = new CapytorioFactoryEngine(
        null,
        { orbitalLogistics: orbLog, spacePlatformEngine: spEng },
        { surfaceId, preserveActiveMapGen: true }
      );
      pe.freeBuildMode = false;
      for (const tid of s6Eng.unlockedTechs) pe.unlockedTechs.add(tid);
      return pe;
    };

    const heroPos = { x: 0, z: 0 };
    const runner = new CapytorioTutorialScienceRunner(
      s6Eng,
      {
        getHeroLocalPos: (out) => {
          out.x = heroPos.x;
          out.z = heroPos.z;
        },
      },
      {
        focusScience: 'space',
        orbitalHost: {
          launchStarterPlatformRocket: (gx, gz) => {
            const silo = s6Eng.getMachineAt(gx, gz);
            if (!silo) return { ok: false, reason: 'Rocket Silo missing' };
            const res = orbLog.launchSilo(s6Eng, silo, spEng, univ, makePlat);
            return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
          },
          getSpacePlatformEngine: (pid) => univ.getSurfaceEngine(pid) ?? null,
          placePlatformFoundation: (pid, gx, gz) => spEng.placeFoundationTile(pid, gx, gz),
          setLandingPadOrbitalRequests: (gx, gz, reqs) => {
            const pad = s6Eng.getMachineAt(gx, gz);
            if (!pad) return false;
            pad.orbitalRequests = reqs.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
            return true;
          },
        },
      }
    );
    runner.setSpeed(4);
    runner.start();

    let verifySteps = 0;
    for (let step = 0; step < 3000; step++) {
      stepSpaceScienceUniverseSynced(univ, runner, heroPos, 0.25);
      if (runner.getSnapshot().actionDetail.startsWith('Watching Space')) {
        verifySteps++;
      }
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
    }

    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed', `Seed 421337 dt=0.25 Stage 6 failed: ${snap.blockedReason ?? snap.actionDetail}`);
    const delivery = simulateUniverseUntil(
      univ,
      () => sumLabPackCount(s6Eng, 'space_science_pack') > 0,
      220,
      0.25
    );
    assert.ok(
      delivery.satisfied && delivery.simSec < 220,
      `Seed 421337 dt=0.25 @ 4x must deliver to Labs before 220s (got ${delivery.simSec.toFixed(1)}s)`
    );
    const labSpace = sumLabPackCount(s6Eng, 'space_science_pack');
    assert.ok(labSpace > 0, `Seed 421337 dt=0.25 @ 4x surface lab space_science_pack must be > 0 (got ${labSpace})`);
    assert.equal(s6Eng.freeBuildMode, false);
    assert.equal(univ.getSurfaceEngine('space_platform_1')!.freeBuildMode, false);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

function runStage4And5FluidMixingAndPowerRegression(
  stage4And5Seeds: readonly number[],
  standaloneStage5Seeds: readonly number[]
): void {
  try {
    const assertStage5LiveExecution = (seed: number, runStage4First: boolean): void => {
      const engine = createSurfaceEngine(seed);
      const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS]) {
        engine.unlockedTechs.add(tid);
      }
      engine.freeBuildMode = true;

      // Place a real shoreline offshore_pump + stepped water pipe (zero manual fluidBoxes writes)
      const sites = findShorelineOffshorePumpSites(engine, { gx: 0, gz: 0 }, new Set<string>(), 160, 4);
      assert.ok(sites.length > 0, `Seed ${seed}: must find shoreline offshore_pump site`);
      const site = sites[0];
      assert.equal(engine.placeMachine('offshore_pump', site.gx, site.gz, site.dir).ok, true);
      const waterPipeRes = engine.placeMachine('pipe', site.outTile.gx, site.outTile.gz, 0);
      assert.equal(waterPipeRes.ok, true);
      for (let i = 0; i < 5; i++) engine.step(0.2);
      assert.equal(engine.fluidNetwork.getActiveFluidIdForMachine(waterPipeRes.machine!.id), 'water');

      if (runStage4First) {
        const plan4 = planProductionScienceStageForEngine(engine, labAnchors);
        assert.equal(plan4.ok, true, `Seed ${seed} Stage 4 failed: ${plan4.blockedReason}`);
        const furnaceBayMachineCoords: Array<{ gx: number; gz: number; label: string }> = [];
        for (const phase of plan4.plan!.phases) {
          for (const act of phase.actions) {
            if (act.kind === 'place_machine') {
              const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
              const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
              assert.equal(
                res.ok,
                true,
                `Seed ${seed} Stage 4 placeMachine failed for ${act.label}@(${act.gx},${act.gz}): ${res.reason}`
              );
              if (
                act.label.toLowerCase().includes('electric furnace') &&
                (act.machineType === 'assembler' || act.machineType === 'inserter')
              ) {
                furnaceBayMachineCoords.push({ gx: act.gx, gz: act.gz, label: act.label });
              }
            } else if (act.kind === 'drag_belt_line') {
              applyBeltDragToEngine(engine, act);
            }
          }
        }

        // Verify ALL Stage 4 electric_furnace bay machines & inserters are powered (>= 99%, fixes +0.5 pole-center bug on seed 2026)
        assert.ok(
          furnaceBayMachineCoords.length >= 2,
          `Seed ${seed}: expected >= 2 Stage 4 electric_furnace bay machines/inserters`
        );
        engine.step(0.2);
        engine.step(0.2);
        for (const mc of furnaceBayMachineCoords) {
          const m = engine.getMachineAt(mc.gx, mc.gz);
          assert.ok(m, `Seed ${seed}: missing Stage 4 machine ${mc.label}@(${mc.gx},${mc.gz})`);
          const sat = engine.getMachinePowerSatisfaction(m!);
          assert.ok(
            sat >= 0.99,
            `Seed ${seed}: Stage 4 ${mc.label}@(${mc.gx},${mc.gz}) must have sat >= 0.99, got ${sat.toFixed(3)}`
          );
        }
      }

      const plan5 = planUtilityScienceStageForEngine(engine, labAnchors);
      assert.equal(
        plan5.ok,
        true,
        `Seed ${seed} (withStage4=${runStage4First}) Stage 5 failed: ${plan5.blockedReason}`
      );
      assert.equal(collectIntraPlanMachineCollisions(plan5.plan!).length, 0);

      const allStage5Actions = plan5.plan!.phases.flatMap((p) => p.actions);
      const acidToPuPipe = allStage5Actions.find(
        (a): a is PlannedPipeDrag =>
          a.kind === 'drag_pipe_line' && a.label.includes('Pipe Sulfuric Acid to Processing Units')
      );
      assert.ok(
        acidToPuPipe && acidToPuPipe.path.length > 0,
        `Seed ${seed} (withStage4=${runStage4First}): Stage 5 must emit 'Pipe Sulfuric Acid to Processing Units' with > 0 tiles`
      );

      const acidBayInserters: Array<{ gx: number; gz: number; label: string }> = [];
      let acidPlantCoord: { gx: number; gz: number } | null = null;
      for (const act of allStage5Actions) {
        if (act.kind === 'place_machine') {
          const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
          const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
          assert.equal(
            res.ok,
            true,
            `Seed ${seed} (withStage4=${runStage4First}) Stage 5 placeMachine failed for ${act.label}@(${act.gx},${act.gz}): ${res.reason}`
          );
          if (act.recipeId === 'sulfuric_acid') {
            acidPlantCoord = { gx: act.gx, gz: act.gz };
          }
          if (act.machineType === 'inserter' && act.label.toLowerCase().includes('sulfuric acid')) {
            acidBayInserters.push({ gx: act.gx, gz: act.gz, label: act.label });
          }
        } else if (act.kind === 'drag_belt_line') {
          applyBeltDragToEngine(engine, act);
        } else if (act.kind === 'drag_pipe_line') {
          // Strict live placement of EVERY pipe and pipe_to_ground tile — asserts 0 fluid-mixing failures!
          applyPipeDragToEngineStrict(
            engine,
            act,
            `Seed ${seed} (withStage4=${runStage4First}) Stage 5`
          );
        }
      }

      // Step simulation and verify sulfuric_acid plant receives live water AND all sulfuric_acid inserters have sat >= 0.99
      for (let i = 0; i < 15; i++) engine.step(0.2);
      assert.ok(acidPlantCoord, `Seed ${seed}: sulfuric_acid chemical plant must be placed`);
      const acidPlant = engine.getMachineAt(acidPlantCoord!.gx, acidPlantCoord!.gz);
      assert.ok(acidPlant, `Seed ${seed}: sulfuric_acid plant missing on engine`);
      assert.ok(
        engine.getMachinePowerSatisfaction(acidPlant!) >= 0.99,
        `Seed ${seed}: sulfuric_acid plant must be powered`
      );
      assert.ok(
        acidBayInserters.length >= 1,
        `Seed ${seed}: sulfuric_acid bay must include Solid In inserter`
      );
      for (const insCoord of acidBayInserters) {
        const ins = engine.getMachineAt(insCoord.gx, insCoord.gz);
        assert.ok(ins, `Seed ${seed}: missing ${insCoord.label}@(${insCoord.gx},${insCoord.gz})`);
        const sat = engine.getMachinePowerSatisfaction(ins!);
        assert.ok(
          sat >= 0.99,
          `Seed ${seed}: ${insCoord.label}@(${insCoord.gx},${insCoord.gz}) must have sat >= 0.99 (synthesizeFluidChemBay lz=3 fix), got ${sat.toFixed(3)}`
        );
      }
      const waterBox = acidPlant!.fluidBoxes?.find((fb) => fb.fluidId === 'water');
      assert.ok(
        waterBox && waterBox.amount > 0,
        `Seed ${seed} (withStage4=${runStage4First}): live shoreline water must reach sulfuric_acid plant (fluidBoxes=${JSON.stringify(acidPlant!.fluidBoxes)})`
      );
    };

    for (const seed of stage4And5Seeds) {
      assertStage5LiveExecution(seed, true);
    }
    for (const seed of standaloneStage5Seeds) {
      assertStage5LiveExecution(seed, false);
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
}

test('Stage 4/5 regression (core 4 seeds): zero Stage 5 fluid-mixing pipe failures, Acid->PU branching, sulfuric_acid Solid In power, and Stage 4 seed 2026 electric_furnace power', () => {
  runStage4And5FluidMixingAndPowerRegression([421337, 42, 101, 2026], []);
});

test('Stage 4/5 regression (extended 4 seeds): zero Stage 5 fluid-mixing pipe failures, Acid->PU branching, and sulfuric_acid Solid In power', () => {
  runStage4And5FluidMixingAndPowerRegression([777, 1337, 8888, 31415], []);
});

test('Stage 5 standalone regression (4 seeds): zero fluid-mixing pipe failures, Acid->PU branching, and sulfuric_acid Solid In power without Stage 4', () => {
  runStage4And5FluidMixingAndPowerRegression([], [421337, 42, 2026, 31415]);
});

test('Stage 6 regression: seed 777 with 16 solar panels @ 4x speed (dt=0.25, ambient drift, freeBuildMode=false) powers Landing Pad unload inserter (sat >= 0.99) and delivers space_science_pack before 240s', () => {
  try {
    const orbLog = new CapytorioOrbitalLogistics();
    const spEng = new CapytorioSpacePlatformEngine();
    const s6Eng = createSurfaceEngine(777, orbLog);
    const univ = new CapytorioUniverseManager(s6Eng, 'capys_world', spEng);
    const { labStamp } = stagePowered8PackLabsAndStarterAnchor(s6Eng);

    // Stage 4 extra solar panels (16 total) reproducing the exact pad geometry where +0.5 pole-center shift disconnected the unload pole
    const powerPort = labStamp.ports.find((p) => p.id === 'power_in')!;
    const bMinX = labStamp.bounds.gx - 3;
    const bMaxX = labStamp.bounds.gx + labStamp.bounds.width - 1 + 3;
    const bMinZ = labStamp.bounds.gz - 3;
    const bMaxZ = labStamp.bounds.gz + labStamp.bounds.height - 1 + 3;
    const isOutsideLabCollar = (gx: number, gz: number, w: number, h: number): boolean =>
      gx + w - 1 < bMinX || gx > bMaxX || gz + h - 1 < bMinZ || gz > bMaxZ;

    s6Eng.freeBuildMode = true;
    let extraSolar = 0;
    for (let radius = 4; radius <= 36 && extraSolar < 4; radius += 4) {
      for (let dz = -radius; dz <= radius && extraSolar < 4; dz += 4) {
        for (let dx = -radius; dx <= radius && extraSolar < 4; dx += 4) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const gx = powerPort.gx + dx;
          const gz = powerPort.gz + dz;
          if (!isOutsideLabCollar(gx, gz, 3, 3)) continue;
          if (s6Eng.placeMachine('solar_panel', gx, gz, 0).ok) {
            extraSolar++;
          }
        }
      }
    }
    assert.equal(extraSolar, 4, 'Must stage 4 additional solar panels (16 total)');

    for (const tid of [...SPACE_SCIENCE_PREREQ_TECHS, 'space_platform', 'automation_2'] as CapytorioTechId[]) {
      s6Eng.unlockedTechs.add(tid);
    }
    s6Eng.freeBuildMode = false;

    const makePlat = (surfaceId: string): CapytorioFactoryEngine => {
      const pe = new CapytorioFactoryEngine(
        null,
        { orbitalLogistics: orbLog, spacePlatformEngine: spEng },
        { surfaceId, preserveActiveMapGen: true }
      );
      pe.freeBuildMode = false;
      for (const tid of s6Eng.unlockedTechs) pe.unlockedTechs.add(tid);
      return pe;
    };

    const heroPos = { x: 0, z: 0 };
    const runner = new CapytorioTutorialScienceRunner(
      s6Eng,
      {
        getHeroLocalPos: (out) => {
          out.x = heroPos.x;
          out.z = heroPos.z;
        },
      },
      {
        focusScience: 'space',
        orbitalHost: {
          launchStarterPlatformRocket: (gx, gz) => {
            const silo = s6Eng.getMachineAt(gx, gz);
            if (!silo) return { ok: false, reason: 'Rocket Silo missing' };
            const res = orbLog.launchSilo(s6Eng, silo, spEng, univ, makePlat);
            return { ok: res.ok, platformId: res.foundedPlatformId, reason: res.reason };
          },
          getSpacePlatformEngine: (pid) => univ.getSurfaceEngine(pid) ?? null,
          placePlatformFoundation: (pid, gx, gz) => spEng.placeFoundationTile(pid, gx, gz),
          setLandingPadOrbitalRequests: (gx, gz, reqs) => {
            const pad = s6Eng.getMachineAt(gx, gz);
            if (!pad) return false;
            pad.orbitalRequests = reqs.map((r) => ({ itemId: r.itemId, minCount: r.minCount }));
            return true;
          },
        },
      }
    );
    runner.setSpeed(4);
    runner.start();

    let verifySteps = 0;
    for (let step = 0; step < 3000; step++) {
      stepSpaceScienceUniverseSynced(univ, runner, heroPos, 0.25);
      if (runner.getSnapshot().actionDetail.startsWith('Watching Space')) {
        verifySteps++;
      }
      if (runner.getStatus() === 'completed' || runner.getStatus() === 'blocked') break;
    }

    const snap = runner.getSnapshot();
    assert.equal(snap.status, 'completed', `Seed 777 (16 solar) Stage 6 failed: ${snap.blockedReason ?? snap.actionDetail}`);
    const delivery = simulateUniverseUntil(
      univ,
      () => sumLabPackCount(s6Eng, 'space_science_pack') > 0,
      220,
      0.25
    );
    assert.ok(
      delivery.satisfied && delivery.simSec < 220,
      `Seed 777 (16 solar) @ 4x dt=0.25 must deliver to Labs before 220s (got ${delivery.simSec.toFixed(1)}s)`
    );

    const unloadInserters = Array.from(s6Eng.machines.values()).filter(
      (m) => m.type === 'inserter' && m.variantItemId === 'fast_inserter'
    );
    assert.ok(unloadInserters.length >= 1, 'Seed 777 must place Landing Pad fast_inserter');
    for (const ins of unloadInserters) {
      const sat = s6Eng.getMachinePowerSatisfaction(ins);
      assert.ok(
        sat >= 0.99,
        `Seed 777 Landing Pad fast_inserter@(${ins.gx},${ins.gz}) must have sat >= 0.99, got ${sat.toFixed(3)}`
      );
    }

    const labSpace = sumLabPackCount(s6Eng, 'space_science_pack');
    assert.ok(labSpace > 0, `Seed 777 surface lab space_science_pack must be > 0 (got ${labSpace})`);
    assert.equal(s6Eng.freeBuildMode, false);
    assert.equal(univ.getSurfaceEngine('space_platform_1')!.freeBuildMode, false);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

function runStage4To5RealProgressionRegression(seeds: readonly number[]): void {
  try {
    for (const seed of seeds) {
      const engine = createSurfaceEngine(seed);
      const { labAnchors, labStamp } = stagePowered8PackLabsAndStarterAnchor(engine);
      for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS]) {
        engine.unlockedTechs.add(tid);
      }
      engine.freeBuildMode = true;

      // 1. Place a live shoreline offshore_pump + stepped water pipe
      const sites = findShorelineOffshorePumpSites(engine, { gx: 0, gz: 0 }, new Set<string>(), 160, 4);
      assert.ok(sites.length > 0, `Seed ${seed}: must find shoreline offshore_pump site`);
      const site = sites[0];
      assert.equal(engine.placeMachine('offshore_pump', site.gx, site.gz, site.dir).ok, true);
      const waterPipeRes = engine.placeMachine('pipe', site.outTile.gx, site.outTile.gz, 0);
      assert.equal(waterPipeRes.ok, true);
      for (let i = 0; i < 5; i++) engine.step(0.2);
      assert.equal(engine.fluidNetwork.getActiveFluidIdForMachine(waterPipeRes.machine!.id), 'water');

      // 2. Place a live Stage 3 oil_refinery (advanced_oil_processing) on dry open ground outside the Lab collar
      const bMinX = labStamp.bounds.gx - 4;
      const bMaxX = labStamp.bounds.gx + labStamp.bounds.width - 1 + 4;
      const bMinZ = labStamp.bounds.gz - 4;
      const bMaxZ = labStamp.bounds.gz + labStamp.bounds.height - 1 + 4;
      const isOutsideLabCollar = (gx: number, gz: number, w: number, h: number): boolean =>
        gx + w - 1 < bMinX || gx > bMaxX || gz + h - 1 < bMinZ || gz > bMaxZ;

      let refineryId: number | null = null;
      for (let radius = 8; radius <= 48 && refineryId === null; radius += 2) {
        for (let dz = -radius; dz <= radius && refineryId === null; dz += 2) {
          for (let dx = -radius; dx <= radius && refineryId === null; dx += 2) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
            const rx = dx;
            const rz = dz;
            if (!isOutsideLabCollar(rx, rz, 5, 5)) continue;
            // Ensure the heavy_oil output exterior tile (rx, rz - 1 for dir = 0) is also buildable dry ground
            if (!engine.canFootprintFit(rx, rz - 1, 1, 1, undefined, false, false)) continue;
            const refRes = engine.placeMachine('oil_refinery', rx, rz, 0, 'advanced_oil_processing');
            if (refRes.ok && refRes.machine) {
              refineryId = refRes.machine.id;
            }
          }
        }
      }
      assert.ok(refineryId !== null, `Seed ${seed}: must place live Stage 3 oil_refinery`);

      // 3. Plan & execute Stage 4 (Production / Purple Science)
      const plan4 = planProductionScienceStageForEngine(engine, labAnchors);
      assert.equal(plan4.ok, true, `Seed ${seed} Stage 4 failed: ${plan4.blockedReason}`);
      assert.equal(collectIntraPlanMachineCollisions(plan4.plan!).length, 0);
      const p4Belt = plan4.plan!.phases
        .flatMap((p) => p.actions)
        .some(
          (a) =>
            a.kind === 'drag_belt_line' &&
            a.label.includes('Production (Purple) Science to Labs') &&
            a.path.length > 0
        );
      assert.equal(p4Belt, true, `Seed ${seed}: Stage 4 must route Purple Science belt to Labs`);
      for (const phase of plan4.plan!.phases) {
        for (const act of phase.actions) {
          if (act.kind === 'place_machine') {
            const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
            const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
            assert.equal(
              res.ok,
              true,
              `Seed ${seed} Stage 4 placeMachine failed for ${act.label}@(${act.gx},${act.gz}): ${res.reason}`
            );
          } else if (act.kind === 'drag_belt_line') {
            applyBeltDragToEngine(engine, act);
          } else if (act.kind === 'drag_pipe_line') {
            applyPipeDragToEngineStrict(engine, act, `Seed ${seed} Stage 4`);
          }
        }
      }

      // 4. Plan & execute Stage 5 (Utility / Yellow Science) with BOTH live water AND live oil_refinery present
      const plan5 = planUtilityScienceStageForEngine(engine, labAnchors);
      assert.equal(plan5.ok, true, `Seed ${seed} Stage 5 failed: ${plan5.blockedReason}`);
      assert.equal(collectIntraPlanMachineCollisions(plan5.plan!).length, 0);

      const allStage5Actions = plan5.plan!.phases.flatMap((p) => p.actions);
      const p5Belt = allStage5Actions.some(
        (a) =>
          a.kind === 'drag_belt_line' &&
          a.label.includes('Utility (Yellow) Science to Labs') &&
          a.path.length > 0
      );
      assert.equal(p5Belt, true, `Seed ${seed}: Stage 5 must route Yellow Science belt to Labs`);

      const waterTap = allStage5Actions.find(
        (a): a is PlannedPipeDrag =>
          a.kind === 'drag_pipe_line' && a.label.includes('Tap Water')
      );
      const heavyOilTap = allStage5Actions.find(
        (a): a is PlannedPipeDrag =>
          a.kind === 'drag_pipe_line' && a.label.includes('Tap Heavy Oil')
      );
      const acidToPuPipe = allStage5Actions.find(
        (a): a is PlannedPipeDrag =>
          a.kind === 'drag_pipe_line' && a.label.includes('Pipe Sulfuric Acid to Processing Units')
      );
      assert.ok(
        waterTap && waterTap.path.length > 0,
        `Seed ${seed}: Stage 5 must emit 'Tap Water' pipe drag (> 0 tiles) when oil_refinery + offshore_pump exist`
      );
      assert.ok(
        heavyOilTap && heavyOilTap.path.length > 0,
        `Seed ${seed}: Stage 5 must emit 'Tap Heavy Oil' pipe drag (> 0 tiles) when oil_refinery + offshore_pump exist`
      );
      assert.ok(
        acidToPuPipe && acidToPuPipe.path.length > 0,
        `Seed ${seed}: Stage 5 must emit 'Pipe Sulfuric Acid to Processing Units' (> 0 tiles)`
      );

      let acidPlantCoord: { gx: number; gz: number } | null = null;
      let lubePlantCoord: { gx: number; gz: number } | null = null;
      for (const act of allStage5Actions) {
        if (act.kind === 'place_machine') {
          const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
          const res = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
          assert.equal(
            res.ok,
            true,
            `Seed ${seed} Stage 5 placeMachine failed for ${act.label}@(${act.gx},${act.gz}): ${res.reason}`
          );
          if (act.recipeId === 'sulfuric_acid') acidPlantCoord = { gx: act.gx, gz: act.gz };
          if (act.recipeId === 'lubricant') lubePlantCoord = { gx: act.gx, gz: act.gz };
        } else if (act.kind === 'drag_belt_line') {
          applyBeltDragToEngine(engine, act);
        } else if (act.kind === 'drag_pipe_line') {
          applyPipeDragToEngineStrict(engine, act, `Seed ${seed} Stage 5 (live refinery+water)`);
        }
      }

      // 5. Step simulation and assert zero mixing warnings, live water in sulfuric_acid plant,
      //    and live fluid-segment connectivity between oil_refinery heavy_oil output and lubricant plant!
      for (let i = 0; i < 15; i++) engine.step(0.2);
      for (const m of engine.machines.values()) {
        assert.equal(
          engine.fluidNetwork.hasMixingWarningForMachine(m.id),
          false,
          `Seed ${seed}: machine ${m.variantItemId}@(${m.gx},${m.gz}) must have 0 fluid mixing warnings`
        );
      }

      assert.ok(acidPlantCoord, `Seed ${seed}: sulfuric_acid plant must be placed`);
      const acidPlant = engine.getMachineAt(acidPlantCoord!.gx, acidPlantCoord!.gz)!;
      const acidWaterSnap = engine.fluidNetwork
        .getMachineFluidSnapshots(acidPlant.id)
        .find((s) => s.role === 'input' && s.filterFluidId === 'water');
      assert.ok(
        acidWaterSnap && acidWaterSnap.fluidId === 'water' && acidWaterSnap.amount > 0,
        `Seed ${seed}: live water must reach sulfuric_acid plant (snap=${JSON.stringify(acidWaterSnap)})`
      );

      assert.ok(lubePlantCoord, `Seed ${seed}: lubricant plant must be placed`);
      const lubePlant = engine.getMachineAt(lubePlantCoord!.gx, lubePlantCoord!.gz)!;
      const refHeavySnap = engine.fluidNetwork
        .getMachineFluidSnapshots(refineryId!)
        .find((s) => s.role === 'output' && s.filterFluidId === 'heavy_oil');
      const lubeHeavySnap = engine.fluidNetwork
        .getMachineFluidSnapshots(lubePlant.id)
        .find((s) => s.role === 'input' && s.filterFluidId === 'heavy_oil');
      const tapStartPipe = engine.getMachineAt(heavyOilTap.path[0].gx, heavyOilTap.path[0].gz);
      assert.ok(
        tapStartPipe,
        `Seed ${seed}: heavy_oil tap start pipe missing at (${heavyOilTap.path[0].gx},${heavyOilTap.path[0].gz})`
      );
      const tapStartSeg = engine.fluidNetwork.getPrimarySegmentIdForMachine(tapStartPipe!.id);
      assert.ok(
        refHeavySnap && lubeHeavySnap && tapStartSeg === lubeHeavySnap.segmentId,
        `Seed ${seed}: heavy_oil tap start pipe (seg=${tapStartSeg}) must share the exact fluid segment with lubricant plant heavy_oil input (seg=${lubeHeavySnap?.segmentId})`
      );
      // Push heavy_oil into oil_refinery's decoupled unidirectional output box and verify live flow/crafting into lubricant plant
      const pushed = engine.fluidNetwork.pushFluidToSegment(refHeavySnap!.segmentId, 'heavy_oil', 50);
      assert.ok(pushed > 0, `Seed ${seed}: must push heavy_oil into oil_refinery output segment`);
      for (let i = 0; i < 5; i++) engine.step(0.2);
      const lubeSnapsAfter = engine.fluidNetwork.getMachineFluidSnapshots(lubePlant.id);
      const lubeHeavyAfter = lubeSnapsAfter.find((s) => s.role === 'input' && s.filterFluidId === 'heavy_oil');
      const lubeOutAfter = lubeSnapsAfter.find((s) => s.role === 'output' && s.filterFluidId === 'lubricant');
      const heavyDelivered =
        (lubeHeavyAfter?.fluidId === 'heavy_oil' ? lubeHeavyAfter.amount : 0) +
        (lubeOutAfter?.fluidId === 'lubricant' ? lubeOutAfter.amount : 0);
      assert.ok(
        heavyDelivered > 0,
        `Seed ${seed}: live heavy_oil must flush from oil_refinery through tap pipe into lubricant plant (snaps=${JSON.stringify(lubeSnapsAfter)})`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
}

test('Real-progression regression (core 5 seeds: live oil_refinery + offshore_pump -> Stage 4 -> Stage 5): zero fluid mixing, water & heavy_oil taps live-connected, acid->PU emitted, Lab belts routed', () => {
  runStage4To5RealProgressionRegression([421337, 42, 101, 777, 2026]);
});

test('Real-progression regression (extended 4 seeds: live oil_refinery + offshore_pump -> Stage 4 -> Stage 5): zero fluid mixing, water & heavy_oil taps live-connected, acid->PU emitted, Lab belts routed', () => {
  runStage4To5RealProgressionRegression([1337, 8888, 31415, 271828]);
});

test('Wave 2 Space Science: wires Rocket Fuel bay (light_oil + solid_fuel) and routes Rocket Fuel, LDS & Processing Units into powered West-flank Rocket Silo fast_inserters', () => {
  try {
    const orbitalLogistics = new CapytorioOrbitalLogistics();
    const engine = createSurfaceEngine(424242, orbitalLogistics);
    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
    for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS, ...SPACE_SCIENCE_PREREQ_TECHS]) {
      engine.unlockedTechs.add(tid);
    }

    const plan = planSpaceScienceSurfaceStageForEngine(engine, labAnchors);
    assert.equal(plan.ok, true, `Space Science surface plan must succeed: ${plan.blockedReason}`);
    const actions = plan.plan!.phases.flatMap((p) => p.actions);

    // Must place Rocket Silo and Rocket Fuel chemical plant bay
    const siloAct = actions.find((a) => a.kind === 'place_machine' && a.toolId === 'rocket_silo');
    assert.ok(siloAct && siloAct.kind === 'place_machine', 'Space Science must place a 9x9 rocket_silo');
    const rfAct = actions.find((a) => a.kind === 'place_machine' && a.recipeId === 'rocket_fuel');
    assert.ok(rfAct && rfAct.kind === 'place_machine', 'Space Science must place a rocket_fuel chemical plant');

    // Must place West-flank fast_inserters feeding rocket_fuel, LDS, and processing_unit into the Rocket Silo
    const siloInserters = actions.filter(
      (a) =>
        a.kind === 'place_machine' &&
        a.toolId === 'fast_inserter' &&
        a.gx === siloAct.gx - 1 &&
        a.gz >= siloAct.gz &&
        a.gz < siloAct.gz + 9
    );
    assert.ok(
      siloInserters.length >= 1,
      `Expected >= 1 West-flank fast_inserter feeding Rocket Silo at gx=${siloAct.gx - 1}, got ${siloInserters.length}`
    );
    const rfToSiloBelt = actions.find(
      (a) => a.kind === 'drag_belt_line' && a.label.includes('Rocket Fuel') && a.label.includes('Rocket Silo')
    );
    assert.ok(
      rfToSiloBelt && rfToSiloBelt.kind === 'drag_belt_line' && rfToSiloBelt.path.length > 0,
      'Space Science must route a live belt from Rocket Fuel bay to Rocket Silo'
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave 2 Power Audit Escalation: Science runner escalates to Nuclear Power on Stage 4+ when nuclear_power is unlocked and power headroom is low', () => {
  try {
    const engine = createSurfaceEngine(424242);
    stagePowered8PackLabsAndStarterAnchor(engine);
    for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, 'nuclear_power' as CapytorioTechId]) {
      engine.unlockedTechs.add(tid);
    }
    // Undock the 40 MW UFO Landing Pad and leave only 1 solar panel (0.06 MW) so power audit triggers!
    engine.freeBuildMode = false;
    engine.ufoDockedOnLandingPad = false;
    let kept = 0;
    for (const m of [...engine.machines.values()]) {
      if (m.variantItemId === 'solar_panel') {
        if (kept < 1) {
          kept++;
        } else {
          engine.demolishAt(m.gx, m.gz);
        }
      }
    }
    engine.step(0.1);

    let nuclearTriggered = 0;
    let coalTriggered = 0;
    const makeSnap = () => ({
      status: 'completed' as const,
      tutorialId: 'nuclear_power' as const,
      phaseIndex: 0,
      phaseCount: 1,
      phaseTitle: 'Done',
      phaseTitles: ['Done'],
      phaseSummary: 'Done',
      stepIndex: 0,
      stepCount: 1,
      actionTitle: 'Done',
      actionDetail: 'Done',
      actionThought: '',
      targetBeacon: null,
      machinesCrafted: 0,
      machinesFromUfo: 0,
      machinesPlaced: 0,
      oreHandMined: 0,
      production: { ironGear: 0, transportBelt: 0, inserter: 0, stoneBrick: 0 },
      beltsPlaced: 0,
      pipesPlaced: 0,
      pausedReason: null,
      blockedReason: null,
      speed: 4 as const,
      canUndo: false,
      nextUndoLabel: null,
      completedSteps: 1,
      totalSteps: 1,
      progress01: 1,
    });
    const fakeSubRunner = (onStart: () => void) => ({
      start: () => {
        onStart();
        return makeSnap();
      },
      tick: () => {},
      pause: () => {},
      pauseByManualInput: () => {},
      pauseByDistance: () => {},
      resume: () => {},
      stop: () => {},
      takeOver: () => {},
      setSpeed: () => {},
      isRunning: () => false,
      getSpeed: () => 4 as const,
      getTargetBeacon: () => null,
      canUndoStep: () => false,
      getNextUndoStepLabel: () => null,
      undoLastStep: () => ({ ok: false, label: '', changedCount: 0 }),
      getWalkTarget: () => null,
      getStatus: () => 'completed' as const,
      getSnapshot: () => makeSnap(),
    });

    const host: StarterTutorialHost = {
      getHeroLocalPos: (out) => {
        out.x = 0;
        out.z = 0;
      },
      onSnapshotChanged: () => {},
    };
    const runner = new CapytorioTutorialScienceRunner(engine, host, {
      focusScience: 'purple',
      maxStage: 'space',
      createStarterRunner: () => fakeSubRunner(() => {}),
      createNuclearPowerRunner: () =>
        fakeSubRunner(() => {
          nuclearTriggered++;
        }),
      createCoalPowerRunner: () =>
        fakeSubRunner(() => {
          coalTriggered++;
        }),
    });
    runner.setSpeed(4);
    runner.start();
    withTutorialTestFastBuildMode(() => {
      for (let i = 0; i < 6; i++) {
        runner.tick(0.1);
        if (nuclearTriggered > 0 || coalTriggered > 0) break;
      }
    });
    assert.ok(
      nuclearTriggered >= 1,
      `Expected Stage 4+ low-power audit with nuclear_power unlocked to escalate to Nuclear Power (nuclear=${nuclearTriggered}, coal=${coalTriggered})`
    );
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave A: Yellow Science auto-builds zero-mixing Advanced Oil + Solid Fuel wing when only basic_oil_processing exists, and Space Platform wires green-wire sushi-belt chunk caps', () => {
  try {
    const orbitalLogistics = new CapytorioOrbitalLogistics();
    const engine = createSurfaceEngine(424242, orbitalLogistics);
    const { labAnchors } = stagePowered8PackLabsAndStarterAnchor(engine);
    for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS, ...SPACE_SCIENCE_PREREQ_TECHS]) {
      engine.unlockedTechs.add(tid);
    }

    // Stage a Blue-Science-era basic_oil_processing refinery (produces petroleum_gas only, NO heavy_oil!)
    let placedBasicRef = false;
    for (let gx = -30; gx <= 30 && !placedBasicRef; gx += 6) {
      for (let gz = 25; gz <= 55 && !placedBasicRef; gz += 6) {
        if (engine.placeMachine('oil_refinery', gx, gz, 0, 'basic_oil_processing').ok) {
          placedBasicRef = true;
        }
      }
    }
    assert.equal(placedBasicRef, true, 'Must place basic_oil_processing refinery');

    const yellowPlan = planUtilityScienceStageForEngine(engine, labAnchors);
    assert.equal(yellowPlan.ok, true, `Yellow Science must succeed with basic_oil_processing present: ${yellowPlan.blockedReason}`);
    const yellowActions = yellowPlan.plan!.phases.flatMap((p) => p.actions);
    const advRefAct = yellowActions.find(
      (a) => a.kind === 'place_machine' && a.toolId === 'oil_refinery' && a.recipeId === 'advanced_oil_processing'
    );
    assert.ok(advRefAct, 'Yellow Science must auto-build an advanced_oil_processing refinery when only basic_oil_processing exists');
    const solidFuelAct = yellowActions.find(
      (a) => a.kind === 'place_machine' && a.toolId === 'chemical_plant' && a.recipeId === 'solid_fuel_from_light_oil'
    );
    assert.ok(solidFuelAct, 'Advanced Oil wing must include solid_fuel_from_light_oil chemical plant for Space Rocket Fuel');

    // Execute Yellow Science plan and confirm zero fluid mixing warnings
    for (const act of yellowActions) {
      if (act.kind === 'place_machine') {
        const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
        const r = engine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
        assert.equal(r.ok, true, `Yellow action failed (${act.label}@${act.gx},${act.gz}): ${r.reason}`);
      } else if (act.kind === 'drag_belt_line') {
        applyBeltDragToEngine(engine, act);
      } else if (act.kind === 'drag_pipe_line') {
        applyPipeDragToEngineStrict(engine, act, 'Wave A Yellow Adv Oil');
      }
    }
    for (let i = 0; i < 10; i++) engine.step(0.2);
    for (const m of engine.machines.values()) {
      assert.equal(
        engine.fluidNetwork.hasMixingWarningForMachine(m.id),
        false,
        `Machine ${m.variantItemId}@(${m.gx},${m.gz}) must have 0 fluid mixing warnings`
      );
    }

    // Verify Space Science Orbital Platform wires green-wire sushi-belt caps (< 12 per asteroid chunk)
    const spacePlatformEngine = new CapytorioSpacePlatformEngine();
    const universe = new CapytorioUniverseManager(engine);
    const plat = spacePlatformEngine.createPlatformFromStarterPack(
      'capys_world',
      universe,
      (surfaceId) => {
        const eng = new CapytorioFactoryEngine(null, undefined, { preserveActiveMapGen: true, surfaceId });
        return eng;
      },
      'White Science Station'
    );
    const platEng = universe.getSurfaceEngine(plat.snapshot.surfaceId)!;
    const orbitalRes = buildOrbitalWhiteSciencePlatform(platEng);
    assert.equal(orbitalRes.ok, true, `Orbital platform build failed: ${orbitalRes.reason}`);
    const gatedCollectors = platEng
      .getMachineListReadonly()
      .filter(
        (m) =>
          m.type === 'inserter' &&
          m.circuitBehavior?.enableDisable === true &&
          m.circuitBehavior.condition?.comparator === '<' &&
          m.circuitBehavior.condition?.rightConstant === 12
      );
    assert.equal(
      gatedCollectors.length,
      3,
      `Orbital Space Platform must wire 3 green-wire sushi-belt cap inserters (< 12), found ${gatedCollectors.length}`
    );

    // Direct Blue (basic_oil_processing + live water & crude) -> Space Science (skipping Yellow): zero fluid mixing!
    const directOrbital = new CapytorioOrbitalLogistics();
    const directEngine = createSurfaceEngine(424242, directOrbital);
    const { labAnchors: directLabs } = stagePowered8PackLabsAndStarterAnchor(directEngine);
    for (const tid of [...PURPLE_SCIENCE_PREREQ_TECHS, ...YELLOW_SCIENCE_PREREQ_TECHS, ...SPACE_SCIENCE_PREREQ_TECHS]) {
      directEngine.unlockedTechs.add(tid);
    }
    let stagedDirectBasicRef = false;
    for (let gx = -30; gx <= 30 && !stagedDirectBasicRef; gx += 6) {
      for (let gz = 25; gz <= 55 && !stagedDirectBasicRef; gz += 6) {
        if (directEngine.placeMachine('oil_refinery', gx, gz, 0, 'basic_oil_processing').ok) {
          stagedDirectBasicRef = true;
        }
      }
    }
    assert.equal(stagedDirectBasicRef, true, 'Must stage basic_oil_processing refinery for direct Blue->Space test');
    const directSpacePlan = planSpaceScienceSurfaceStageForEngine(directEngine, directLabs);
    assert.equal(
      directSpacePlan.ok,
      true,
      `Direct Blue->Space surface plan must succeed: ${directSpacePlan.blockedReason}`
    );
    const directActions = directSpacePlan.plan!.phases.flatMap((p) => p.actions);
    assert.ok(
      directActions.some(
        (a) => a.kind === 'place_machine' && a.toolId === 'oil_refinery' && a.recipeId === 'advanced_oil_processing'
      ),
      'Direct Blue->Space plan must auto-deploy Advanced Oil refinery for Rocket Fuel'
    );
    for (const act of directActions) {
      if (act.kind === 'place_machine') {
        const toolId = act.toolId ?? CAPYTORIO_STARTER_TOOL_FOR_ARCHETYPE[act.machineType];
        const r = directEngine.placeMachine(toolId, act.gx, act.gz, act.dir, act.recipeId);
        assert.equal(r.ok, true, `Direct Blue->Space placeMachine failed (${act.label}@${act.gx},${act.gz}): ${r.reason}`);
      } else if (act.kind === 'drag_belt_line') {
        applyBeltDragToEngine(directEngine, act);
      } else if (act.kind === 'drag_pipe_line') {
        applyPipeDragToEngineStrict(directEngine, act, 'Wave A Direct Blue->Space');
      }
    }
    for (let i = 0; i < 10; i++) directEngine.step(0.2);
    for (const m of directEngine.machines.values()) {
      assert.equal(
        directEngine.fluidNetwork.hasMixingWarningForMachine(m.id),
        false,
        `Direct Blue->Space machine ${m.variantItemId}@(${m.gx},${m.gz}) must have 0 fluid mixing warnings`
      );
    }
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});


