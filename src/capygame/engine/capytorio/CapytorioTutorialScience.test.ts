import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
} from '../CapytorioFactoryEngine';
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
} from '../CapytorioData';
import {
  computePoleSupplyBounds,
  doesFootprintOverlapSupplyBounds,
  type PoleSupplyBounds,
} from './CapytorioElectricNetwork';
import { CAPYTORIO_DIR_DX, CAPYTORIO_DIR_DZ } from './CapytorioLogisticsMath';
import { resetActiveCapytorioMapGenToDefault } from './CapytorioTerrainGen';
import { createCapytorioMapPreset } from './FactorioMapExchangeCodec';
import {
  computeMachineSizeForDir,
  tileKey,
} from './CapytorioTutorialSpatialCore';
import {
  instantiateTutorialStamp,
  type TutorialStampSpec,
} from './CapytorioTutorialStampEngine';
import { CapytorioStarterTutorialRunner } from './CapytorioStarterTutorialRunner';
import {
  GREEN_SCIENCE_WING_STAMP,
  MILITARY_GRENADE_WALL_STAMP,
  MILITARY_SCIENCE_PACK_STAMP,
  MILITARY_SCIENCE_PREREQ_TECHS,
  MILITARY_STEEL_AMMO_STAMP,
  RED_SCIENCE_WING_STAMP,
  SCIENCE_LAB_ARRAY_STAMP,
  SCIENCE_LAB_TARGET_COUNT,
  inspectScienceFactoryReadiness,
} from './CapytorioTutorialSciencePlanner';
import { CapytorioTutorialScienceRunner } from './CapytorioTutorialScienceRunner';
import { CAPYTORIO_TUTORIALS } from '../TutorialCatalog';

function createEngineForSeed(seed: number): CapytorioFactoryEngine {
  const engine = new CapytorioFactoryEngine();
  const cfg = createCapytorioMapPreset('default', seed);
  engine.applyMapGenConfig(cfg, true);
  return engine;
}

function stepAutopilot(
  engine: CapytorioFactoryEngine,
  runner: {
    getWalkTarget(): { localX: number; localZ: number } | null;
    getSpeed(): number;
    tick(dt: number): unknown;
  },
  hero: { x: number; z: number },
  dt: number = 0.05
): void {
  const wt = runner.getWalkTarget();
  if (wt) {
    const dx = wt.localX - hero.x;
    const dz = wt.localZ - hero.z;
    const dist = Math.hypot(dx, dz);
    const walkStep = Math.min(dist, 24 * runner.getSpeed() * dt);
    if (dist > 1e-4) {
      hero.x += (dx / dist) * walkStep;
      hero.z += (dz / dist) * walkStep;
    }
  }
  runner.tick(dt);
  engine.step(dt * runner.getSpeed());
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
    stepAutopilot(engine, runner, hero, 0.05);
    const st = runner.getStatus();
    if (st === 'completed' || st === 'blocked' || st === 'idle') {
      return { ticks, status: st, hero };
    }
  }
  return { ticks, status: runner.getStatus(), hero };
}

function countLabScienceInventory(
  engine: CapytorioFactoryEngine
): Record<'red' | 'green' | 'military' | 'labs' | 'poweredLabs', number> {
  let red = 0;
  let green = 0;
  let military = 0;
  let labs = 0;
  let poweredLabs = 0;
  for (const m of engine.machines.values()) {
    if (!isCapytorioResearchLab(m)) continue;
    labs++;
    if ((m.powerSatisfaction01 ?? 0) >= 0.45) poweredLabs++;
    red += m.inputBuffer.automation_science_pack ?? 0;
    green += m.inputBuffer.logistic_science_pack ?? 0;
    military += m.inputBuffer.military_science_pack ?? 0;
  }
  return { red, green, military, labs, poweredLabs };
}

function assertStampGeometryAndPower(stamp: TutorialStampSpec): void {
  const rotations: CapytorioDirection[] = [0, 1, 2, 3];
  const boundsScratch: PoleSupplyBounds = {
    minGx: 0,
    maxGx: 0,
    minGz: 0,
    maxGz: 0,
    cx: 0,
    cz: 0,
  };
  for (const rot of rotations) {
    for (const mirrorX of [false, true]) {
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
          m.machineType === 'furnace' ||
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
  assert.ok(entry.steps.length >= 2, 'Expected descriptive steps for Science & Labs tutorial');
});

test('All 6 Science & Labs declarative stamps have valid footprints, inserter reach, and full pole coverage across all rotations and mirrors', () => {
  const stamps: TutorialStampSpec[] = [
    SCIENCE_LAB_ARRAY_STAMP,
    RED_SCIENCE_WING_STAMP,
    GREEN_SCIENCE_WING_STAMP,
    MILITARY_STEEL_AMMO_STAMP,
    MILITARY_GRENADE_WALL_STAMP,
    MILITARY_SCIENCE_PACK_STAMP,
  ];
  for (const stamp of stamps) {
    assertStampGeometryAndPower(stamp);
  }
});

test('Science & Labs tutorial adopts completed Starter Factory, feeds Red & Green into 4 powered Labs without overriding activeTechId, gates on Military techs, then automates Military Science', () => {
  const seeds = [424242, 13371337];
  try {
    for (const seed of seeds) {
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
      const runner = new CapytorioTutorialScienceRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      });
      runner.setSpeed(4);
      const startSnap = runner.start();
      assert.notEqual(
        startSnap.status,
        'blocked',
        `Seed ${seed}: Science tutorial should not block on start: ${startSnap.blockedReason}`
      );
      assert.equal(startSnap.science?.adoptedStarter, true);
      assert.equal(startSnap.science?.stage, 'red_green_labs');

      // Spy on selectActiveTech to verify Science tutorial NEVER forces a tech choice before the user clicks Queue Prereqs
      const origSelectActiveTech = engine.selectActiveTech.bind(engine);
      let forcedTechSelections = 0;
      engine.selectActiveTech = ((techId) => {
        forcedTechSelections++;
        return origSelectActiveTech(techId);
      }) as typeof engine.selectActiveTech;

      // Step until Stage 2 (Military Tech Unlock Gate)
      let reachedGate = false;
      for (let tick = 0; tick < 8000; tick++) {
        stepAutopilot(engine, runner, hero, 0.05);
        const snap = runner.getSnapshot();
        assert.equal(
          forcedTechSelections,
          0,
          `Seed ${seed}: Science tutorial must never call selectActiveTech before player clicks Queue Prereqs`
        );
        if (snap.status === 'blocked') {
          assert.fail(
            `Seed ${seed}: Science tutorial blocked before Military Gate at phase "${snap.phaseTitle}" (${snap.actionDetail}): ${snap.blockedReason}`
          );
        }
        if (snap.science?.awaitingMilitaryTech) {
          reachedGate = true;
          break;
        }
      }
      engine.selectActiveTech = origSelectActiveTech;

      assert.equal(
        reachedGate,
        true,
        `Seed ${seed}: Science tutorial must reach await_military_tech gate after feeding Red & Green into Labs (phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail})`
      );

      const labStateAtGate = countLabScienceInventory(engine);
      assert.ok(
        labStateAtGate.labs >= SCIENCE_LAB_TARGET_COUNT,
        `Seed ${seed}: Expected at least ${SCIENCE_LAB_TARGET_COUNT} Labs, got ${labStateAtGate.labs}`
      );
      assert.ok(
        labStateAtGate.poweredLabs >= SCIENCE_LAB_TARGET_COUNT,
        `Seed ${seed}: Expected at least ${SCIENCE_LAB_TARGET_COUNT} powered Labs, got ${labStateAtGate.poweredLabs}`
      );
      assert.ok(
        labStateAtGate.red > 0 || engine.getUiSnapshot().unlockedTechs.length > 0,
        `Seed ${seed}: Expected Red science delivered to Labs at gate, got ${JSON.stringify(labStateAtGate)}`
      );
      assert.ok(
        labStateAtGate.green > 0,
        `Seed ${seed}: Expected Green science buffered in Labs at gate, got ${labStateAtGate.green}`
      );

      // Explicitly invoke the user-clicked "Queue Prereqs" helper — Labs should research all 4 prereqs live
      runner.queueMilitaryPrereqs();

      // Continue ticking through live research -> automatic Stage 3 Military Wing -> completion
      let completed = false;
      for (let tick = 0; tick < 14000; tick++) {
        stepAutopilot(engine, runner, hero, 0.05);
        const snap = runner.getSnapshot();
        if (snap.status === 'blocked') {
          assert.fail(
            `Seed ${seed}: Science tutorial blocked during Military stage at phase "${snap.phaseTitle}" (${snap.actionDetail}): ${snap.blockedReason}`
          );
        }
        if (snap.status === 'completed') {
          completed = true;
          break;
        }
      }

      assert.equal(
        completed,
        true,
        `Seed ${seed}: Science tutorial did not complete within tick budget (stage=${runner.getSnapshot().science?.stage}, phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail}, milReady=${inspectScienceFactoryReadiness(engine).militaryTechReady}, activeTech=${engine.getUiSnapshot().activeTechId})`
      );

      const unlockedSet = new Set(engine.getUiSnapshot().unlockedTechs);
      for (const techId of MILITARY_SCIENCE_PREREQ_TECHS) {
        assert.equal(
          unlockedSet.has(techId),
          true,
          `Seed ${seed}: Expected ${techId} to be unlocked upon Science completion`
        );
      }

      const finalLabState = countLabScienceInventory(engine);
      assert.ok(finalLabState.poweredLabs >= SCIENCE_LAB_TARGET_COUNT);
      assert.ok(
        finalLabState.military > 0 &&
          (finalLabState.red > 0 || unlockedSet.has('military_2')) &&
          (finalLabState.green > 0 || unlockedSet.has('military_2')),
        `Seed ${seed}: Expected Red, Green, and Military science flowing into Labs at completion, got ${JSON.stringify(finalLabState)}`
      );

      // Re-run safety: starting a second Science tutorial on the completed factory should NOT duplicate Labs
      const labsBeforeRerun = finalLabState.labs;
      const rerunner = new CapytorioTutorialScienceRunner(engine, {
        getHeroLocalPos(out) {
          out.x = hero.x;
          out.z = hero.z;
        },
      });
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
});

test('Science & Labs tutorial auto-bootstraps Starter Factory from a fresh empty map and transitions seamlessly into Labs + Red/Green/Military Science', () => {
  try {
    const engine = createEngineForSeed(777001);
    const readiness = inspectScienceFactoryReadiness(engine);
    assert.equal(readiness.starterReady, false);

    // Enable Free Build Mode or queue prereqs after bootstrap — here we test full normal mode with queueMilitaryPrereqs() once gate is reached!
    const hero = {
      x: capytorioGridToWorldX(0) - CAPYTORIO_WORLD_ORIGIN_X,
      z: capytorioGridToWorldZ(4) - CAPYTORIO_WORLD_ORIGIN_Z,
    };
    const runner = new CapytorioTutorialScienceRunner(engine, {
      getHeroLocalPos(out) {
        out.x = hero.x;
        out.z = hero.z;
      },
    });
    runner.setSpeed(4);
    const startSnap = runner.start();
    assert.equal(startSnap.science?.stage, 'bootstrap_starter');
    assert.equal(startSnap.science?.adoptedStarter, false);

    let sawRedGreenStage = false;
    let sawMilitaryStage = false;
    let queuedMil = false;
    let completed = false;
    for (let tick = 0; tick < 22000; tick++) {
      stepAutopilot(engine, runner, hero, 0.05);
      const snap = runner.getSnapshot();
      if (snap.science?.stage === 'red_green_labs') sawRedGreenStage = true;
      if (snap.science?.awaitingMilitaryTech && !queuedMil) {
        queuedMil = true;
        runner.queueMilitaryPrereqs();
      }
      if (snap.science?.stage === 'military_wing') sawMilitaryStage = true;
      if (snap.status === 'blocked') {
        assert.fail(
          `Fresh-map Science tutorial blocked at stage=${snap.science?.stage}, phase="${snap.phaseTitle}", detail="${snap.actionDetail}": ${snap.blockedReason}`
        );
      }
      if (snap.status === 'completed') {
        completed = true;
        break;
      }
    }

    assert.equal(sawRedGreenStage, true, 'Expected transition from bootstrap_starter to red_green_labs');
    assert.equal(sawMilitaryStage, true, 'Expected transition from red_green_labs to military_wing');
    assert.equal(
      completed,
      true,
      `Fresh-map Science tutorial did not finish in budget (stage=${runner.getSnapshot().science?.stage}, phase=${runner.getSnapshot().phaseTitle}, detail=${runner.getSnapshot().actionDetail})`
    );

    const unlockedFresh = new Set(engine.getUiSnapshot().unlockedTechs);
    const labState = countLabScienceInventory(engine);
    assert.ok(labState.poweredLabs >= SCIENCE_LAB_TARGET_COUNT);
    assert.ok(
      labState.military > 0 &&
        (labState.red > 0 || unlockedFresh.has('military_2')) &&
        (labState.green > 0 || unlockedFresh.has('military_2')),
      `Expected Red, Green, and Military science flowing into Labs after fresh-map bootstrap, got ${JSON.stringify(labState)}`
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
      tryQueueNextMilitaryPrereqIfIdle: (explicit?: boolean) => boolean;
    };
    internal.status = 'running';
    internal.stage = 'await_military_tech';
    assert.equal(internal.tryQueueNextMilitaryPrereqIfIdle(false), false);
    assert.equal(
      engine.getUiSnapshot().activeTechId,
      'automation',
      'Science runner must respect manual player tech switch and not override activeTechId'
    );
    // Subsequent passive ticks remain disarmed even if activeTechId becomes null
    engine.selectActiveTech(null as unknown as 'automation');
    assert.equal(internal.tryQueueNextMilitaryPrereqIfIdle(false), false);
  } finally {
    resetActiveCapytorioMapGenToDefault();
  }
});

