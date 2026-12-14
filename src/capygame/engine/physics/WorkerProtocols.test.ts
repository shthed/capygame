import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PHYSICS_SAB_FLOAT_COUNT } from './PhysicsTypes';
import { DEFAULT_CAPYTORIO_MAP_GEN_CONFIG } from '../../capytorio/core/CapytorioMapExchangeCodec';

interface MockWorkerScope {
  onmessage: ((ev: { data: any }) => any) | null;
  posted: Array<{ data: any; transfer?: unknown[] }>;
  postMessage: (data: any, transfer?: unknown[]) => void;
}

function createMockWorkerScope(): MockWorkerScope {
  const posted: Array<{ data: any; transfer?: unknown[] }> = [];
  const scope = Object.create(globalThis) as MockWorkerScope;
  scope.onmessage = null;
  scope.posted = posted;
  scope.postMessage = (data: any, transfer?: unknown[]) => {
    posted.push({ data, transfer });
  };
  return scope;
}

function createMockIndexedDb(failWrites: boolean = false) {
  const storeData = new Map<number, any>();
  const mockDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => ({}),
    close: () => {},
    onversionchange: null as any,
    onclose: null as any,
    transaction: () => {
      const tx: any = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          put: (record: any) => {
            if (failWrites) {
              queueMicrotask(() => tx.onerror?.());
              return;
            }
            storeData.set(record.rev, record);
            queueMicrotask(() => tx.oncomplete?.());
          },
          getAllKeys: () => {
            const req: any = { result: Array.from(storeData.keys()), onsuccess: null };
            queueMicrotask(() => {
              req.onsuccess?.();
              tx.oncomplete?.();
            });
            return req;
          },
          delete: (key: number) => {
            storeData.delete(key);
          },
          clear: () => {
            storeData.clear();
            queueMicrotask(() => tx.oncomplete?.());
          },
        }),
      };
      return tx;
    },
  };

  return {
    storeData,
    indexedDB: {
      open: () => {
        const req: any = {
          result: mockDb,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
    },
  };
}

describe('WorkerProtocols — Off-thread Web Worker message handlers', () => {
  it('pbrTextureBaker.worker bakes surface and special textures with zero-copy Transferable ArrayBuffers', async () => {
    const origSelf = (globalThis as any).self;
    const scope = createMockWorkerScope();
    try {
      (globalThis as any).self = scope;
      await import(`../gpu/pbrTextureBaker.worker.ts?t=${Date.now()}`);
      assert.ok(typeof scope.onmessage === 'function', 'worker must register self.onmessage');

      // Surface bake (normal + ORM)
      scope.onmessage!({
        data: { type: 'bake_surface', jobId: 7, generation: 2, kind: 'grass', size: 16 },
      });
      assert.equal(scope.posted.length, 1);
      const surfMsg = scope.posted[0].data;
      assert.equal(surfMsg.type, 'baked_ready');
      assert.equal(surfMsg.jobId, 7);
      assert.equal(surfMsg.generation, 2);
      assert.equal(surfMsg.target, 'surface');
      assert.equal(surfMsg.size, 16);
      assert.equal(surfMsg.normalBytes.byteLength, 16 * 16 * 4);
      assert.ok(surfMsg.ormBytes && surfMsg.ormBytes.byteLength === 16 * 16 * 4);
      assert.ok((scope.posted[0].transfer?.length ?? 0) >= 2);

      // Special bake (water ripple normal only)
      scope.onmessage!({
        data: { type: 'bake_special', jobId: 8, generation: 2, kind: 'water_ripple', size: 16 },
      });
      assert.equal(scope.posted.length, 2);
      const specMsg = scope.posted[1].data;
      assert.equal(specMsg.target, 'special');
      assert.equal(specMsg.normalBytes.byteLength, 16 * 16 * 4);
      assert.equal(specMsg.ormBytes, null);
      assert.equal(specMsg.albedoBytes, null);
      assert.equal(scope.posted[1].transfer?.length, 1);
    } finally {
      if (origSelf === undefined) delete (globalThis as any).self;
      else (globalThis as any).self = origSelf;
    }
  });

  it('factorySave.worker stages inline JSON, overflows large saves to IDB, prunes old revisions, and handles serialization errors', async () => {
    const origSelf = (globalThis as any).self;
    const origIdb = (globalThis as any).indexedDB;
    const scope = createMockWorkerScope();
    const mockIdb = createMockIndexedDb(false);

    try {
      (globalThis as any).self = scope;
      (globalThis as any).indexedDB = mockIdb.indexedDB;
      await import(`../../services/factorySave.worker.ts?t=${Date.now()}`);
      assert.ok(typeof scope.onmessage === 'function');

      // 1. Small inline snapshot returns factoryJson without overflowing
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 1,
          rev: 10,
          tabId: 'tab-a',
          updatedAtMs: 1000,
          machineCount: 3,
          overflowThresholdBytes: 10_000,
          factorySnapshot: { machines: [1, 2, 3] },
        },
      });
      assert.equal(scope.posted[0].data.ok, true);
      assert.equal(scope.posted[0].data.overflowed, false);
      assert.equal(scope.posted[0].data.factoryJson, '{"machines":[1,2,3]}');

      // 2. Forced IDB overflow writes revision 11 and 12 to IndexedDB
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 2,
          rev: 11,
          tabId: 'tab-a',
          updatedAtMs: 2000,
          machineCount: 5,
          overflowThresholdBytes: 10,
          factorySnapshot: { payload: 'x'.repeat(64) },
          forceIdb: true,
        },
      });
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 3,
          rev: 12,
          tabId: 'tab-a',
          updatedAtMs: 3000,
          machineCount: 6,
          overflowThresholdBytes: 10,
          factorySnapshot: { payload: 'y'.repeat(64) },
          forceIdb: true,
        },
      });
      assert.equal(scope.posted[1].data.overflowed, true);
      assert.equal(scope.posted[1].data.ok, true);
      assert.equal(mockIdb.storeData.size, 2);

      // 3. Prune keeps only rev 12
      await scope.onmessage!({ data: { type: 'prune_revisions', requestId: 4, keepRev: 12 } });
      assert.deepEqual(Array.from(mockIdb.storeData.keys()), [12]);
      assert.equal(scope.posted[3].data.type, 'ack');
      assert.equal(scope.posted[3].data.ok, true);

      // 4. Circular reference fails gracefully with ok: false
      const circular: any = {};
      circular.self = circular;
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 5,
          rev: 13,
          tabId: 'tab-a',
          updatedAtMs: 4000,
          machineCount: 0,
          overflowThresholdBytes: 1000,
          factorySnapshot: circular,
        },
      });
      assert.equal(scope.posted[4].data.ok, false);
      assert.equal(scope.posted[4].data.bytes, 0);

      // 5. Clear all empties IDB store
      await scope.onmessage!({ data: { type: 'clear_all', requestId: 6 } });
      assert.equal(mockIdb.storeData.size, 0);
      assert.equal(scope.posted[5].data.ok, true);
    } finally {
      if (origSelf === undefined) delete (globalThis as any).self;
      else (globalThis as any).self = origSelf;
      if (origIdb === undefined) delete (globalThis as any).indexedDB;
      else (globalThis as any).indexedDB = origIdb;
    }
  });

  it('capytorioTerrain.worker discards stale revisions and bakes gameplay chunks & WorldGen previews', async () => {
    const origSelf = (globalThis as any).self;
    const scope = createMockWorkerScope();

    try {
      (globalThis as any).self = scope;
      await import(`../../capytorio/workers/capytorioTerrain.worker.ts?t=${Date.now()}`);
      assert.ok(typeof scope.onmessage === 'function');

      const config = { ...DEFAULT_CAPYTORIO_MAP_GEN_CONFIG, seed: 4242 };

      // 1. Work sent before set_config must be ignored safely
      scope.onmessage!({
        data: { type: 'bake_gameplay_chunk', revision: 1, planetId: 'capys_world', cx: 0, cy: 0 },
      });
      assert.equal(scope.posted.length, 0);

      // 2. Configure revision 2
      scope.onmessage!({
        data: { type: 'set_config', revision: 2, planetId: 'capys_world', config },
      });

      // 3. Stale revision 1 is discarded immediately
      scope.onmessage!({
        data: { type: 'bake_gameplay_chunk', revision: 1, planetId: 'capys_world', cx: 0, cy: 0 },
      });
      assert.equal(scope.posted.length, 0);

      // 4. Matching revision 2 bakes a valid 32x32 gameplay chunk with Transferable buffers
      scope.onmessage!({
        data: { type: 'bake_gameplay_chunk', revision: 2, planetId: 'capys_world', cx: 0, cy: 0 },
      });
      assert.equal(scope.posted.length, 1);
      const chunkMsg = scope.posted[0].data;
      assert.equal(chunkMsg.type, 'gameplay_chunk_ready');
      assert.equal(chunkMsg.revision, 2);
      assert.equal(chunkMsg.tileIds.length, 32 * 32);
      assert.equal(chunkMsg.resKind.length, 32 * 32);
      assert.equal(chunkMsg.cliffMask.length, 32 * 32);
      assert.equal(chunkMsg.cliffTerrace.length, 32 * 32);
      assert.equal(chunkMsg.cliffTerraceWeight.length, 32 * 32);
      assert.ok((scope.posted[0].transfer?.length ?? 0) >= 8);

      // 5. WorldGen preview runs independently of activeRevision
      scope.onmessage!({
        data: {
          type: 'bake_worldgen_preview',
          requestId: 99,
          planetId: 'capys_world',
          config,
          scale: 4,
          chunksPerAxis: 2,
        },
      });
      assert.equal(scope.posted.length, 2);
      const prevMsg = scope.posted[1].data;
      assert.equal(prevMsg.type, 'worldgen_preview_ready');
      assert.equal(prevMsg.requestId, 99);
      assert.equal(prevMsg.rgba.byteLength, prevMsg.size * prevMsg.size * 4);

      // 6. Resource chunk batch scan rejects stale revisions and returns packed transferable buffers
      scope.onmessage!({
        data: {
          type: 'scan_resource_chunks',
          revision: 1,
          planetId: 'capys_world',
          chunkCoords: new Int32Array([0, 0, 1, 0]),
        },
      });
      assert.equal(scope.posted.length, 2);

      scope.onmessage!({
        data: {
          type: 'scan_resource_chunks',
          revision: 2,
          planetId: 'capys_world',
          chunkCoords: new Int32Array([0, 0, 1, 0]),
        },
      });
      assert.equal(scope.posted.length, 3);
      const scanMsg = scope.posted[2].data;
      assert.equal(scanMsg.type, 'resource_chunks_ready');
      assert.equal(scanMsg.revision, 2);
      assert.equal(scanMsg.planetId, 'capys_world');
      assert.equal(scanMsg.chunkMeta.length, 6);
      assert.ok(scanMsg.packedEntries instanceof Int32Array);
      assert.equal(scanMsg.packedEntries.length % 3, 0);
      assert.equal(scope.posted[2].transfer?.length, 2);
    } finally {
      if (origSelf === undefined) delete (globalThis as any).self;
      else (globalThis as any).self = origSelf;
    }
  });

  it('physics.worker initializes Rapier WASM, steps transferable and SharedArrayBuffer transports, and guards NaN dt', async () => {
    const origSelf = (globalThis as any).self;
    const scope = createMockWorkerScope();

    try {
      (globalThis as any).self = scope;
      await import(`./physics.worker.ts?t=${Date.now()}`);
      assert.ok(typeof scope.onmessage === 'function');

      // 1. Transferable worker mode init
      await scope.onmessage!({
        data: {
          type: 'init',
          colliders: {
            circles: [{ wx: 4, wz: 4, radius: 1.0, height: 2.0, restitution: 0.4 }],
            boxes: [
              {
                wx: -4,
                wy: 1,
                wz: 4,
                halfX: 1,
                halfY: 1,
                halfZ: 1,
                restitution: 0.2,
                friction: 0.6,
              },
            ],
          },
        },
      });
      assert.equal(scope.posted[0].data.type, 'ready');
      assert.equal(scope.posted[0].data.wasmReady, true);
      assert.equal(scope.posted[0].data.transportMode, 'transferable_worker');
      assert.ok(scope.posted[0].data.rigidBodyCount >= 4);
      assert.ok(scope.posted[0].data.staticColliderCount >= 6);

      // 2. Step with NaN dt safely echoes transferable buffer back with 0 stepDurationMs
      const pingBuf = new Float32Array(PHYSICS_SAB_FLOAT_COUNT);
      await scope.onmessage!({
        data: {
          type: 'step',
          dt: Number.NaN,
          heroWx: 0,
          heroWy: 0,
          heroWz: 0,
          hammerAngles: [0, 0],
          transferBuf: pingBuf,
        },
      });
      assert.equal(scope.posted[1].data.type, 'stepped');
      assert.equal(scope.posted[1].data.stepDurationMs, 0);
      assert.equal(scope.posted[1].data.transferBuf, pingBuf);

      // 3. Valid 16ms step updates snapshot buffer and transfers it back
      await scope.onmessage!({
        data: {
          type: 'step',
          dt: 0.016,
          heroWx: 76,
          heroWy: 1,
          heroWz: 42,
          hammerAngles: [0.5, -0.5],
          transferBuf: pingBuf,
        },
      });
      assert.equal(scope.posted[2].data.type, 'stepped');
      assert.ok(Number.isFinite(scope.posted[2].data.seeSawTilt0));
      assert.equal(scope.posted[2].data.transferBuf[25], 1); // 1 substep for 16ms

      // 4. SharedArrayBuffer seqlock mode publishes even sequence number
      const sab = new SharedArrayBuffer(PHYSICS_SAB_FLOAT_COUNT * 4);
      await scope.onmessage!({
        data: {
          type: 'init',
          sharedBuffer: sab,
          colliders: { circles: [], boxes: [] },
        },
      });
      assert.equal(scope.posted[3].data.transportMode, 'shared_array_buffer');
      await scope.onmessage!({
        data: {
          type: 'step',
          dt: 0.032,
          heroWx: 76,
          heroWy: 1,
          heroWz: 42,
          hammerAngles: [1.0, 1.0],
        },
      });
      const sabInt32 = new Int32Array(sab);
      assert.equal(Atomics.load(sabInt32, 0), 2, 'Seqlock counter must advance by 2 (even/committed)');
      assert.equal(Atomics.load(sabInt32, 6), 2, '32ms dt must run 2 substeps');
    } finally {
      if (origSelf === undefined) delete (globalThis as any).self;
      else (globalThis as any).self = origSelf;
    }
  });
});
