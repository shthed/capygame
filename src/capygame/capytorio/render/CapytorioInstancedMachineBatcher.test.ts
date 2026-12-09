import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CAPYTORIO_TILE_SIZE,
  CAPYTORIO_WORLD_ORIGIN_X,
  CAPYTORIO_WORLD_ORIGIN_Z,
} from '../core/CapytorioData';
import {
  CapytorioFactoryEngine,
  capytorioGridToWorldX,
  capytorioGridToWorldZ,
  tileKey,
} from '../sim/CapytorioFactoryEngine';
import {
  resetActiveCapytorioMapGenToDefault,
  tryGetCachedCapytorioChunkCliffTileIndices,
} from '../mapgen/CapytorioTerrainGen';
import { Capytorio3DRenderer } from './CapytorioMeshBuilder';

test('CapytorioInstancedMachineBatcher collapses 100+ composite machines into bounded draw calls with positive-determinant matrices and USE_INSTANCING pit punch', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('inserter', 40);
  engine.addPocketItem('long_handed_inserter', 20);
  engine.addPocketItem('small_electric_pole', 30);
  engine.addPocketItem('assembling_machine_1', 12);
  engine.addPocketItem('electric_furnace', 10);
  engine.addPocketItem('electric_mining_drill', 8);
  engine.addPocketItem('underground_belt', 8);
  engine.addPocketItem('splitter', 4);
  engine.addPocketItem('wooden_chest', 6);

  let placed = 0;
  // Row 1: 40 inserters + 20 long-handed inserters
  for (let i = 0; i < 40; i++) {
    if (engine.placeMachine('inserter', -20 + i, -12, (i % 4) as 0 | 1 | 2 | 3).ok) placed++;
  }
  for (let i = 0; i < 20; i++) {
    if (engine.placeMachine('long_handed_inserter', -20 + i, -10, (i % 4) as 0 | 1 | 2 | 3).ok) placed++;
  }
  // Row 2: 30 small electric poles + 6 wooden chests
  for (let i = 0; i < 30; i++) {
    if (engine.placeMachine('small_electric_pole', -20 + i, -8, 0).ok) placed++;
  }
  for (let i = 0; i < 6; i++) {
    if (engine.placeMachine('wooden_chest', -20 + i, -6, 0).ok) placed++;
  }
  // Row 3: 10 assemblers (3x3)
  for (let i = 0; i < 10; i++) {
    if (engine.placeMachine('assembling_machine_1', -20 + i * 4, -2, 0).ok) placed++;
  }
  // Row 4: 8 electric furnaces (3x3)
  for (let i = 0; i < 8; i++) {
    if (engine.placeMachine('electric_furnace', -20 + i * 4, 3, 0).ok) placed++;
  }
  // Row 5: 6 electric drills (3x3)
  for (let i = 0; i < 6; i++) {
    if (engine.placeMachine('electric_mining_drill', -20 + i * 4, 8, 0).ok) placed++;
  }
  // Row 6: 6 tunnels + 4 splitters
  for (let i = 0; i < 6; i++) {
    if (engine.placeMachine('underground_belt', -20 + i * 3, 13, 1).ok) placed++;
  }
  for (let i = 0; i < 4; i++) {
    if (engine.placeMachine('splitter', -20 + i * 4, 16, 0).ok) placed++;
  }

  assert.ok(placed >= 110, `Expected >=110 placed machines, got ${placed}`);

  // Give one inserter a held item to verify held-item routing into itemInstancedByShape
  const heldIns = engine.getMachineAt(-20, -12)!;
  heldIns.holdingItem = 'iron_plate';

  const renderer = new Capytorio3DRenderer();
  try {
    const cx = capytorioGridToWorldX(0);
    const cz = capytorioGridToWorldZ(0);
    renderer.sync(engine, cx, cz, 1 / 60, 1.5, true, 40);

    const internal = renderer as unknown as {
      activeMachineGroups: Map<string, THREE.Group>;
      matTunnelPitPunch: THREE.ShaderMaterial;
      itemInstancedByShape: Record<string, THREE.InstancedMesh>;
    };

    assert.equal(
      internal.activeMachineGroups.size,
      0,
      'All eligible machines should render via instanced batcher without THREE.Group nodes'
    );
    assert.equal(
      renderer.instancedMachineBatcher.getActiveCount(),
      placed,
      'Batcher active count must equal placed machines'
    );

    const activeDraws = renderer.instancedMachineBatcher.getActiveDrawCallCount();
    assert.ok(
      activeDraws > 10 && activeDraws <= 95,
      `Expected 110+ composite machines to collapse to <=95 draw calls, got ${activeDraws}`
    );

    // Every active InstancedMesh has ignoreCameraFade, frustumCulled=false, and strictly positive determinants
    const mScratch = new THREE.Matrix4();
    for (const im of renderer.instancedMachineBatcher.getInstancedMeshes()) {
      assert.equal(im.userData.ignoreCameraFade, true);
      assert.equal(im.frustumCulled, false);
      if (!im.visible || im.count === 0) continue;
      const sampleCount = Math.min(im.count, 8);
      for (let i = 0; i < sampleCount; i++) {
        im.getMatrixAt(i, mScratch);
        assert.ok(
          mScratch.determinant() > 0,
          'Batched InstancedMesh matrices must maintain positive determinant (no inverted winding)'
        );
      }
    }

    assert.match(
      internal.matTunnelPitPunch.vertexShader,
      /\n[ \t]*#ifdef USE_INSTANCING\n/,
      'matTunnelPitPunch must place #ifdef USE_INSTANCING on its own line (GLSL ES 3.00 §3.3)'
    );
    assert.match(
      internal.matTunnelPitPunch.vertexShader,
      /\n[ \t]*#endif\n/,
      'matTunnelPitPunch must place #endif on its own line (GLSL ES 3.00 §3.3)'
    );
    assert.ok(
      internal.itemInstancedByShape.plate.count >= 1,
      'Inserter held item should emit directly into shared itemInstancedByShape pool'
    );

    // Verify clean transition to proxy mode hides all batched instanced pools
    renderer.sync(engine, cx, cz, 1 / 60, 2.0, true, 4500);
    assert.equal(
      renderer.instancedMachineBatcher.getActiveDrawCallCount(),
      0,
      'Proxy altitude must hide all detailed batched instanced machine pools'
    );
  } finally {
    renderer.dispose();
  }
});

test('Capytorio3DRenderer keeps low-poly tree canopy/trunk triangle budgets and decouples cliffDirty from mining/topology bumps', () => {
  resetActiveCapytorioMapGenToDefault();
  const engine = new CapytorioFactoryEngine();
  const renderer = new Capytorio3DRenderer();
  try {
    const internal = renderer as unknown as {
      treeCanopyInstanced: THREE.InstancedMesh;
      treeTrunkInstanced: THREE.InstancedMesh;
      cliffInstanced: THREE.InstancedMesh;
      cliffScanPending: boolean;
      lastCliffClearedCliffsRev: number;
    };

    const canopyIdx = internal.treeCanopyInstanced.geometry.index;
    const canopyTris = canopyIdx
      ? canopyIdx.count / 3
      : internal.treeCanopyInstanced.geometry.attributes.position.count / 3;
    const trunkIdx = internal.treeTrunkInstanced.geometry.index;
    const trunkTris = trunkIdx
      ? trunkIdx.count / 3
      : internal.treeTrunkInstanced.geometry.attributes.position.count / 3;

    assert.ok(
      canopyTris <= 120,
      `Tree canopy geometry should stay <=120 tris for mobile GPUs (got ${canopyTris})`
    );
    assert.ok(
      trunkTris <= 64,
      `Tree trunk geometry should stay <=64 tris for mobile GPUs (got ${trunkTris})`
    );

    // Wide-frustum progressive cliff scan converges cleanly to exact headless parity
    const camX = CAPYTORIO_WORLD_ORIGIN_X;
    const camZ = CAPYTORIO_WORLD_ORIGIN_Z;
    const alt = 700;
    const cam = new THREE.PerspectiveCamera(58, 9 / 16, 0.5, 50000);
    cam.position.set(camX, alt * 0.85, camZ + alt * 0.52);
    cam.lookAt(camX, 0, camZ);
    cam.updateMatrixWorld();

    for (let i = 0; i < 120; i++) {
      renderer.sync(engine, camX, camZ, 1 / 60, 1 + i * 0.016, true, alt, cam.quaternion, 58, 947, 9 / 16, cam);
      if (!internal.cliffScanPending) break;
    }
    assert.equal(internal.cliffScanPending, false, 'Progressive wide-frustum cliff scan must converge');
    assert.notEqual(
      tryGetCachedCapytorioChunkCliffTileIndices(0, 0),
      null,
      'Origin chunk cliff indices must be cached after scan'
    );

    // Mining ore (oreDepletionRevision++ -> groundHeightRevision++) and placing belts (topologyRevision++) must NOT dirty cliffs
    const revBefore = internal.lastCliffClearedCliffsRev;
    const heightRevBefore = engine.groundHeightRevision;
    (engine as unknown as { oreDepletionRevision: number }).oreDepletionRevision += 5;
    engine.topologyRevision += 3;
    assert.notEqual(engine.groundHeightRevision, heightRevBefore, 'oreDepletionRevision advances groundHeightRevision');
    renderer.sync(engine, camX, camZ, 1 / 60, 5.0, true, alt, cam.quaternion, 58, 947, 9 / 16, cam);
    assert.equal(internal.lastCliffClearedCliffsRev, revBefore);
    assert.equal(internal.cliffScanPending, false);

    // Clearing a cliff (clearedCliffsRev++) MUST refresh cliffs
    (engine as unknown as { clearedCliffsRevision: number }).clearedCliffsRevision += 1;
    renderer.sync(engine, camX, camZ, 1 / 60, 5.1, true, alt, cam.quaternion, 58, 947, 9 / 16, cam);
    assert.equal(
      internal.lastCliffClearedCliffsRev,
      engine.clearedCliffsRev,
      'clearedCliffsRev bump must refresh cliff cache'
    );
  } finally {
    renderer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioInstancedMachineBatcher falls back safely to activeMachineGroups for negative-scale flipped fluid buildings', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('chemical_plant', 1);
  assert.equal(engine.placeMachine('chemical_plant', 4, 4, 0).ok, true);
  const chem = engine.getMachineAt(4, 4)!;
  chem.flipped = true;

  const renderer = new Capytorio3DRenderer();
  try {
    renderer.sync(
      engine,
      CAPYTORIO_WORLD_ORIGIN_X + 4 * CAPYTORIO_TILE_SIZE,
      CAPYTORIO_WORLD_ORIGIN_Z + 4 * CAPYTORIO_TILE_SIZE,
      1 / 60,
      1.0,
      true,
      32
    );
    const k = tileKey(4, 4);
    assert.equal(
      renderer.instancedMachineBatcher.hasMachine(k),
      false,
      'Flipped fluid building must not be pushed into positive-determinant InstancedMesh'
    );
    const activeGroups = (renderer as unknown as { activeMachineGroups: Map<string, THREE.Group> })
      .activeMachineGroups;
    assert.ok(activeGroups.has(k), 'Flipped fluid building falls back cleanly to activeMachineGroups');
  } finally {
    renderer.dispose();
  }
});
