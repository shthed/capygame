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

    // Phase 1: Friendly Kennel bandana dog staffing + physical Iron Gear output
    const wsAssign = engine.bioDogMinerSystem.getAssignment(workshop.id);
    assert.ok(wsAssign, 'Bio Workshop must have a live Sausage Dog worker assignment');
    assert.ok(wsAssign.bandanaColorHex > 0, 'Assigned workshop dog must carry a bandana color');
    assert.ok(
      (workshop.outputBuffer.iron_gear_wheel ?? 0) >= 2,
      `Expected >= 2 Iron Gears in Bio Workshop outputBuffer, got ${workshop.outputBuffer.iron_gear_wheel ?? 0}`
    );

    // Phase 2: Beehive Beeport citrus pollination + Honey brewing
    const beeport = engine.getMachineListReadonly().find((m) => m.variantItemId === 'beeport');
    assert.ok(beeport, 'Beehive Beeport must exist on grid');
    const hiveState = engine.bioHoneySystem.getHiveState(beeport.id);
    assert.ok(hiveState, 'Hive state must exist for Beeport');
    assert.ok(
      initialHiveHoney !== null && hiveState.honeyLevel >= initialHiveHoney + 2.0,
      `Expected hive honeyLevel (${hiveState.honeyLevel}) >= initial (${initialHiveHoney}) + 2.0`
    );
    const spilledOranges = engine.spilledItems.filter((sp) => sp.item === 'orange').length;
    assert.ok(spilledOranges >= 1, `Expected >= 1 pollinated fallen orange in spilledItems, got ${spilledOranges}`);
    assert.ok((finalSnap.bioWorld?.pollinatedFruitCount ?? 0) >= 1);

    // Phase 3: Tethered Uncommon Sausage-Dog Miner excavating ore onto Sausage-Dog Belt
    const drill = engine
      .getMachineListReadonly()
      .find((m) => m.variantItemId === 'electric_mining_drill' && m.quality === 'uncommon');
    assert.ok(drill, 'Uncommon Electric Mining Drill must exist on ore patch');
    const drillAssign = engine.bioDogMinerSystem.getAssignment(drill.id);
    assert.ok(drillAssign && drillAssign.isMiner, 'Uncommon drill must have a tethered Sausage-Dog Miner');
    assert.ok(
      drillAssign.excavationDepth01 > 0,
      `Expected excavationDepth01 > 0, got ${drillAssign.excavationDepth01}`
    );

    const belts = engine.getMachineListReadonly().filter((m) => m.type === 'belt');
    assert.ok(belts.length >= 3, `Expected >= 3 Sausage-Dog Belt tiles, got ${belts.length}`);
    const beltOreCount = belts.reduce(
      (acc, b) =>
        acc + b.beltItems.filter((it) => it.item === 'iron_ore' || it.item === 'copper_ore').length,
      0
    );
    assert.ok(beltOreCount >= 2, `Expected >= 2 ore items physically on Sausage-Dog Belt, got ${beltOreCount}`);
    assert.ok((finalSnap.bioWorld?.beltOreDelivered ?? 0) >= 2);
  } finally {
    runner?.stop();
    setActiveCapytorioPlanet('capys_world');
    resetActiveCapytorioMapGenToDefault();
  }
});

test('Living Bio-World Autopilot Tutorial adapts deterministically across seeds 13371337 and 7777 with zero solid-ore overlap on non-drills', () => {
  for (const seed of [13371337, 7777]) {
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
      assert.ok((finalSnap.bioWorld?.beeJobsCompleted ?? 0) >= 1, `seed ${seed}: bee build`);
      assert.ok((finalSnap.bioWorld?.workshopProducedGears ?? 0) >= 2, `seed ${seed}: workshop gears`);
      assert.ok((finalSnap.bioWorld?.pollinatedFruitCount ?? 0) >= 1, `seed ${seed}: pollinated oranges`);
      assert.ok((finalSnap.bioWorld?.tetheredMiners ?? 0) >= 1, `seed ${seed}: tethered miner`);
      assert.ok((finalSnap.bioWorld?.beltOreDelivered ?? 0) >= 2, `seed ${seed}: belt ore`);
      assertNoWaterOrSolidOreOverlap(engine, `seed ${seed}`);
    } finally {
      runner?.stop();
      setActiveCapytorioPlanet('capys_world');
      resetActiveCapytorioMapGenToDefault();
    }
  }
});

test('Living Bio-World Autopilot Tutorial supports pause/resume, undo, stop cleanup, and blocks cleanly on non-Capys surfaces without mutating legacy tutorial bypass', () => {
  let runner: CapytorioBioWorldTutorialRunner | null = null;
  try {
    // 1. Peaceful mode temporary override + pause/resume/undo/stop cleanup on Capys World
    const engine = createBioTutorialEngine(424242, { peaceful: true });
    assert.equal(engine.peacefulSausageDogs, true);
    const { host, heroPos } = createHeadlessHost();
    runner = new CapytorioBioWorldTutorialRunner(engine, host);
    runner.start();
    runner.setSpeed(4);
    assert.equal(engine.bioTutorialActive, true);
    assert.equal(engine.peacefulSausageDogs, false, 'Runner temporarily clears peaceful mode so kennel dogs work');

    // Step until workshop power is built so undo has at least one recorded step
    stepBioTutorial(runner, engine, heroPos, 8);
    assert.equal(runner.canUndoStep(), true, 'Undo journal should record completed build steps');
    const undoRes = runner.undoLastStep();
    assert.equal(undoRes.ok, true);

    runner.pause();
    assert.equal(runner.getStatus(), 'paused');
    assert.equal(engine.bioTutorialActive, false);

    runner.resume();
    assert.equal(runner.getStatus(), 'running');
    assert.equal(engine.bioTutorialActive, true);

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
