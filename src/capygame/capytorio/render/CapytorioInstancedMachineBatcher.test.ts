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

test('CapytorioInstancedMachineBatcher skips static GPU uploads on stationary camera frames while keeping dynamic animation and spatial chunk culling accurate', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.freeBuildMode = true;

  assert.equal(engine.placeMachine('substation', 0, 0, 0).ok, true);
  assert.equal(engine.placeMachine('solar_panel', -4, 0, 0).ok, true);
  assert.equal(engine.placeMachine('small_electric_pole', 4, 2, 0).ok, true);
  assert.equal(engine.placeMachine('steel_chest', 6, 2, 0).ok, true);
  assert.equal(engine.placeMachine('inserter', 7, 2, 1).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_1', 9, 2, 0).ok, true);
  assert.equal(engine.placeMachine('splitter', 12, 2, 1).ok, true);
  assert.equal(engine.placeMachine('underground_belt', 14, 2, 1).ok, true);
  assert.equal(engine.placeMachine('assembling_machine_2', 4, 8, 0).ok, true);

  const renderer = new Capytorio3DRenderer();
  try {
    const camX = CAPYTORIO_WORLD_ORIGIN_X + 7 * CAPYTORIO_TILE_SIZE;
    const camZ = CAPYTORIO_WORLD_ORIGIN_Z + 4 * CAPYTORIO_TILE_SIZE;
    const alt = 42;
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 2000);
    cam.position.set(camX, alt * 0.82, camZ + alt * 0.55);
    cam.lookAt(camX, 0, camZ);
    cam.updateMatrixWorld();

    // Frame 1: full emission populates both static and dynamic pools
    renderer.sync(engine, camX, camZ, 1 / 60, 1.0, true, alt, cam.quaternion, 50, 720, 16 / 9, cam);

    const poleKey = tileKey(4, 2);
    const chestKey = tileKey(6, 2);
    const insKey = tileKey(7, 2);
    const asmKey = tileKey(9, 2);
    const asm2Key = tileKey(4, 8);

    assert.equal(renderer.instancedMachineBatcher.hasMachine(poleKey), true, 'Pole batched on frame 1');
    assert.equal(renderer.instancedMachineBatcher.hasMachine(chestKey), true, 'Chest batched on frame 1');
    assert.equal(renderer.instancedMachineBatcher.hasMachine(insKey), true, 'Inserter batched on frame 1');
    assert.equal(renderer.instancedMachineBatcher.hasMachine(asmKey), true, 'Assembler batched on frame 1');
    assert.equal(renderer.instancedMachineBatcher.hasMachine(asm2Key), true, 'Unflipped assembling_machine_2 batched on frame 1');

    const batcherInternal = renderer.instancedMachineBatcher as unknown as {
      staticPools: Array<{ mesh: THREE.InstancedMesh; count: number }>;
      dynamicPools: Array<{ mesh: THREE.InstancedMesh; count: number }>;
    };
    assert.ok(batcherInternal.staticPools.length > 0, 'Batcher must maintain staticPools');
    assert.ok(batcherInternal.dynamicPools.length > 0, 'Batcher must maintain dynamicPools');

    // Verify all emitted matrices have positive determinant (emitPartMulBaseY affine parity)
    // and snapshot Three.js BufferAttribute.version (incremented by `.needsUpdate = true`)
    const mat = new THREE.Matrix4();
    let staticInstancesCount = 0;
    const staticVersionsBefore = new Map<THREE.InstancedMesh, number>();
    for (const pool of batcherInternal.staticPools) {
      staticInstancesCount += pool.count;
      for (let i = 0; i < pool.count; i++) {
        pool.mesh.getMatrixAt(i, mat);
        assert.ok(mat.determinant() > 0, 'Static batched matrix must have strictly positive determinant');
      }
      staticVersionsBefore.set(pool.mesh, pool.mesh.instanceMatrix.version);
    }
    assert.ok(staticInstancesCount > 0, 'Static pools must contain emitted machine parts');

    const dynamicVersionsBefore = new Map<THREE.InstancedMesh, number>();
    for (const pool of batcherInternal.dynamicPools) {
      dynamicVersionsBefore.set(pool.mesh, pool.mesh.instanceMatrix.version);
    }

    const rendererInternal = renderer as unknown as {
      inserterDropArrowInstanced: THREE.InstancedMesh;
      activeMachineGroups: Map<string, THREE.Group>;
    };
    const dropArrowVerBefore = rendererInternal.inserterDropArrowInstanced.instanceMatrix.version;

    // Frame 2: identical camera -> skipStaticEmit fast path leaves static GPU buffers untouched
    renderer.sync(engine, camX, camZ, 1 / 60, 1.05, true, alt, cam.quaternion, 50, 720, 16 / 9, cam);

    for (const pool of batcherInternal.staticPools) {
      assert.equal(
        pool.mesh.instanceMatrix.version,
        staticVersionsBefore.get(pool.mesh),
        'Stationary camera frame must not re-upload static instanced buffers'
      );
    }
    assert.equal(
      rendererInternal.inserterDropArrowInstanced.instanceMatrix.version,
      dropArrowVerBefore,
      'Stationary frame must not rebuild inserter drop arrows'
    );
    const anyDynamicUpdated = batcherInternal.dynamicPools.some(
      (p) => p.count > 0 && p.mesh.instanceMatrix.version > (dynamicVersionsBefore.get(p.mesh) ?? -1)
    );
    assert.equal(anyDynamicUpdated, true, 'Dynamic animated pools must still update on stationary frames');

    // Verify inserter base pedestal pools are static and remain visible with count > 0 on stationary Frame 2
    const insDebug = renderer.instancedMachineBatcher.getMachineDebugState(insKey);
    assert.ok(insDebug !== null, 'Inserter debug state must be available on stationary frames');
    const inserterEntry = (
      renderer.instancedMachineBatcher as unknown as {
        templates: Map<string, { mode: string; baseParts?: Array<{ mesh: THREE.InstancedMesh; isStaticPool: boolean; count: number }> }>;
      }
    ).templates.get(insDebug!.meshKey);
    assert.ok(
      inserterEntry && inserterEntry.mode === 'inserter' && inserterEntry.baseParts && inserterEntry.baseParts.length > 0,
      'Inserter template must expose static baseParts'
    );
    for (const bp of inserterEntry.baseParts) {
      assert.equal(bp.isStaticPool, true, 'Inserter baseParts must live in staticPools');
      assert.ok(bp.mesh.visible && bp.mesh.count > 0, 'Inserter base pedestal must remain visible on stationary frames');
    }

    // Metadata and debug queries remain valid on skipped-static frames
    assert.equal(renderer.instancedMachineBatcher.hasMachine(poleKey), true);
    assert.equal(renderer.instancedMachineBatcher.hasMachine(insKey), true);
    assert.ok(renderer.instancedMachineBatcher.getMachineDebugState(insKey) !== null);

    // Frame 3: live camera pan triggers static refresh cleanly
    cam.position.x += 2.5;
    cam.lookAt(camX + 2.5, 0, camZ);
    cam.updateMatrixWorld();
    renderer.sync(engine, camX + 2.5, camZ, 1 / 60, 1.1, true, alt, cam.quaternion, 50, 720, 16 / 9, cam);
    const anyStaticUpdatedOnPan = batcherInternal.staticPools.some(
      (p) => p.count > 0 && p.mesh.instanceMatrix.version > (staticVersionsBefore.get(p.mesh) ?? -1)
    );
    assert.equal(anyStaticUpdatedOnPan, true, 'Camera movement must refresh static instanced pools');

    // Frame 4: live flip of fluid-capable assembling_machine_2 on a STATIONARY camera (no topologyRevision bump, no pan!)
    const asm2 = engine.getMachineAt(4, 8)!;
    asm2.flipped = true;
    renderer.sync(engine, camX + 2.5, camZ, 1 / 60, 1.15, true, alt, cam.quaternion, 50, 720, 16 / 9, cam);
    assert.equal(
      renderer.instancedMachineBatcher.hasMachine(asm2Key),
      false,
      'Live-flipped assembling_machine_2 leaves instanced batcher even on stationary camera'
    );
    assert.equal(
      rendererInternal.activeMachineGroups.has(asm2Key),
      true,
      'Live-flipped assembling_machine_2 moves to activeMachineGroups even on stationary camera'
    );

    // Frame 5: unflipping back to false on a STATIONARY camera restores it cleanly to the instanced batcher
    asm2.flipped = false;
    renderer.sync(engine, camX + 2.5, camZ, 1 / 60, 1.2, true, alt, cam.quaternion, 50, 720, 16 / 9, cam);
    assert.equal(
      renderer.instancedMachineBatcher.hasMachine(asm2Key),
      true,
      'Live-unflipped assembling_machine_2 returns to instanced batcher on stationary camera'
    );
    assert.equal(
      rendererInternal.activeMachineGroups.has(asm2Key),
      false,
      'Live-unflipped assembling_machine_2 releases fallback THREE.Group on stationary camera'
    );
  } finally {
    renderer.dispose();
  }
});

test('Merged static sub-part pools cut draw calls by >=40% and emit 1-draw-call baked contact shadow AO decals per machine', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.addPocketItem('inserter', 20);
  engine.addPocketItem('small_electric_pole', 20);
  engine.addPocketItem('assembling_machine_1', 6);
  engine.addPocketItem('electric_furnace', 6);
  engine.addPocketItem('electric_mining_drill', 4);
  engine.addPocketItem('wooden_chest', 6);
  engine.addPocketItem('splitter', 4);
  engine.addPocketItem('underground_belt', 4);

  let placed = 0;
  for (let i = 0; i < 20; i++) {
    if (engine.placeMachine('inserter', -12 + i, -8, 0).ok) placed++;
    if (engine.placeMachine('small_electric_pole', -12 + i, -6, 0).ok) placed++;
  }
  for (let i = 0; i < 6; i++) {
    if (engine.placeMachine('wooden_chest', -12 + i, -4, 0).ok) placed++;
    if (engine.placeMachine('assembling_machine_1', -12 + i * 4, 0, 0).ok) placed++;
    if (engine.placeMachine('electric_furnace', -12 + i * 4, 5, 0).ok) placed++;
  }
  for (let i = 0; i < 4; i++) {
    if (engine.placeMachine('electric_mining_drill', -12 + i * 4, 10, 0).ok) placed++;
    if (engine.placeMachine('splitter', -12 + i * 4, 15, 0).ok) placed++;
    if (engine.placeMachine('underground_belt', -12 + i * 3, 18, 1).ok) placed++;
  }

  const renderer = new Capytorio3DRenderer();
  try {
    renderer.sync(engine, capytorioGridToWorldX(0), capytorioGridToWorldZ(0), 1 / 60, 1.0, true, 40);
    const activeCount = renderer.instancedMachineBatcher.getActiveCount();
    assert.equal(activeCount, placed);
    assert.equal(
      renderer.instancedMachineBatcher.getContactShadowCount(),
      activeCount,
      'Baked contact shadow AO decal pool must emit 1 decal per batched machine'
    );
    const activeDraws = renderer.instancedMachineBatcher.getActiveDrawCallCount();
    assert.ok(
      activeDraws <= 45,
      `Merged static sub-part pools should hold full mixed factory <=45 draw calls (got ${activeDraws})`
    );
    // Verify at least one merged vertex-colored static pool exists
    const hasMergedVcPool = renderer.instancedMachineBatcher
      .getInstancedMeshes()
      .some((m) => m.geometry.attributes.color !== undefined);
    assert.equal(
      hasMergedVcPool,
      true,
      'Merged static pools must bake vertex colors into combined sub-part geometries'
    );
  } finally {
    renderer.dispose();
  }
});

test('16x16 LRU Prop Chunk Cache time-slices camera pan baking (<=2 chunks/frame), converges cleanly, and invalidates on tree chop', () => {
  resetActiveCapytorioMapGenToDefault();
  const engine = new CapytorioFactoryEngine();
  const renderer = new Capytorio3DRenderer();
  try {
    const camX = CAPYTORIO_WORLD_ORIGIN_X;
    const camZ = CAPYTORIO_WORLD_ORIGIN_Z;
    const alt = 48;
    const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.5, 5000);
    cam.position.set(camX, alt * 0.85, camZ + alt * 0.52);
    cam.lookAt(camX, 0, camZ);
    cam.updateMatrixWorld();

    let maxBakedInOneFrame = 0;
    let framesToConverge = 0;
    for (let f = 0; f < 80; f++) {
      renderer.sync(engine, camX, camZ, 1 / 60, 1 + f * 0.016, true, alt, cam.quaternion, 58, 900, 16 / 9, cam);
      const st = renderer.getPropChunkCacheStats();
      if (st.lastBakedCount > maxBakedInOneFrame) maxBakedInOneFrame = st.lastBakedCount;
      framesToConverge++;
      if (!st.pending) break;
    }
    const converged = renderer.getPropChunkCacheStats();
    assert.equal(converged.pending, false, 'Progressive 16x16 prop chunk scan must converge');
    assert.ok(
      maxBakedInOneFrame <= 2,
      `Camera pan prop baker must bake <=2 chunks/frame (got ${maxBakedInOneFrame})`
    );
    assert.ok(converged.cachedChunks > 0, 'Visible 16x16 prop chunks must be cached');

    // Stationary frame after convergence must bake 0 chunks
    renderer.sync(engine, camX, camZ, 1 / 60, 5.0, true, alt, cam.quaternion, 58, 900, 16 / 9, cam);
    assert.equal(renderer.getPropChunkCacheStats().lastBakedCount, 0, 'Stationary frame bakes 0 chunks');

    // Chopping a tree invalidates topologyRevision and drops tree count cleanly after convergence
    let treeGx = 0;
    let treeGz = 0;
    let foundTree = false;
    for (let r = 1; r <= 30 && !foundTree; r++) {
      for (let gx = -r; gx <= r && !foundTree; gx++) {
        for (let gz = -r; gz <= r && !foundTree; gz++) {
          if (engine.hasTreeAt(gx, gz)) {
            treeGx = gx;
            treeGz = gz;
            foundTree = true;
          }
        }
      }
    }
    if (foundTree) {
      const treesBefore = converged.treeCount;
      assert.equal(engine.harvestTreeAt(treeGx, treeGz), true);
      for (let f = 0; f < 80; f++) {
        renderer.sync(engine, camX, camZ, 1 / 60, 6 + f * 0.016, true, alt, cam.quaternion, 58, 900, 16 / 9, cam);
        if (!renderer.getPropChunkCacheStats().pending) break;
      }
      assert.ok(
        renderer.getPropChunkCacheStats().treeCount < treesBefore,
        'Chopping a tree must invalidate prop chunk cache and reduce rendered tree count'
      );
    }
    assert.ok(framesToConverge >= 1);
  } finally {
    renderer.dispose();
    resetActiveCapytorioMapGenToDefault();
  }
});

test('CapytorioGpuBeltItemRenderer patches vertex shader with uBeltTimeSec/aBeltMotion/aBeltPhaseBounds and skips GPU uploads on steady frames', () => {
  const engine = new CapytorioFactoryEngine();
  engine.resetToBlankStarterField();
  engine.useGapEncodedBelts = true;
  engine.addPocketItem('transport_belt', 12);
  for (let x = 0; x < 10; x++) {
    assert.equal(engine.placeMachine('transport_belt', x, 0, 1).ok, true);
  }
  engine.getMachineAt(0, 0)!.beltItems.push(
    { item: 'iron_plate', progress: 0.2, lane: 0 },
    { item: 'copper_plate', progress: 0.4, lane: 1 }
  );
  // Step once to initialize gap transport line state
  engine.step(1 / 60);

  const renderer = new Capytorio3DRenderer();
  try {
    const cx = capytorioGridToWorldX(5);
    const cz = capytorioGridToWorldZ(0);
    renderer.sync(engine, cx, cz, 1 / 60, 1.0, true, 32);

    const stats1 = renderer.gpuBeltItemRenderer.getStats();
    assert.equal(stats1.activeItemCount, 2, 'Steady straight belt items must route to GPU belt item pools');
    assert.equal(stats1.uploadCount, 1);

    // Verify shader patch injects uBeltTimeSec, aBeltMotion, aBeltPhaseBounds and preserves aTintMask
    const mats = renderer.gpuBeltItemRenderer.getMaterials();
    assert.ok(mats.length >= 1, 'Expected at least 1 active GPU belt item material');
    const mockShader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <color_pars_vertex>\n#include <color_vertex>\n#include <project_vertex>',
      fragmentShader: '',
    };
    mats[0].onBeforeCompile(mockShader as any, {} as any);
    assert.ok(mockShader.uniforms.uBeltTimeSec, 'Shader must bind uBeltTimeSec uniform');
    assert.match(mockShader.vertexShader, /uniform float uBeltTimeSec;/);
    assert.match(mockShader.vertexShader, /attribute vec4 aBeltMotion;/);
    assert.match(mockShader.vertexShader, /attribute vec2 aBeltPhaseBounds;/);
    assert.match(mockShader.vertexShader, /attribute float aTintMask;/);

    // Verify matching animated customDepthMaterial is attached for shadow passes
    const gpuMesh = renderer.gpuBeltItemRenderer.root.children[0] as THREE.InstancedMesh;
    assert.ok(gpuMesh && gpuMesh.customDepthMaterial, 'GPU belt InstancedMesh must bind animated customDepthMaterial');
    const mockDepthShader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\n#include <project_vertex>',
      fragmentShader: '',
    };
    gpuMesh.customDepthMaterial.onBeforeCompile(mockDepthShader as any, {} as any);
    assert.match(mockDepthShader.vertexShader, /uniform float uBeltTimeSec;/);
    assert.match(mockDepthShader.vertexShader, /attribute vec4 aBeltMotion;/);

    // Step simulation steadily (items gliding mid-belt without enter/leave/stall event)
    engine.step(1 / 60);
    renderer.sync(engine, cx, cz, 1 / 60, 1.016, true, 32);
    const stats2 = renderer.gpuBeltItemRenderer.getStats();
    assert.equal(
      stats2.uploadCount,
      stats1.uploadCount,
      'Steady straight-belt motion frame must skip GPU instance buffer re-upload'
    );
    assert.ok(
      stats2.skippedUploadFrames >= 1,
      'Steady frame must increment skippedUploadFrames while advancing uBeltTimeSec'
    );
    assert.ok(stats2.uniformTimeSec > stats1.uniformTimeSec, 'uBeltTimeSec uniform must advance with simElapsedSec');

    // Disposing GPU belt item renderer must preserve shared baseGeo attributes (no VBO destruction!)
    const sharedPosAttr = (renderer as unknown as { itemGeosByShape: Record<string, THREE.BufferGeometry> }).itemGeosByShape.plate.getAttribute('position');
    renderer.gpuBeltItemRenderer.dispose();
    assert.equal(
      (renderer as unknown as { itemGeosByShape: Record<string, THREE.BufferGeometry> }).itemGeosByShape.plate.getAttribute('position'),
      sharedPosAttr,
      'Disposing GPU belt pools must detach shared baseGeo attributes instead of destroying shared VBOs'
    );
  } finally {
    renderer.dispose();
  }
});

