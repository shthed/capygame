import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setSimLabObserver,
  type SimLabActionKind,
  type SimLabAssertionRecord,
  type SimLabWorldKind,
} from './SimLabObserver.ts';
import {
  beginSimLabSuiteCollection,
  clearRegisteredSimLabTests,
  createSimLabTestContext,
  describe as shimDescribe,
  endSimLabSuiteCollection,
  getRegisteredSimLabTests,
  it as shimIt,
  test as shimTest,
} from './shims/nodeTestShim.ts';
import shimAssert from './shims/nodeAssertShim.ts';
import {
  isSimLabNodeOnlySkipError,
  readFileSync as shimReadFileSync,
  resolve as shimResolve,
} from './shims/nodeUnavailableShim.ts';
import {
  SIMLAB_CURATED_HIGHLIGHTS,
  SIMLAB_SUITE_BY_ID,
  SIMLAB_SUITES,
} from './SimLabSuiteRegistry.ts';
import { CapytorioFactoryEngine } from '../sim/CapytorioFactoryEngine.ts';
import { CapytorioRailNetwork } from '../rail/CapytorioRailNetwork.ts';
import { CapytorioHeatNetwork } from '../networks/CapytorioHeatNetwork.ts';
import { CapytorioSausageDogSystem } from '../dogs/CapytorioSausageDogSystem.ts';
import { CapytorioSpacePlatformEngine } from '../space/CapytorioSpacePlatformEngine.ts';
import { cloneCapytorioMapGenConfig } from '../core/CapytorioMapExchangeCodec.ts';
import {
  getActiveCapytorioMapGen,
  getActiveCapytorioPlanet,
} from '../mapgen/CapytorioTerrainGen.ts';
import { SimLabPlaybackController } from './SimLabPlaybackController.ts';
import type { SimLabRecordedTimeline } from './SimLabRunner.ts';

test('SimLab suite registry exposes all 24 Capytorio 3D simulation suites with unique IDs', () => {
  assert.equal(SIMLAB_SUITES.length, 24);
  const seenIds = new Set<string>();
  const seenFiles = new Set<string>();
  for (const s of SIMLAB_SUITES) {
    assert.ok(s.id.length > 0);
    assert.equal(seenIds.has(s.id), false, `Duplicate suite id: ${s.id}`);
    seenIds.add(s.id);
    assert.equal(seenFiles.has(s.sourceFile), false, `Duplicate suite sourceFile: ${s.sourceFile}`);
    seenFiles.add(s.sourceFile);
    assert.ok(typeof s.load === 'function');
  }
  for (const highlight of SIMLAB_CURATED_HIGHLIGHTS) {
    assert.ok(
      SIMLAB_SUITE_BY_ID.has(highlight.suiteId),
      `Curated highlight "${highlight.id}" references unknown suite "${highlight.suiteId}"`
    );
  }
});

test('nodeTestShim & nodeAssertShim collect tests and emit structured assertion events', async () => {
  const capturedAssertions: SimLabAssertionRecord[] = [];
  const prev = setSimLabObserver({
    onWorldCreated() {},
    onAction() {},
    onStep() {},
    onAssertion(rec) {
      capturedAssertions.push(rec);
    },
  });

  try {
    beginSimLabSuiteCollection('shim-unit-suite');
    shimDescribe('Belt Group', () => {
      shimIt('checks belt equality and deep objects', () => {
        const a: typeof shimAssert = shimAssert;
        a.equal(2 + 2, 4, 'basic math');
        a.deepEqual({ a: [1, 2] }, { a: [1, 2] }, 'deep array match');
        a.throws(() => {
          throw new Error('boom');
        }, /boom/);
      });
    });
    shimTest('triggers node-only skip cleanly', () => {
      const p = shimResolve('/repo', 'src', 'file.ts');
      assert.equal(p, '/repo/src/file.ts');
      shimReadFileSync(p, 'utf8');
    });
    endSimLabSuiteCollection();

    const registered = getRegisteredSimLabTests('shim-unit-suite');
    assert.equal(registered.length, 2);
    assert.equal(registered[0].name, 'Belt Group > checks belt equality and deep objects');

    await registered[0].fn(createSimLabTestContext(registered[0].name));
    assert.equal(capturedAssertions.length, 3);
    assert.equal(capturedAssertions.every((a) => a.passed), true);

    let caught: unknown;
    try {
      await registered[1].fn(createSimLabTestContext(registered[1].name));
    } catch (err) {
      caught = err;
    }
    assert.equal(isSimLabNodeOnlySkipError(caught), true);
  } finally {
    clearRegisteredSimLabTests('shim-unit-suite');
    setSimLabObserver(prev);
  }
});

test('SimLabObserver captures factory, rail, heat, dogs, and space simulation hooks with zero leakage after detach', () => {
  const worlds: SimLabWorldKind[] = [];
  const actions: SimLabActionKind[] = [];
  const steps: SimLabWorldKind[] = [];

  const prev = setSimLabObserver({
    onWorldCreated(kind) {
      worlds.push(kind);
    },
    onAction(kind) {
      actions.push(kind);
    },
    onStep(kind) {
      steps.push(kind);
    },
    onAssertion() {},
  });

  try {
    const engine = new CapytorioFactoryEngine();
    engine.freeBuildMode = true;
    const placed = engine.placeMachine('transport_belt', 2, 3, 1);
    assert.equal(placed.ok, true);
    engine.step(0.05);

    const railNet = new CapytorioRailNetwork();
    railNet.placeRail(4, 4, 0, false);
    railNet.step(0.05, { heroLx: 0, heroLz: 0, heroInVehicle: false });

    const heatNet = new CapytorioHeatNetwork();
    heatNet.syncFromMachines([]);

    const dogs = new CapytorioSausageDogSystem();
    assert.ok(dogs);

    const space = new CapytorioSpacePlatformEngine();
    assert.ok(space);
  } finally {
    setSimLabObserver(prev);
  }

  assert.ok(worlds.includes('factory'));
  assert.ok(worlds.includes('rail'));
  assert.ok(worlds.includes('heat'));
  assert.ok(worlds.includes('dogs'));
  assert.ok(worlds.includes('space'));
  assert.ok(actions.includes('place_machine'));
  assert.ok(actions.includes('place_rail'));
  assert.ok(steps.includes('factory'));
  assert.ok(steps.includes('rail'));

  // After detaching observer, further engine operations must not emit anything
  const countBefore = actions.length;
  const cleanEngine = new CapytorioFactoryEngine();
  cleanEngine.freeBuildMode = true;
  cleanEngine.placeMachine('transport_belt', 0, 0, 0);
  assert.equal(actions.length, countBefore);
});

test('SimLabPlaybackController replays build steps, sim ticks, assertions, Tinker mode, and preserves mapgen globals', () => {
  const savedPlanet = getActiveCapytorioPlanet();
  const savedMapGen = cloneCapytorioMapGenConfig(getActiveCapytorioMapGen());

  const sandboxEngine = new CapytorioFactoryEngine();
  sandboxEngine.freeBuildMode = true;
  let tinkerEnabled = false;
  const focusedTiles: Array<{ gx: number; gz: number }> = [];
  const emittedSnapshots: number[] = [];

  const controller = new SimLabPlaybackController(
    {
      getSandboxEngine: () => sandboxEngine,
      getRenderer: () => null,
      focusCameraOnTile: (gx, gz) => focusedTiles.push({ gx, gz }),
      setTinkerModeEnabled: (enabled) => {
        tinkerEnabled = enabled;
      },
      emitHudSnapshot: () => emittedSnapshots.push(Date.now()),
    },
    () => {}
  );

  // Inject a synthetic recorded timeline to test build -> sim -> assertion -> Tinker lifecycle
  const fakeTimeline: SimLabRecordedTimeline = {
    suiteId: 'factory-core',
    testId: 'factory-core::belt-demo',
    slug: 'belt-demo',
    name: 'Belt demo test',
    displayTitle: 'Belt Demo Test',
    outcome: 'passed',
    durationMs: 4,
    primaryWorldKind: 'factory',
    surfaceId: 'capys_world',
    steps: [
      {
        kind: 'build',
        index: 0,
        actionKind: 'place_machine',
        worldKind: 'factory',
        label: 'Place Transport belt at (3, 2)',
        gx: 3,
        gz: 2,
        payload: { toolOrType: 'transport_belt', dir: 1 },
      },
      {
        kind: 'sim_run',
        index: 1,
        worldKind: 'factory',
        tickCount: 5,
        dt: 0.05,
        label: 'Simulate 5 ticks',
        seedNotes: [],
      },
      {
        kind: 'assertion',
        index: 2,
        record: { index: 1, op: 'equal', message: 'belt placed at (3, 2)', passed: true },
        focusGx: 3,
        focusGz: 2,
      },
    ],
    assertions: [{ index: 1, op: 'equal', message: 'belt placed at (3, 2)', passed: true }],
    bounds: { minGx: 3, maxGx: 3, minGz: 2, maxGz: 2, centerGx: 3, centerGz: 2, spanTiles: 6 },
    totalBuildActions: 1,
    totalSimTicks: 5,
  };

  (controller as unknown as { timeline: SimLabRecordedTimeline | null }).timeline = fakeTimeline;
  controller.restart();

  assert.equal(focusedTiles.length, 1);
  assert.equal(focusedTiles[0].gx, 3);

  // Step 1: build step places belt in sandbox engine
  controller.stepOnce();
  assert.ok(sandboxEngine.getMachineAt(3, 2), 'Belt should be placed during build step');

  // Step 2: run 5 ticks via stepOnce
  for (let i = 0; i < 5; i++) {
    controller.stepOnce();
  }

  // Step 3: assertion step completes playback
  controller.stepOnce();
  const snap = controller.getSnapshot();
  assert.equal(snap.phase, 'complete');
  assert.equal(snap.assertions.length, 1);
  assert.equal(snap.assertions[0].passed, true);

  // Toggle Tinker mode on/off
  controller.setTinkerMode(true);
  assert.equal(tinkerEnabled, true);
  assert.equal(controller.getSnapshot().tinkerMode, true);
  controller.setTinkerMode(false);
  assert.equal(tinkerEnabled, false);

  controller.dispose();
  assert.equal(getActiveCapytorioPlanet(), savedPlanet);
  assert.equal(getActiveCapytorioMapGen().seed, savedMapGen.seed);
});
