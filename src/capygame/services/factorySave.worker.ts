/// <reference lib="webworker" />

// Dedicated Web Worker for CapyGame factory autosave serialization, native gzip
// compression, and IndexedDB v2 per-surface content-addressed blob staging.
// Moves heavy JSON.stringify(), gzip, hashing, and IndexedDB transactions off the UI/render main thread.

import {
  FACTORY_IDB_BLOB_STORE_NAME,
  FACTORY_IDB_DB_NAME,
  FACTORY_IDB_DB_VERSION,
  FACTORY_IDB_MANIFEST_STORE_NAME,
  measureUtf8ByteLength,
  type FactoryIdbCompressedBlobRecord,
  type FactoryIdbManifestRecord,
} from './FactoryIdbConstants';
import {
  buildManifestStagePlan,
  collectManifestBlobHashes,
  extractEnvelopeParts,
  type CachedSurfaceBlobMeta,
} from './FactoryIdbV2Codec';

export interface WorkerDeltaFactoryPayload {
  format: 'capytorio-save-envelope';
  schemaVersion: number;
  meta: unknown;
  universe: unknown;
  player: unknown;
  changedSurfaces: Record<string, unknown>;
  unchangedSurfaceIds: string[];
  spacePlatforms?: unknown;
}

type WorkerInboundMessage =
  | {
      type: 'stage_factory_save';
      requestId: number;
      rev: number;
      tabId: string;
      updatedAtMs: number;
      machineCount: number;
      overflowThresholdBytes: number;
      factorySnapshot?: unknown;
      deltaPayload?: WorkerDeltaFactoryPayload;
      forceIdb?: boolean;
    }
  | {
      type: 'prune_revisions';
      requestId: number;
      keepRev: number;
    }
  | {
      type: 'clear_all';
      requestId: number;
    };

type WorkerOutboundMessage =
  | {
      type: 'stage_factory_save_result';
      requestId: number;
      ok: boolean;
      overflowed: boolean;
      rev: number;
      bytes: number;
      rawBytes?: number;
      machineCount: number;
      updatedAtMs: number;
      factoryJson?: string;
      needsFullSnapshot?: boolean;
    }
  | {
      type: 'ack';
      requestId: number;
      ok: boolean;
    };

let cachedWorkerIdb: IDBDatabase | null = null;
let pendingWorkerIdbOpen: Promise<IDBDatabase | null> | null = null;
const cachedSurfaceBlobs = new Map<string, CachedSurfaceBlobMeta>();

function closeCachedWorkerIdb(): void {
  if (cachedWorkerIdb) {
    try {
      cachedWorkerIdb.close();
    } catch {
      // Ignore close errors
    }
    cachedWorkerIdb = null;
  }
}

function ensureWorkerStores(db: IDBDatabase): void {
  if (db.objectStoreNames.contains('factory_revisions')) {
    db.deleteObjectStore('factory_revisions');
  }
  if (!db.objectStoreNames.contains(FACTORY_IDB_MANIFEST_STORE_NAME)) {
    db.createObjectStore(FACTORY_IDB_MANIFEST_STORE_NAME, { keyPath: 'rev' });
  }
  if (!db.objectStoreNames.contains(FACTORY_IDB_BLOB_STORE_NAME)) {
    db.createObjectStore(FACTORY_IDB_BLOB_STORE_NAME, { keyPath: 'hash' });
  }
}

function openWorkerFactoryIdbOnce(): Promise<{ db: IDBDatabase | null; blocked: boolean }> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve({ db: null, blocked: false });
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FACTORY_IDB_DB_NAME, FACTORY_IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        ensureWorkerStores(req.result);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          if (cachedWorkerIdb === db) {
            cachedWorkerIdb = null;
          }
          try {
            db.close();
          } catch {
            // Ignore close errors on versionchange
          }
        };
        db.onclose = () => {
          if (cachedWorkerIdb === db) {
            cachedWorkerIdb = null;
          }
        };
        resolve({ db, blocked: false });
      };
      req.onerror = () => resolve({ db: null, blocked: false });
      req.onblocked = () => resolve({ db: null, blocked: true });
    } catch {
      resolve({ db: null, blocked: false });
    }
  });
}

function openWorkerFactoryIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedWorkerIdb) return Promise.resolve(cachedWorkerIdb);
  if (pendingWorkerIdbOpen) return pendingWorkerIdbOpen;
  pendingWorkerIdbOpen = (async () => {
    let attempt = await openWorkerFactoryIdbOnce();
    if (!attempt.db && attempt.blocked) {
      await new Promise((r) => setTimeout(r, 80));
      attempt = await openWorkerFactoryIdbOnce();
    }
    pendingWorkerIdbOpen = null;
    if (attempt.db) {
      cachedWorkerIdb = attempt.db;
    }
    return attempt.db;
  })();
  return pendingWorkerIdbOpen;
}

async function readExistingBlobMetaInWorker(
  hash: string
): Promise<{ bytes: number; rawBytes: number } | null> {
  const db = await openWorkerFactoryIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_BLOB_STORE_NAME, 'readonly');
      const req = tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME).get(hash);
      req.onsuccess = () => {
        const rec = req.result as FactoryIdbCompressedBlobRecord | undefined;
        if (rec && typeof rec.bytes === 'number' && typeof rec.rawBytes === 'number') {
          resolve({ bytes: rec.bytes, rawBytes: rec.rawBytes });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      closeCachedWorkerIdb();
      resolve(null);
    }
  });
}

async function writeManifestAndBlobsInWorker(
  manifest: FactoryIdbManifestRecord,
  blobs: FactoryIdbCompressedBlobRecord[]
): Promise<boolean> {
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [FACTORY_IDB_BLOB_STORE_NAME, FACTORY_IDB_MANIFEST_STORE_NAME],
        'readwrite'
      );
      const blobStore = tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME);
      for (let i = 0; i < blobs.length; i++) {
        blobStore.put(blobs[i]);
      }
      tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME).put(manifest);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      closeCachedWorkerIdb();
      resolve(false);
    }
  });
}

/**
 * Multi-tab-safe atomic garbage collection:
 * - Deletes ONLY manifests with `rev < keepRev` (never deletes another tab's newer `rev > keepRev`).
 * - Retains all blobs referenced by any surviving manifest (`rev >= keepRev`).
 */
async function pruneRevisionsInWorker(keepRev: number): Promise<boolean> {
  const db = await openWorkerFactoryIdb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [FACTORY_IDB_MANIFEST_STORE_NAME, FACTORY_IDB_BLOB_STORE_NAME],
        'readwrite'
      );
      const manifestStore = tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME);
      const blobStore = tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME);
      const manifestsReq = manifestStore.getAll();
      manifestsReq.onsuccess = () => {
        const manifests = Array.isArray(manifestsReq.result)
          ? (manifestsReq.result as FactoryIdbManifestRecord[])
          : [];
        const survivingHashes = new Set<string>();
        for (let i = 0; i < manifests.length; i++) {
          const m = manifests[i];
          if (!m || typeof m.rev !== 'number') continue;
          if (m.rev < keepRev) {
            manifestStore.delete(m.rev);
          } else {
            const hashes = collectManifestBlobHashes(m);
            for (let j = 0; j < hashes.length; j++) {
              survivingHashes.add(hashes[j]);
            }
          }
        }

        const blobKeysReq = blobStore.getAllKeys();
        blobKeysReq.onsuccess = () => {
          const keys = blobKeysReq.result;
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (typeof key === 'string' && !survivingHashes.has(key)) {
              blobStore.delete(key);
            }
          }
        };
      };

      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      closeCachedWorkerIdb();
      resolve(false);
    }
  });
}

async function clearAllRevisionsInWorker(): Promise<boolean> {
  cachedSurfaceBlobs.clear();
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [FACTORY_IDB_MANIFEST_STORE_NAME, FACTORY_IDB_BLOB_STORE_NAME],
        'readwrite'
      );
      tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME).clear();
      tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      closeCachedWorkerIdb();
      resolve(false);
    }
  });
}

const workerScope = self as DedicatedWorkerGlobalScope;

let workerMessageQueue: Promise<void> = Promise.resolve();

async function handleWorkerMessage(msg: WorkerInboundMessage): Promise<void> {
  if (msg.type === 'stage_factory_save') {
    if (msg.deltaPayload) {
      try {
        const plan = await buildManifestStagePlan({
          rev: msg.rev,
          tabId: msg.tabId,
          updatedAtMs: msg.updatedAtMs,
          machineCount: msg.machineCount,
          parts: msg.deltaPayload,
          cachedSurfaces: cachedSurfaceBlobs,
          existingBlobMeta: readExistingBlobMetaInWorker,
        });
        if (!plan || (!msg.forceIdb && plan.manifest.rawBytes < msg.overflowThresholdBytes)) {
          workerScope.postMessage({
            type: 'stage_factory_save_result',
            requestId: msg.requestId,
            ok: false,
            overflowed: false,
            rev: msg.rev,
            bytes: plan?.manifest.rawBytes ?? 0,
            rawBytes: plan?.manifest.rawBytes,
            machineCount: msg.machineCount,
            updatedAtMs: msg.updatedAtMs,
            needsFullSnapshot: true,
          } satisfies WorkerOutboundMessage);
          return;
        }
        const ok = await writeManifestAndBlobsInWorker(plan.manifest, plan.newBlobs);
        if (ok) {
          cachedSurfaceBlobs.clear();
          for (const [sid, meta] of Object.entries(plan.surfaceBlobs)) {
            cachedSurfaceBlobs.set(sid, meta);
          }
        }
        workerScope.postMessage({
          type: 'stage_factory_save_result',
          requestId: msg.requestId,
          ok,
          overflowed: true,
          rev: msg.rev,
          bytes: plan.manifest.bytes,
          rawBytes: plan.manifest.rawBytes,
          machineCount: msg.machineCount,
          updatedAtMs: msg.updatedAtMs,
        } satisfies WorkerOutboundMessage);
        return;
      } catch {
        workerScope.postMessage({
          type: 'stage_factory_save_result',
          requestId: msg.requestId,
          ok: false,
          overflowed: false,
          rev: msg.rev,
          bytes: 0,
          machineCount: msg.machineCount,
          updatedAtMs: msg.updatedAtMs,
          needsFullSnapshot: true,
        } satisfies WorkerOutboundMessage);
        return;
      }
    }

    const extracted = extractEnvelopeParts(msg.factorySnapshot);
    if (!extracted) {
      workerScope.postMessage({
        type: 'stage_factory_save_result',
        requestId: msg.requestId,
        ok: false,
        overflowed: false,
        rev: msg.rev,
        bytes: 0,
        machineCount: msg.machineCount,
        updatedAtMs: msg.updatedAtMs,
      } satisfies WorkerOutboundMessage);
      return;
    }

    try {
      const plan = await buildManifestStagePlan({
        rev: msg.rev,
        tabId: msg.tabId,
        updatedAtMs: msg.updatedAtMs,
        machineCount: msg.machineCount,
        parts: {
          format: extracted.format,
          schemaVersion: extracted.schemaVersion,
          meta: extracted.meta,
          universe: extracted.universe,
          player: extracted.player,
          changedSurfaces: extracted.surfaces,
          spacePlatforms: extracted.spacePlatforms,
        },
        existingBlobMeta: readExistingBlobMetaInWorker,
      });
      if (!plan) {
        workerScope.postMessage({
          type: 'stage_factory_save_result',
          requestId: msg.requestId,
          ok: false,
          overflowed: false,
          rev: msg.rev,
          bytes: 0,
          machineCount: msg.machineCount,
          updatedAtMs: msg.updatedAtMs,
        } satisfies WorkerOutboundMessage);
        return;
      }

      const shouldOverflow =
        Boolean(msg.forceIdb) || plan.manifest.rawBytes >= msg.overflowThresholdBytes;
      if (!shouldOverflow) {
        const factoryJson = JSON.stringify(msg.factorySnapshot);
        const bytes = measureUtf8ByteLength(factoryJson);
        workerScope.postMessage({
          type: 'stage_factory_save_result',
          requestId: msg.requestId,
          ok: true,
          overflowed: false,
          rev: msg.rev,
          bytes,
          rawBytes: bytes,
          machineCount: msg.machineCount,
          updatedAtMs: msg.updatedAtMs,
          factoryJson,
        } satisfies WorkerOutboundMessage);
        return;
      }

      const ok = await writeManifestAndBlobsInWorker(plan.manifest, plan.newBlobs);
      if (ok) {
        cachedSurfaceBlobs.clear();
        for (const [sid, meta] of Object.entries(plan.surfaceBlobs)) {
          cachedSurfaceBlobs.set(sid, meta);
        }
      }
      workerScope.postMessage({
        type: 'stage_factory_save_result',
        requestId: msg.requestId,
        ok,
        overflowed: true,
        rev: msg.rev,
        bytes: plan.manifest.bytes,
        rawBytes: plan.manifest.rawBytes,
        machineCount: msg.machineCount,
        updatedAtMs: msg.updatedAtMs,
      } satisfies WorkerOutboundMessage);
      return;
    } catch {
      workerScope.postMessage({
        type: 'stage_factory_save_result',
        requestId: msg.requestId,
        ok: false,
        overflowed: false,
        rev: msg.rev,
        bytes: 0,
        machineCount: msg.machineCount,
        updatedAtMs: msg.updatedAtMs,
      } satisfies WorkerOutboundMessage);
      return;
    }
  }

  if (msg.type === 'prune_revisions') {
    const ok = await pruneRevisionsInWorker(msg.keepRev);
    workerScope.postMessage({
      type: 'ack',
      requestId: msg.requestId,
      ok,
    } satisfies WorkerOutboundMessage);
    return;
  }

  if (msg.type === 'clear_all') {
    const ok = await clearAllRevisionsInWorker();
    workerScope.postMessage({
      type: 'ack',
      requestId: msg.requestId,
      ok,
    } satisfies WorkerOutboundMessage);
  }
}

workerScope.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;
  const next = workerMessageQueue.then(() => handleWorkerMessage(msg));
  workerMessageQueue = next.catch(() => {});
  return next;
};
