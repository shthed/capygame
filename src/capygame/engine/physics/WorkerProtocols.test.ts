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
  const stores = new Map<string, Map<any, any>>([
    ['revision_manifests', new Map()],
    ['compressed_blobs', new Map()],
  ]);
  const getStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  const mockDb = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      getStore(name);
      return {};
    },
    deleteObjectStore: (name: string) => {
      stores.delete(name);
    },
    close: () => {},
    onversionchange: null as any,
    onclose: null as any,
    transaction: () => {
      const tx: any = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        _scheduled: false,
        _scheduleComplete() {
          if (this._scheduled) return;
          this._scheduled = true;
          setTimeout(() => {
            if (failWrites) {
              this.onerror?.();
            } else {
              this.oncomplete?.();
            }
          }, 0);
        },
        objectStore: (storeName: string) => {
          const map = getStore(storeName);
          return {
            put: (record: any) => {
              const key = storeName === 'revision_manifests' ? record.rev : record.hash;
              if (!failWrites) {
                map.set(key, record);
              }
              tx._scheduleComplete();
            },
            get: (key: any) => {
              const req: any = { result: map.get(key), onsuccess: null, onerror: null };
              queueMicrotask(() => {
                req.onsuccess?.();
              });
              return req;
            },
            getAll: () => {
              const req: any = { result: Array.from(map.values()), onsuccess: null, onerror: null };
              queueMicrotask(() => {
                req.onsuccess?.();
              });
              tx._scheduleComplete();
              return req;
            },
            getAllKeys: () => {
              const req: any = { result: Array.from(map.keys()), onsuccess: null, onerror: null };
              queueMicrotask(() => {
                req.onsuccess?.();
              });
              tx._scheduleComplete();
              return req;
            },
            delete: (key: any) => {
              map.delete(key);
              tx._scheduleComplete();
            },
            clear: () => {
              map.clear();
              tx._scheduleComplete();
            },
          };
        },
      };
      return tx;
    },
  };

  return {
    manifests: getStore('revision_manifests'),
    blobs: getStore('compressed_blobs'),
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

  it('factorySave.worker stages inline JSON, overflows gzipped per-surface blobs to IDB v2, supports delta saves, prunes rev < keepRev atomically, and handles errors', async () => {
    const origSelf = (globalThis as any).self;
    const origIdb = (globalThis as any).indexedDB;
    const scope = createMockWorkerScope();
    const mockIdb = createMockIndexedDb(false);

    const makeEnvelope = (beltCount: number, lavaCount: number = 0) => ({
      format: 'capytorio-save-envelope' as const,
      schemaVersion: 2 as const,
      meta: {
        savedAtMs: 1000,
        totalMachineCount: beltCount + lavaCount,
        surfaceIds: lavaCount > 0 ? ['capys_world', 'lava_world'] : ['capys_world'],
        requiredTiers: { rails: false, space: false, planets: lavaCount > 0 ? ['lava_world'] : [] },
      },
      universe: { activeSurfaceId: 'capys_world', physicalSurfaceId: 'capys_world' },
      player: {
        pocketItems: { iron_plate: 10 },
        unlockedTechs: [],
        activeTechId: null,
        techDelivered: {},
        rocketLaunches: 0,
        totalProduced: 0,
        score: 0,
      },
      surfaces: {
        capys_world: {
          surfaceId: 'capys_world',
          mapGen: { seed: 1 },
          machines: Array.from({ length: beltCount }, (_, i) => ({
            type: 'belt',
            gx: i,
            gz: 0,
            dir: 1,
          })),
        },
        ...(lavaCount > 0
          ? {
              lava_world: {
                surfaceId: 'lava_world',
                mapGen: { seed: 1 },
                machines: Array.from({ length: lavaCount }, (_, i) => ({
                  type: 'belt',
                  gx: i,
                  gz: 2,
                  dir: 1,
                })),
              },
            }
          : {}),
      },
    });

    try {
      (globalThis as any).self = scope;
      (globalThis as any).indexedDB = mockIdb.indexedDB;
      await import(`../../services/factorySave.worker.ts?t=${Date.now()}`);
      assert.ok(typeof scope.onmessage === 'function');

      // 1. Small inline snapshot returns factoryJson without overflowing
      const smallEnv = makeEnvelope(2);
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 1,
          rev: 10,
          tabId: 'tab-a',
          updatedAtMs: 1000,
          machineCount: 2,
          overflowThresholdBytes: 64_000,
          factorySnapshot: smallEnv,
        },
      });
      assert.equal(scope.posted[0].data.ok, true);
      assert.equal(scope.posted[0].data.overflowed, false);
      assert.equal(scope.posted[0].data.factoryJson, JSON.stringify(smallEnv));

      // 2. Forced IDB overflow writes gzipped rev 11 (2 planets) and delta rev 12 (reusing lava_world)
      const bigEnv11 = makeEnvelope(80, 40);
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 2,
          rev: 11,
          tabId: 'tab-a',
          updatedAtMs: 2000,
          machineCount: 120,
          overflowThresholdBytes: 10,
          factorySnapshot: bigEnv11,
          forceIdb: true,
        },
      });
      assert.equal(scope.posted[1].data.ok, true);
      assert.equal(scope.posted[1].data.overflowed, true);
      assert.ok(scope.posted[1].data.bytes < scope.posted[1].data.rawBytes, 'Gzipped IDB v2 bytes must be smaller than rawBytes');

      const bigEnv12 = makeEnvelope(85, 40);
      await scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 3,
          rev: 12,
          tabId: 'tab-a',
          updatedAtMs: 3000,
          machineCount: 125,
          overflowThresholdBytes: 10,
          forceIdb: true,
          deltaPayload: {
            format: bigEnv12.format,
            schemaVersion: bigEnv12.schemaVersion,
            meta: bigEnv12.meta,
            universe: bigEnv12.universe,
            player: bigEnv12.player,
            changedSurfaces: { capys_world: bigEnv12.surfaces.capys_world },
            unchangedSurfaceIds: ['lava_world'],
          },
        },
      });
      assert.equal(scope.posted[2].data.ok, true);
      assert.equal(scope.posted[2].data.overflowed, true);
      assert.equal(mockIdb.manifests.size, 2);
      assert.equal(
        mockIdb.manifests.get(12).surfaceBlobHashes.lava_world,
        mockIdb.manifests.get(11).surfaceBlobHashes.lava_world,
        'Delta save must reuse unchanged lava_world blob hash'
      );

      // 3. Prune deletes rev < 12 ONLY and removes unreferenced capys_world blob from rev 11
      const oldCapysHash = mockIdb.manifests.get(11).surfaceBlobHashes.capys_world;
      await scope.onmessage!({ data: { type: 'prune_revisions', requestId: 4, keepRev: 12 } });
      assert.deepEqual(Array.from(mockIdb.manifests.keys()), [12]);
      assert.equal(mockIdb.blobs.has(oldCapysHash), false, 'Superseded blob must be garbage-collected');
      assert.equal(scope.posted[3].data.type, 'ack');
      assert.equal(scope.posted[3].data.ok, true);

      // 4. Circular reference fails gracefully with ok: false
      const circular: any = {
        format: 'capytorio-save-envelope',
        schemaVersion: 2,
        player: {},
        surfaces: {},
      };
      circular.player.self = circular;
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

      // 5. Clear all empties manifests and blobs stores
      await scope.onmessage!({ data: { type: 'clear_all', requestId: 6 } });
      assert.equal(mockIdb.manifests.size, 0);
      assert.equal(mockIdb.blobs.size, 0);
      assert.equal(scope.posted[5].data.ok, true);

      // 6. FIFO queue serialization: unawaited clear_all immediately followed by stage_factory_save
      //    must finish clearing BEFORE staging rev 14 so rev 14 is never wiped by interleaving
      const pClear = scope.onmessage!({ data: { type: 'clear_all', requestId: 7 } });
      const pStage = scope.onmessage!({
        data: {
          type: 'stage_factory_save',
          requestId: 8,
          rev: 14,
          tabId: 'tab-a',
          updatedAtMs: 5000,
          machineCount: 80,
          overflowThresholdBytes: 10,
          factorySnapshot: bigEnv11,
          forceIdb: true,
        },
      });
      await Promise.all([pClear, pStage]);
      assert.equal(scope.posted[6].data.requestId, 7, 'clear_all must resolve strictly before stage_factory_save');
      assert.equal(scope.posted[7].data.requestId, 8, 'stage_factory_save must resolve strictly after clear_all');
      assert.equal(scope.posted[7].data.ok, true);
      assert.equal(mockIdb.manifests.has(14), true, 'FIFO queue must preserve rev 14 written after clear_all');
      assert.ok(mockIdb.blobs.size > 0, 'FIFO queue must preserve blobs for rev 14');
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
