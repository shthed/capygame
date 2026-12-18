import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ensureCapytorioCatalogLoaded } from '../../core/CapytorioData';
import { createCapytorioMapPreset } from '../../core/CapytorioMapExchangeCodec';
import {
  getActiveCapytorioMapGen,
  isCapytorioWaterTerrain,
  resetActiveCapytorioMapGenToDefault,
  sampleCapytorioBaseResource,
  sampleCapytorioTerrain,
  setActiveCapytorioMapGen,
  setActiveCapytorioPlanet,
} from '../../mapgen/CapytorioTerrainGen';
import { CapytorioFactoryEngine } from '../../sim/CapytorioFactoryEngine';
import { CapytorioSausageDogSystem } from '../../dogs/CapytorioSausageDogSystem';
import {
  type StarterTutorialHost,
  type StarterTutorialSnapshot,
} from '../CapytorioTutorialRunnerCore';
import { isCapytorioPlanetaryFluidVent } from '../CapytorioTutorialZonePlanner';
import {
  CAPYGAME_OTHER_TUTORIALS,
  CAPYTORIO_TUTORIALS,
} from '../../../engine/TutorialCatalog';
import { CapytorioBioWorldTutorialRunner } from './CapytorioBioWorldTutorialRunner';

before(async () => {
  await ensureCapytorioCatalogLoaded();
});

function createHeadlessHost(): {
  host: StarterTutorialHost;
  heroPos: { x: number; z: number };
} {
  const heroPos = { x: 0, z: 4.35 };
  const host: StarterTutorialHost = {
    getHeroLocalPos: (out) => {
      out.x = heroPos.x;
      out.z = heroPos.z;
    },
  };
  return { host, heroPos };
}

function createBioTutorialEngine(
  seed: number,
  options?: {
    surfaceId?: 'capys_world' | 'lava_world' | 'zappy_world' | 'swamp_world' | 'penguin_world';
    trees?: number;
    attachDogs?: boolean;
    peaceful?: boolean;
  }
): CapytorioFactoryEngine {
  const surfaceId = options?.surfaceId ?? 'capys_world';
  const cfg = createCapytorioMapPreset('default', seed);
  if (options?.trees !== undefined) {
    cfg.treesFrequency = options.trees;
    cfg.treesSize = options.trees;
  }
  setActiveCapytorioPlanet(surfaceId);
  setActiveCapytorioMapGen(cfg, surfaceId);
  const engine = new CapytorioFactoryEngine(null, undefined, {
    surfaceId,
    preserveActiveMapGen: true,
  });
  engine.surfaceId = surfaceId;
  engine.sausageDogsEnabled = surfaceId === 'capys_world';
  engine.applyMapGenConfig(cfg, true);
  assert.equal(
    getActiveCapytorioMapGen().seed,
    seed,
    `createBioTutorialEngine must preserve active mapgen seed ${seed}`
  );
  engine.freeBuildMode = false;
  if (options?.attachDogs !== false) {
    engine.attachSausageDogModule(new CapytorioSausageDogSystem());
  }
  if (options?.peaceful) {
    engine.setPeacefulSausageDogs(true);
  }
  return engine;
}

function stepBioTutorial(
  runner: CapytorioBioWorldTutorialRunner,
  engine: CapytorioFactoryEngine,
  heroPos: { x: number; z: number },
  maxTicks: number,
  onTick?: (tick: number) => void
): StarterTutorialSnapshot {
  const dt = 0.05;
  for (let i = 0; i < maxTicks; i++) {
    const wt = runner.getWalkTarget();
    if (wt) {
      const dx = wt.localX - heroPos.x;
      const dz = wt.localZ - heroPos.z;
      const d = Math.hypot(dx, dz);
      const stepDist = 6.0;
      if (d <= stepDist) {
        heroPos.x = wt.localX;
        heroPos.z = wt.localZ;
      } else {
        heroPos.x += (dx / d) * stepDist;
        heroPos.z += (dz / d) * stepDist;
      }
    }
    engine.setHeroRuntimeState(heroPos.x, heroPos.z);
    engine.step(dt);
    runner.tick(dt);
    onTick?.(i);
    const snap = runner.getSnapshot();
    if (snap.status === 'completed' || snap.status === 'blocked') {
      return snap;
    }
  }
  return runner.getSnapshot();
}

function assertNoWaterOrSolidOreOverlap(engine: CapytorioFactoryEngine, label: string): void {
  for (const m of engine.getMachineListReadonly()) {
    const fp = engine.getMachineFootprint(m);
    for (let dz = 0; dz < fp.height; dz++) {
      for (let dx = 0; dx < fp.width; dx++) {
        const tx = m.gx + dx;
        const tz = m.gz + dz;
        const terrain = sampleCapytorioTerrain(tx, tz);
        assert.equal(
          isCapytorioWaterTerrain(terrain),
          false,
          `${label}: machine ${m.variantItemId} at (${tx},${tz}) placed on water`
        );
        if (m.type !== 'drill') {
          const res = sampleCapytorioBaseResource(tx, tz);
          assert.equal(
            Boolean(res && !isCapytorioPlanetaryFluidVent(res.resource)),
            false,
            `${label}: non-drill ${m.variantItemId} at (${tx},${tz}) overlapped solid ore ${res?.resource}`
          );
        }
      }
    }
  }
}

test('Living Bio-World Autopilot Tutorial completes all 4 phases with physical bee build, staffed workshop output, honey pollination, and tethered miner ore on Sausage-Dog Belt (seed 424242)', () => {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  try {
    const engine = createBioTutorialEngine(424242);
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);

    assert.equal(engine.freeBuildMode, false);
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running', `Expected running, got blocked: ${startSnap.blockedReason}`);
    assert.equal(engine.bioTutorialActive, true);
    runner.setSpeed(4);

    let observedBeeJob = false;
    let initialHiveHoney: number | null = null;

    const finalSnap = stepBioTutorial(runner, engine, heroPos, 1600, () => {
      assert.equal(engine.freeBuildMode, false, 'Runner must never leak freeBuildMode=true');
      if (engine.bioBeeConstructionSystem.jobs.length > 0) {
        observedBeeJob = true;
      }
      if (initialHiveHoney === null) {
        const bp = engine.getMachineListReadonly().find((m) => m.variantItemId === 'beeport');
        if (bp) {
          initialHiveHoney = engine.bioHoneySystem.getOrCreateHiveState(bp.id, bp.quality).honeyLevel;
        }
      }
    });

    assert.equal(
      finalSnap.status,
      'completed',
      `Expected completed, got ${finalSnap.status} (${finalSnap.blockedReason ?? finalSnap.actionDetail})`
    );
    assert.equal(engine.freeBuildMode, false, 'freeBuildMode must remain false after completion');
    assert.equal(engine.bioTutorialActive, false, 'bioTutorialActive must clear on completion');

    // Phase 0: Physical Starter Companion Bee build
    assert.equal(observedBeeJob, true, 'Phase 0 must enqueue a live Starter Companion Bee job');
    const workshop = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'assembling_machine_1');
    assert.ok(workshop, 'Bio Workshop assembling_machine_1 must exist on grid');

    // Phase 1: Friendly Kennel bandana dog staffing
    const wsAssign = engine.bioDogMinerSystem.getAssignment(workshop.id);
    assert.ok(wsAssign, 'Bio Workshop must have a live Sausage Dog worker assignment');
    assert.ok(wsAssign.bandanaColorHex > 0, 'Assigned workshop dog must carry a bandana color');

    // Phase 2: Beehive Beeport placed beside blooming citrus trees
    const beeport = engine.getMachineListReadonly().find((m) => m.variantItemId === 'beeport');
    assert.ok(beeport, 'Beehive Beeport must exist on grid');
    const hiveState = engine.bioHoneySystem.getHiveState(beeport.id);
    assert.ok(hiveState, 'Hive state must exist for Beeport');

    // Phase 3: Tethered Uncommon Sausage-Dog Miner & Sausage-Dog Belt placed
    const drill = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'electric_mining_drill' && m.quality === 'uncommon');
    assert.ok(drill, 'Uncommon Electric Mining Drill must exist on ore patch');
    const drillAssign = engine.bioDogMinerSystem.getAssignment(drill.id);
    assert.ok(drillAssign && drillAssign.isMiner, 'Uncommon drill must have a tethered Sausage-Dog Miner');
    const belts = engine.getMachineListReadonly().filter((m) => m.type === 'belt');
    assert.ok(belts.length >= 3, `Expected >= 3 Sausage-Dog Belt tiles, got ${belts.length}`);

    // Post-completion live simulation (Rule 7.1 zero-wait): verify gears, honey+oranges, and belt ore all run live!
    const countBeltOre = () =>
      belts.reduce(
        (acc, b) =>
          acc + b.beltItems.filter((it) => it.item === 'iron_ore' || it.item === 'copper_ore').length,
        0
      );
    for (let i = 0; i < 600; i++) {
      engine.step(0.05);
      const gearsOk = (workshop.outputBuffer.iron_gear_wheel ?? 0) >= 2;
      const honeyOk =
        initialHiveHoney !== null &&
        hiveState.honeyLevel >= initialHiveHoney + 2.0 &&
        engine.spilledItems.some((sp) => sp.item === 'orange');
      const oreOk = drillAssign.excavationDepth01 > 0 && countBeltOre() >= 2;
      if (gearsOk && honeyOk && oreOk) break;
    }

    const postSnap = runner.getSnapshot();
    assert.ok(
      (workshop.outputBuffer.iron_gear_wheel ?? 0) >= 2,
      `Expected >= 2 Iron Gears in Bio Workshop outputBuffer, got ${workshop.outputBuffer.iron_gear_wheel ?? 0}`
    );
    assert.ok(
      initialHiveHoney !== null && hiveState.honeyLevel >= initialHiveHoney + 2.0,
      `Expected hive honeyLevel (${hiveState.honeyLevel}) >= initial (${initialHiveHoney}) + 2.0`
    );
    const spilledOranges = engine.spilledItems.filter((sp) => sp.item === 'orange').length;
    assert.ok(spilledOranges >= 1, `Expected >= 1 pollinated fallen orange in spilledItems, got ${spilledOranges}`);
    assert.ok((postSnap.bioWorld?.pollinatedFruitCount ?? 0) >= 1);
    assert.ok(
      drillAssign.excavationDepth01 > 0,
      `Expected excavationDepth01 > 0, got ${drillAssign.excavationDepth01}`
    );
    const beltOreCount = countBeltOre();
    assert.ok(beltOreCount >= 2, `Expected >= 2 ore items physically on Sausage-Dog Belt, got ${beltOreCount}`);
    assert.ok((postSnap.bioWorld?.beltOreDelivered ?? 0) >= 2);
  } finally {
    runner?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

function runBioTutorialSeedRegression(seed: number): void {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  try {
    const engine = createBioTutorialEngine(seed);
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running', `seed ${seed}: ${startSnap.blockedReason}`);
    runner.setSpeed(4);

    const finalSnap = stepBioTutorial(runner, engine, heroPos, 1600);
    assert.equal(
      finalSnap.status,
      'completed',
      `seed ${seed}: expected completed, got ${finalSnap.status} (${finalSnap.blockedReason ?? finalSnap.actionDetail})`
    );
    assert.equal(engine.freeBuildMode, false, `seed ${seed}: freeBuildMode must stay false`);
    assert.equal(engine.bioTutorialActive, false, `seed ${seed}: bioTutorialActive must clear`);
    assert.ok((finalSnap.bioWorld?.beeJobsCompleted ?? 0) >= 1, `seed ${seed}: bee build`);
    assert.ok((finalSnap.bioWorld?.tetheredMiners ?? 0) >= 1, `seed ${seed}: tethered miner`);

    // Post-completion live simulation proving gears, oranges, and belt ore flow continuously
    for (let i = 0; i < 600; i++) {
      engine.step(0.05);
      const s = runner.getSnapshot().bioWorld;
      if (
        (s?.workshopProducedGears ?? 0) >= 2 &&
        (s?.pollinatedFruitCount ?? 0) >= 1 &&
        (s?.beltOreDelivered ?? 0) >= 2
      ) {
        break;
      }
    }
    const postSnap = runner.getSnapshot();
    assert.ok((postSnap.bioWorld?.workshopProducedGears ?? 0) >= 2, `seed ${seed}: workshop gears`);
    assert.ok((postSnap.bioWorld?.pollinatedFruitCount ?? 0) >= 1, `seed ${seed}: pollinated oranges`);
    assert.ok((postSnap.bioWorld?.beltOreDelivered ?? 0) >= 2, `seed ${seed}: belt ore`);
    assertNoWaterOrSolidOreOverlap(engine, `seed ${seed}`);
  } finally {
    runner?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
}

test('Living Bio-World Autopilot Tutorial adapts deterministically on seed 13371337 with zero solid-ore overlap on non-drills', () => {
  runBioTutorialSeedRegression(13371337);
});

test('Living Bio-World Autopilot Tutorial adapts deterministically on seed 7777 with zero solid-ore overlap on non-drills', () => {
  runBioTutorialSeedRegression(7777);
});

test('Living Bio-World Autopilot Tutorial avoids Starter Friendly Kennel self-collision on seed 101', () => {
  runBioTutorialSeedRegression(101);
});

test('Living Bio-World Autopilot Tutorial finds wide citrus grove fallback out to r <= 128 on seed 314159', () => {
  runBioTutorialSeedRegression(314159);
});

test('Living Bio-World Autopilot Tutorial restores peaceful mode on pause/block/stop, preserves across double start(), cancels Phase 0 bee jobs on undo, and blocks cleanly on unsupported maps', () => {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  try {
    // 1. Peaceful mode override, double start() preservation, pause/resume variants, and mid-Phase 0 bee-job undo cancellation
    const engine = createBioTutorialEngine(424242, { peaceful: true });
    assert.equal(engine.peacefulSausageDogs, true);
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);

    const s1 = runner.start();
    assert.equal(s1.status, 'running');
    assert.equal(engine.bioTutorialActive, true);
    assert.equal(engine.peacefulSausageDogs, false, 'Runner temporarily clears peaceful mode so kennel dogs work');

    // Double start() without stop() must NOT clobber saved peacefulSausageDogs=true
    const s2 = runner.start();
    assert.equal(s2.status, 'running');
    assert.equal(engine.peacefulSausageDogs, false);
    runner.setSpeed(4);

    // Pause variants must all restore peacefulSausageDogs=true and clear bioTutorialActive; resume() must re-disable peaceful mode
    runner.pause();
    assert.equal(runner.getStatus(), 'paused');
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.peacefulSausageDogs, true, 'pause() must restore peacefulSausageDogs');
    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.equal(engine.bioTutorialActive, true);
    assert.equal(engine.peacefulSausageDogs, false, 'resume() must re-disable peacefulSausageDogs');

    runner.pauseByManualInput();
    assert.equal(runner.getStatus(), 'paused_by_input');
    assert.equal(engine.peacefulSausageDogs, true, 'pauseByManualInput() must restore peacefulSausageDogs');
    runner.resume();
    assert.equal(engine.peacefulSausageDogs, false);

    runner.pauseByDistance();
    assert.equal(runner.getStatus(), 'paused_by_distance');
    assert.equal(engine.peacefulSausageDogs, true, 'pauseByDistance() must restore peacefulSausageDogs');
    runner.resume();
    assert.equal(engine.peacefulSausageDogs, false);

    // Step until Starter Companion Bee job is actively queued for the Bio Workshop
    let queuedWorkshop = false;
    for (let i = 0; i < 20; i++) {
      engine.setHeroRuntimeState(heroPos.x, heroPos.z);
      engine.step(0.05);
      runner.tick(0.05);
      if (engine.bioBeeConstructionSystem.jobs.length > 0) {
        queuedWorkshop = true;
        break;
      }
    }
    assert.equal(queuedWorkshop, true, 'Phase 0 must enqueue a pending Starter Bee job');

    // Undoing mid-Phase 0 must cancel the pending bee job and pause cleanly so bees do NOT build while paused
    const undoBeeRes = runner.undoLastStep();
    assert.equal(undoBeeRes.ok, true);
    assert.equal(undoBeeRes.label, 'Enqueue Bio Workshop');
    assert.equal(runner.getStatus(), 'paused');
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.peacefulSausageDogs, true, 'undoLastStep() must restore peacefulSausageDogs');
    assert.equal(
      engine.bioBeeConstructionSystem.jobs.length,
      0,
      'undoLastStep() mid-Phase 0 must cancel pending bioBeeConstructionSystem job'
    );

    for (let i = 0; i < 120; i++) {
      engine.step(0.05);
    }
    const builtWhilePaused = engine
      .getMachineListReadonly()
      .some((m) => m.variantItemId === 'assembling_machine_1');
    assert.equal(builtWhilePaused, false, 'Cancelled Phase 0 bee job must not finish building while paused');

    // Resume, let bees build workshop, leash a dog in Phase 1, then delete workshop to trigger mid-run blocked cleanup
    runner.resume();
    let reachedPhase1Leash = false;
    for (let i = 0; i < 400; i++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        heroPos.x = wt.localX;
        heroPos.z = wt.localZ;
      }
      engine.setHeroRuntimeState(heroPos.x, heroPos.z);
      engine.step(0.05);
      runner.tick(0.05);
      if (engine.bioDogMinerSystem.heroLeashedDog) {
        reachedPhase1Leash = true;
        break;
      }
    }
    assert.equal(reachedPhase1Leash, true, 'Must reach Phase 1 with a leashed bandana dog');
    const ws = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'assembling_machine_1');
    assert.ok(ws, 'Bio Workshop must exist before simulated removal');
    engine.deconstructAtTile(ws.gx, ws.gz);
    const blockedSnap = runner.tick(0.05);
    assert.equal(blockedSnap.status, 'blocked');
    assert.equal(engine.bioTutorialActive, false, 'Mid-run block must clear bioTutorialActive');
    assert.equal(engine.peacefulSausageDogs, true, 'Mid-run block must restore peacefulSausageDogs');
    assert.equal(
      engine.bioDogMinerSystem.heroLeashedDog,
      null,
      'Mid-run block must release heroLeashedDog cleanly'
    );

    runner.stop();
    assert.equal(runner.getStatus(), 'idle');
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.bioDogMinerSystem.heroLeashedDog, null);
    assert.equal(engine.peacefulSausageDogs, true, 'stop() must restore prior peacefulSausageDogs state');
    runner = null;

    // 2. Legacy tutorial bypass regression guard: bioTutorialActive === false + tutorialSausageDogPause === true
    engine.bioInstantBuildBypass = false;
    engine.bioTutorialActive = false;
    engine.tutorialSausageDogPause = true;
    engine.freeBuildMode = true;
    const jobsBefore = engine.bioBeeConstructionSystem.jobs.length;
    const legacyRes = engine.enqueuePlayerBioBuild('wooden_chest', 14, 14, 0);
    assert.equal(legacyRes.ok, true);
    assert.equal(
      legacyRes.queuedByBees,
      undefined,
      'Legacy tutorials (bioTutorialActive=false, tutorialSausageDogPause=true) must still bypass bee queue'
    );
    assert.equal(engine.bioBeeConstructionSystem.jobs.length, jobsBefore);
    engine.tutorialSausageDogPause = false;
    engine.freeBuildMode = false;

    // 3. Alien surface (`lava_world`) blocks cleanly with actionable reason
    const lavaEngine = createBioTutorialEngine(424242, { surfaceId: 'lava_world', attachDogs: false });
    const lavaRunner = new CapytorioBioWorldTutorialRunner(lavaEngine, host);
    const lavaSnap = lavaRunner.start();
    assert.equal(lavaSnap.status, 'blocked');
    assert.ok(lavaSnap.blockedReason && lavaSnap.blockedReason.includes('Capys World'));
    assert.equal(lavaEngine.bioTutorialActive, false);
    lavaRunner.stop();

    // 4. Treeless map (`trees: 0`) blocks cleanly with actionable reason
    const treelessEngine = createBioTutorialEngine(424242, { trees: 0 });
    const treelessRunner = new CapytorioBioWorldTutorialRunner(treelessEngine, host);
    const treelessSnap = treelessRunner.start();
    assert.equal(treelessSnap.status, 'blocked');
    assert.ok(treelessSnap.blockedReason && /trees/i.test(treelessSnap.blockedReason));
    assert.equal(treelessEngine.bioTutorialActive, false);
    treelessRunner.stop();
  } finally {
    runner?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Living Bio-World Autopilot Tutorial releases hero leash on mid-Phase 3 undo and transitions completed -> paused on post-completion undo so resume() rebuilds cleanly', () => {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  try {
    const engine = createBioTutorialEngine(424242, { peaceful: true });
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);
    const startSnap = runner.start();
    assert.equal(startSnap.status, 'running');
    assert.equal(engine.peacefulSausageDogs, false);
    runner.setSpeed(4);

    // Advance into Phase 3 until hero is holding a leashed bandana dog for the Uncommon drill
    let reachedPhase3Leash = false;
    for (let i = 0; i < 1200; i++) {
      const wt = runner.getWalkTarget();
      if (wt) {
        const dx = wt.localX - heroPos.x;
        const dz = wt.localZ - heroPos.z;
        const d = Math.hypot(dx, dz);
        if (d <= 6.0) {
          heroPos.x = wt.localX;
          heroPos.z = wt.localZ;
        } else {
          heroPos.x += (dx / d) * 6.0;
          heroPos.z += (dz / d) * 6.0;
        }
      }
      engine.setHeroRuntimeState(heroPos.x, heroPos.z);
      engine.step(0.05);
      runner.tick(0.05);
      const snap = runner.getSnapshot();
      assert.notEqual(snap.status, 'blocked', `Unexpected block: ${snap.blockedReason}`);
      if (snap.phaseIndex === 3 && engine.bioDogMinerSystem.heroLeashedDog) {
        reachedPhase3Leash = true;
        break;
      }
    }
    assert.equal(reachedPhase3Leash, true, 'Must reach Phase 3 holding a leashed bandana dog');

    // Undo mid-Phase 3 while leashing: must release heroLeashedDog, pause, and restore peaceful mode
    const midUndo = runner.undoLastStep();
    assert.equal(midUndo.ok, true);
    assert.equal(runner.getStatus(), 'paused');
    assert.equal(
      engine.bioDogMinerSystem.heroLeashedDog,
      null,
      'undoLastStep() mid-Phase 3 must release heroLeashedDog'
    );
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.peacefulSausageDogs, true);

    // Resume and complete all 4 phases
    runner.resume();
    assert.equal(engine.peacefulSausageDogs, false);
    const firstDone = stepBioTutorial(runner, engine, heroPos, 800);
    assert.equal(
      firstDone.status,
      'completed',
      `Expected first completion, got ${firstDone.status} (${firstDone.blockedReason ?? firstDone.actionDetail})`
    );
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.peacefulSausageDogs, true, 'Completion must restore peacefulSausageDogs');

    // Undo AFTER completion: must transition status to 'paused' so Resume can rebuild Phase 3
    const postUndo = runner.undoLastStep();
    assert.equal(postUndo.ok, true);
    assert.equal(runner.getStatus(), 'paused', 'Post-completion undoLastStep() must transition to paused');
    assert.equal(engine.bioTutorialActive, false);
    assert.equal(engine.peacefulSausageDogs, true);
    const drillAfterUndo = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'electric_mining_drill');
    assert.equal(drillAfterUndo, undefined, 'Post-completion undo must remove the Uncommon drill');

    // Resume must rebuild Phase 3 cleanly back to completed with live ore on Sausage-Dog Belts
    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.equal(engine.peacefulSausageDogs, false);
    const rebuiltDone = stepBioTutorial(runner, engine, heroPos, 800);
    assert.equal(
      rebuiltDone.status,
      'completed',
      `Expected rebuilt completion, got ${rebuiltDone.status} (${rebuiltDone.blockedReason ?? rebuiltDone.actionDetail})`
    );
    assert.equal(engine.peacefulSausageDogs, true, 'Rebuilt completion must restore peacefulSausageDogs');
    const rebuiltDrill = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'electric_mining_drill' && m.quality === 'uncommon');
    assert.ok(rebuiltDrill, 'Resumed Phase 3 must rebuild the Uncommon drill');
    const rebuiltAssign = engine.bioDogMinerSystem.getAssignment(rebuiltDrill.id);
    assert.ok(rebuiltAssign && rebuiltAssign.isMiner);
    for (let i = 0; i < 400; i++) {
      engine.step(0.05);
      if (rebuiltAssign.excavationDepth01 > 0 && (runner.getSnapshot().bioWorld?.beltOreDelivered ?? 0) >= 2) {
        break;
      }
    }
    assert.ok(rebuiltAssign.excavationDepth01 > 0);
    assert.ok((runner.getSnapshot().bioWorld?.beltOreDelivered ?? 0) >= 2);
  } finally {
    runner?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('TutorialCatalog registers capytorio_bio_world_autopilot in CAPYTORIO_TUTORIALS with zero runtime imports', () => {
  const bioEntry = CAPYTORIO_TUTORIALS.find((t) => t.id === 'capytorio_bio_world_autopilot');
  assert.ok(bioEntry, 'CAPYTORIO_TUTORIALS must contain capytorio_bio_world_autopilot');
  assert.equal(bioEntry.launchTarget, 'capytorio_bio_world_autopilot');
  assert.ok(bioEntry.steps.length >= 2, 'Bio tutorial catalog entry must include >= 2 steps');
  assert.equal(
    CAPYGAME_OTHER_TUTORIALS.some((t) => t.id === 'capytorio_bio_world_autopilot'),
    false,
    'capytorio_bio_world_autopilot must not leak into CAPYGAME_OTHER_TUTORIALS'
  );

  const catalogSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/capygame/engine/TutorialCatalog.ts'),
    'utf8'
  );
  assert.equal(
    /^\s*import\s+/m.test(catalogSrc),
    false,
    'TutorialCatalog.ts must maintain zero import statements for cold-boot chunk isolation'
  );
});

test('CapytorioBioWorldTutorialPlanner: planBioWorldTutorialSites runs cleanly and avoids live behind-module expansion runways', async () => {
  try {
    const { planBioWorldTutorialSites } = await import('./CapytorioBioWorldTutorialPlanner');
    const engine = createBioTutorialEngine(424242, { peaceful: false });
    const planned = planBioWorldTutorialSites(engine);
    assert.equal(
      planned.ok,
      true,
      `Bio planner must succeed on seed 424242: ${!planned.ok ? planned.blockedReason : ''}`
    );
    if (planned.ok) {
      assert.equal(isCapytorioPlanetaryFluidVent(planned.plan.miner.oreResource), false);
      assert.ok(planned.plan.hive.nearbyBloomingTrees >= 1, 'Hive site must sit near blooming citrus trees');
      assert.ok(planned.plan.miner.beltTiles.length >= 3, 'Miner must emit >= 3 Sausage-Dog Belt tiles');
    }
  } finally {
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Wave A: Bio-World tutorial restores prior bioSettings on early stop and adopts existing Bio Workshop, Beehive & Drill idempotently on re-run', () => {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  let rerun: CapytorioBioWorldTutorialRunner | null = null;
  try {
    const engine = createBioTutorialEngine(424242, { peaceful: false });
    engine.applyBioWorldSettings({ visualTheme: 'classic', beeConstruction: false, dogWorkShifts: false });
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);
    runner.setSpeed(4);
    const snap0 = runner.start();
    assert.equal(snap0.status, 'running');
    assert.equal(engine.bioSettings.visualTheme, 'bio', 'Starting Bio tutorial temporarily enables Bio theme');
    runner.stop();
    assert.equal(engine.bioSettings.visualTheme, 'classic', 'Early stop must restore prior bioSettings.visualTheme');
    assert.equal(engine.bioSettings.beeConstruction, false, 'Early stop must restore prior bioSettings.beeConstruction');
    assert.equal(engine.bioSettings.dogWorkShifts, false, 'Early stop must restore prior bioSettings.dogWorkShifts');

    // Run to full completion, then re-run and assert idempotent adoption (zero duplicate Workshop/Beehive/Drill)
    runner = new CapytorioBioWorldTutorialRunner(engine, host);
    runner.setSpeed(4);
    runner.start();
    const done1 = stepBioTutorial(runner, engine, heroPos, 1600);
    assert.equal(done1.status, 'completed');

    const countBefore = {
      workshops: engine.getMachineListReadonly().filter((m) => m.variantItemId === 'assembling_machine_1').length,
      beeports: engine.getMachineListReadonly().filter((m) => m.variantItemId === 'beeport').length,
      uncommonDrills: engine
        .getMachineListReadonly()
        .filter((m) => m.variantItemId === 'electric_mining_drill' && m.quality === 'uncommon').length,
    };

    rerun = new CapytorioBioWorldTutorialRunner(engine, host);
    rerun.setSpeed(4);
    const rerunStart = rerun.start();
    const done2 =
      rerunStart.status === 'completed' ? rerunStart : stepBioTutorial(rerun, engine, heroPos, 400);
    assert.equal(done2.status, 'completed', `Re-run must complete via adoption: ${done2.blockedReason ?? done2.actionDetail}`);
    assert.equal(
      engine.getMachineListReadonly().filter((m) => m.variantItemId === 'assembling_machine_1').length,
      countBefore.workshops,
      'Idempotent re-run must not duplicate Bio Workshop'
    );
    assert.equal(
      engine.getMachineListReadonly().filter((m) => m.variantItemId === 'beeport').length,
      countBefore.beeports,
      'Idempotent re-run must not duplicate Beehive Beeport'
    );
    assert.equal(
      engine
        .getMachineListReadonly()
        .filter((m) => m.variantItemId === 'electric_mining_drill' && m.quality === 'uncommon').length,
      countBefore.uncommonDrills,
      'Idempotent re-run must not duplicate Uncommon Mining Drill'
    );
  } finally {
    runner?.stop();
    rerun?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});


