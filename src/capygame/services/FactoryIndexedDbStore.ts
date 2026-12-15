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
  assembleEnvelopeFromManifest,
  buildManifestStagePlan,
  collectManifestBlobHashes,
  extractEnvelopeParts,
} from './FactoryIdbV2Codec';

export {
  FACTORY_IDB_BLOB_STORE_NAME,
  FACTORY_IDB_DB_NAME,
  FACTORY_IDB_DB_VERSION,
  FACTORY_IDB_MANIFEST_STORE_NAME,
  measureUtf8ByteLength,
  type FactoryIdbCompressedBlobRecord,
  type FactoryIdbManifestRecord,
};

export interface FactoryIdbAdapter {
  writeManifestAndBlobs(
    manifest: FactoryIdbManifestRecord,
    blobs: FactoryIdbCompressedBlobRecord[]
  ): Promise<boolean>;
  readManifest(rev: number): Promise<FactoryIdbManifestRecord | null>;
  readBlob(hash: string): Promise<FactoryIdbCompressedBlobRecord | null>;
  listAllManifests(): Promise<FactoryIdbManifestRecord[]>;
  listAllBlobs(): Promise<FactoryIdbCompressedBlobRecord[]>;
  pruneOlderThan(keepRev: number): Promise<void>;
  clearAll(): Promise<void>;
}

export interface FactoryOffThreadStageRequest {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  machineCount: number;
  overflowThresholdBytes: number;
  factorySnapshot: unknown;
  surfaceEpochs?: Record<string, number>;
  forceIdb?: boolean;
}

export interface FactoryOffThreadStageResult {
  ok: boolean;
  overflowed: boolean;
  rev: number;
  bytes: number;
  rawBytes?: number;
  machineCount: number;
  updatedAtMs: number;
  factoryJson?: string;
}

export interface FactoryIdbStorageInspection {
  manifests: FactoryIdbManifestRecord[];
  blobsByHash: Map<string, FactoryIdbCompressedBlobRecord>;
}

interface PendingWorkerRequest {
  kind: 'stage' | 'ack';
  resolve: (value: unknown) => void;
}

interface WorkerStageResponse {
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

const SAVE_WORKER_IDLE_SHUTDOWN_MS = 15_000;

let testAdapterOverride: FactoryIdbAdapter | null = null;
let factorySaveWorker: Worker | null = null;
let factorySaveWorkerDisabled = false;
let factorySaveNextRequestId = 1;
let factorySaveIdleTimer: ReturnType<typeof setTimeout> | null = null;
const pendingWorkerRequests = new Map<number, PendingWorkerRequest>();
const workerSyncedSurfaceEpochs = new Map<string, number>();
let cachedFactoryIdb: IDBDatabase | null = null;
let pendingFactoryIdbOpen: Promise<IDBDatabase | null> | null = null;

/**
 * Creates a clean in-memory IDB v2 test adapter with exact multi-tab `rev < keepRev`
 * atomic garbage collection semantics.
 */
export function createInMemoryFactoryIdbAdapter(): {
  adapter: FactoryIdbAdapter;
  manifests: Map<number, FactoryIdbManifestRecord>;
  blobs: Map<string, FactoryIdbCompressedBlobRecord>;
} {
  const manifests = new Map<number, FactoryIdbManifestRecord>();
  const blobs = new Map<string, FactoryIdbCompressedBlobRecord>();
  const adapter: FactoryIdbAdapter = {
    writeManifestAndBlobs: async (manifest, newBlobs) => {
      for (let i = 0; i < newBlobs.length; i++) {
        blobs.set(newBlobs[i].hash, newBlobs[i]);
      }
      manifests.set(manifest.rev, manifest);
      return true;
    },
    readManifest: async (rev) => manifests.get(rev) ?? null,
    readBlob: async (hash) => blobs.get(hash) ?? null,
    listAllManifests: async () => Array.from(manifests.values()),
    listAllBlobs: async () => Array.from(blobs.values()),
    pruneOlderThan: async (keepRev) => {
      const survivingHashes = new Set<string>();
      for (const [rev, m] of Array.from(manifests.entries())) {
        if (rev < keepRev) {
          manifests.delete(rev);
        } else {
          const hashes = collectManifestBlobHashes(m);
          for (let i = 0; i < hashes.length; i++) {
            survivingHashes.add(hashes[i]);
          }
        }
      }
      for (const hash of Array.from(blobs.keys())) {
        if (!survivingHashes.has(hash)) {
          blobs.delete(hash);
        }
      }
    },
    clearAll: async () => {
      manifests.clear();
      blobs.clear();
    },
  };
  return { adapter, manifests, blobs };
}

export function closeCachedFactoryIdb(): void {
  if (cachedFactoryIdb) {
    try {
      cachedFactoryIdb.close();
    } catch {
      // Ignore close errors
    }
    cachedFactoryIdb = null;
  }
  pendingFactoryIdbOpen = null;
}

export function setFactoryIdbAdapterForTest(adapter: FactoryIdbAdapter | null): void {
  testAdapterOverride = adapter;
  workerSyncedSurfaceEpochs.clear();
  closeCachedFactoryIdb();
  if (adapter) {
    disposeFactorySaveWorker();
  }
}

export function canUseFactorySaveWorker(): boolean {
  return (
    testAdapterOverride === null &&
    !factorySaveWorkerDisabled &&
    typeof Worker !== 'undefined' &&
    typeof window !== 'undefined'
  );
}

function clearSaveWorkerIdleTimer(): void {
  if (factorySaveIdleTimer !== null) {
    clearTimeout(factorySaveIdleTimer);
    factorySaveIdleTimer = null;
  }
}

function scheduleSaveWorkerIdleShutdown(): void {
  clearSaveWorkerIdleTimer();
  if (!factorySaveWorker || pendingWorkerRequests.size > 0) return;
  factorySaveIdleTimer = setTimeout(() => {
    factorySaveIdleTimer = null;
    if (pendingWorkerRequests.size === 0) {
      disposeFactorySaveWorker();
    }
  }, SAVE_WORKER_IDLE_SHUTDOWN_MS);
  (factorySaveIdleTimer as unknown as { unref?: () => void }).unref?.();
}

export function clearWorkerSyncedSurfaceEpochs(): void {
  workerSyncedSurfaceEpochs.clear();
}

export function disposeFactorySaveWorker(): void {
  clearSaveWorkerIdleTimer();
  workerSyncedSurfaceEpochs.clear();
  if (factorySaveWorker) {
    try {
      factorySaveWorker.terminate();
    } catch {
      // Ignore worker terminate errors during teardown
    }
    factorySaveWorker = null;
  }
  if (pendingWorkerRequests.size > 0) {
    for (const pending of pendingWorkerRequests.values()) {
      pending.resolve(null);
    }
    pendingWorkerRequests.clear();
  }
}

function ensureFactorySaveWorker(): Worker | null {
  if (!canUseFactorySaveWorker()) return null;
  if (factorySaveWorker) return factorySaveWorker;
  try {
    const worker = new Worker(new URL('./factorySave.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as
        | WorkerStageResponse
        | { type: 'ack'; requestId: number; ok: boolean }
        | null;
      if (!msg || typeof msg.requestId !== 'number') return;
      const pending = pendingWorkerRequests.get(msg.requestId);
      if (!pending) return;
      pendingWorkerRequests.delete(msg.requestId);
      if (msg.type === 'stage_factory_save_result') {
        pending.resolve(msg);
      } else {
        pending.resolve(msg.ok);
      }
      scheduleSaveWorkerIdleShutdown();
    };
    worker.onerror = () => {
      factorySaveWorkerDisabled = true;
      disposeFactorySaveWorker();
    };
    factorySaveWorker = worker;
    workerSyncedSurfaceEpochs.clear();
    return worker;
  } catch {
    factorySaveWorkerDisabled = true;
    return null;
  }
}

function ensureStores(db: IDBDatabase): void {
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

function openFactoryIdbOnce(): Promise<{ db: IDBDatabase | null; blocked: boolean }> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve({ db: null, blocked: false });
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FACTORY_IDB_DB_NAME, FACTORY_IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        ensureStores(req.result);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          if (cachedFactoryIdb === db) {
            cachedFactoryIdb = null;
          }
          try {
            db.close();
          } catch {
            // Ignore close errors on versionchange
          }
        };
        db.onclose = () => {
          if (cachedFactoryIdb === db) {
            cachedFactoryIdb = null;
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

function openFactoryIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedFactoryIdb) return Promise.resolve(cachedFactoryIdb);
  if (pendingFactoryIdbOpen) return pendingFactoryIdbOpen;
  pendingFactoryIdbOpen = (async () => {
    let attempt = await openFactoryIdbOnce();
    if (!attempt.db && attempt.blocked) {
      await new Promise((r) => setTimeout(r, 80));
      attempt = await openFactoryIdbOnce();
    }
    pendingFactoryIdbOpen = null;
    if (attempt.db) {
      cachedFactoryIdb = attempt.db;
    }
    return attempt.db;
  })();
  return pendingFactoryIdbOpen;
}

async function readExistingBlobMetaFromIdb(
  hash: string
): Promise<{ bytes: number; rawBytes: number } | null> {
  const blob = await readFactoryBlobFromIdb(hash);
  if (blob && typeof blob.bytes === 'number' && typeof blob.rawBytes === 'number') {
    return { bytes: blob.bytes, rawBytes: blob.rawBytes };
  }
  return null;
}

export async function writeFactoryManifestAndBlobsToIdb(
  manifest: FactoryIdbManifestRecord,
  blobs: FactoryIdbCompressedBlobRecord[]
): Promise<boolean> {
  if (testAdapterOverride) {
    return testAdapterOverride.writeManifestAndBlobs(manifest, blobs);
  }
  const db = await openFactoryIdb();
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
      closeCachedFactoryIdb();
      resolve(false);
    }
  });
}

export async function readFactoryManifestFromIdb(
  rev: number
): Promise<FactoryIdbManifestRecord | null> {
  if (!Number.isFinite(rev) || rev <= 0) return null;
  if (testAdapterOverride) {
    return testAdapterOverride.readManifest(rev);
  }
  const db = await openFactoryIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_MANIFEST_STORE_NAME, 'readonly');
      const req = tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME).get(rev);
      req.onsuccess = () => {
        const rec = req.result as FactoryIdbManifestRecord | undefined;
        resolve(
          rec && typeof rec.rev === 'number' && typeof rec.playerBlobHash === 'string' ? rec : null
        );
      };
      req.onerror = () => resolve(null);
    } catch {
      closeCachedFactoryIdb();
      resolve(null);
    }
  });
}

export async function readFactoryBlobFromIdb(
  hash: string
): Promise<FactoryIdbCompressedBlobRecord | null> {
  if (!hash) return null;
  if (testAdapterOverride) {
    return testAdapterOverride.readBlob(hash);
  }
  const db = await openFactoryIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_BLOB_STORE_NAME, 'readonly');
      const req = tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME).get(hash);
      req.onsuccess = () => {
        const rec = req.result as FactoryIdbCompressedBlobRecord | undefined;
        resolve(rec && typeof rec.hash === 'string' ? rec : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      closeCachedFactoryIdb();
      resolve(null);
    }
  });
}

/**
 * Reads and decompresses a persisted CapytorioSaveEnvelope from IndexedDB v2
 * (`revision_manifests` + `compressed_blobs`).
 */
export async function readFactoryEnvelopeFromIdb(
  rev: number
): Promise<Record<string, unknown> | null> {
  if (!Number.isFinite(rev) || rev <= 0) return null;
  const manifest = await readFactoryManifestFromIdb(rev);
  if (!manifest) return null;
  return assembleEnvelopeFromManifest(manifest, readFactoryBlobFromIdb);
}

export async function stageFactorySaveSyncOrIdbFallback(
  req: FactoryOffThreadStageRequest
): Promise<FactoryOffThreadStageResult> {
  const extracted = extractEnvelopeParts(req.factorySnapshot);
  if (!extracted) {
    return {
      ok: false,
      overflowed: false,
      rev: req.rev,
      bytes: 0,
      machineCount: req.machineCount,
      updatedAtMs: req.updatedAtMs,
    };
  }
  try {
    const plan = await buildManifestStagePlan({
      rev: req.rev,
      tabId: req.tabId,
      updatedAtMs: req.updatedAtMs,
      machineCount: req.machineCount,
      parts: {
        format: extracted.format,
        schemaVersion: extracted.schemaVersion,
        meta: extracted.meta,
        universe: extracted.universe,
        player: extracted.player,
        changedSurfaces: extracted.surfaces,
        spacePlatforms: extracted.spacePlatforms,
      },
      existingBlobMeta: readExistingBlobMetaFromIdb,
    });
    if (!plan) {
      return {
        ok: false,
        overflowed: false,
        rev: req.rev,
        bytes: 0,
        machineCount: req.machineCount,
        updatedAtMs: req.updatedAtMs,
      };
    }

    const shouldOverflow =
      Boolean(req.forceIdb) || plan.manifest.rawBytes >= req.overflowThresholdBytes;
    if (!shouldOverflow) {
      const factoryJson = JSON.stringify(req.factorySnapshot);
      const bytes = measureUtf8ByteLength(factoryJson);
      return {
        ok: true,
        overflowed: false,
        rev: req.rev,
        bytes,
        rawBytes: bytes,
        machineCount: req.machineCount,
        updatedAtMs: req.updatedAtMs,
        factoryJson,
      };
    }

    workerSyncedSurfaceEpochs.clear();
    const ok = await writeFactoryManifestAndBlobsToIdb(plan.manifest, plan.newBlobs);
    return {
      ok,
      overflowed: true,
      rev: req.rev,
      bytes: plan.manifest.bytes,
      rawBytes: plan.manifest.rawBytes,
      machineCount: req.machineCount,
      updatedAtMs: req.updatedAtMs,
    };
  } catch {
    return {
      ok: false,
      overflowed: false,
      rev: req.rev,
      bytes: 0,
      machineCount: req.machineCount,
      updatedAtMs: req.updatedAtMs,
    };
  }
}

function sendStageMessageToWorker(
  worker: Worker,
  message: Record<string, unknown>
): Promise<WorkerStageResponse | null> {
  clearSaveWorkerIdleTimer();
  const requestId = factorySaveNextRequestId++;
  return new Promise<WorkerStageResponse | null>((resolve) => {
    pendingWorkerRequests.set(requestId, {
      kind: 'stage',
      resolve: (val) => resolve(val as WorkerStageResponse | null),
    });
    try {
      worker.postMessage({ ...message, requestId });
    } catch {
      pendingWorkerRequests.delete(requestId);
      factorySaveWorkerDisabled = true;
      disposeFactorySaveWorker();
      resolve(null);
    }
  });
}

export async function stageFactorySaveOffThread(
  req: FactoryOffThreadStageRequest
): Promise<FactoryOffThreadStageResult> {
  const worker = ensureFactorySaveWorker();
  if (!worker) {
    return stageFactorySaveSyncOrIdbFallback(req);
  }

  // Delta postMessage: avoid main-thread structuredClone for untouched planets
  const extracted =
    req.surfaceEpochs && workerSyncedSurfaceEpochs.size > 0
      ? extractEnvelopeParts(req.factorySnapshot)
      : null;

  let workerResp: WorkerStageResponse | null = null;
  if (extracted && req.surfaceEpochs) {
    const changedSurfaces: Record<string, unknown> = {};
    const unchangedSurfaceIds: string[] = [];
    for (const [sid, snap] of Object.entries(extracted.surfaces)) {
      const epoch = req.surfaceEpochs[sid];
      const synced = workerSyncedSurfaceEpochs.get(sid);
      if (typeof epoch === 'number' && synced !== undefined && epoch === synced) {
        unchangedSurfaceIds.push(sid);
      } else {
        changedSurfaces[sid] = snap;
      }
    }
    if (unchangedSurfaceIds.length > 0) {
      workerResp = await sendStageMessageToWorker(worker, {
        type: 'stage_factory_save',
        rev: req.rev,
        tabId: req.tabId,
        updatedAtMs: req.updatedAtMs,
        machineCount: req.machineCount,
        overflowThresholdBytes: req.overflowThresholdBytes,
        forceIdb: req.forceIdb,
        deltaPayload: {
          format: extracted.format,
          schemaVersion: extracted.schemaVersion,
          meta: extracted.meta,
          universe: extracted.universe,
          player: extracted.player,
          changedSurfaces,
          unchangedSurfaceIds,
          ...(extracted.spacePlatforms !== undefined
            ? { spacePlatforms: extracted.spacePlatforms }
            : {}),
        },
      });
    }
  }

  if (!workerResp || workerResp.needsFullSnapshot) {
    const activeWorker = ensureFactorySaveWorker();
    if (!activeWorker) {
      return stageFactorySaveSyncOrIdbFallback(req);
    }
    workerResp = await sendStageMessageToWorker(activeWorker, {
      type: 'stage_factory_save',
      rev: req.rev,
      tabId: req.tabId,
      updatedAtMs: req.updatedAtMs,
      machineCount: req.machineCount,
      overflowThresholdBytes: req.overflowThresholdBytes,
      factorySnapshot: req.factorySnapshot,
      forceIdb: req.forceIdb,
    });
  }

  if (workerResp) {
    if (workerResp.ok && workerResp.overflowed) {
      workerSyncedSurfaceEpochs.clear();
      if (req.surfaceEpochs) {
        for (const [sid, epoch] of Object.entries(req.surfaceEpochs)) {
          if (typeof epoch === 'number') {
            workerSyncedSurfaceEpochs.set(sid, epoch);
          }
        }
      }
    } else if (!workerResp.overflowed) {
      workerSyncedSurfaceEpochs.clear();
    }
    return {
      ok: workerResp.ok,
      overflowed: workerResp.overflowed,
      rev: workerResp.rev,
      bytes: workerResp.bytes,
      rawBytes: workerResp.rawBytes,
      machineCount: workerResp.machineCount,
      updatedAtMs: workerResp.updatedAtMs,
      factoryJson: workerResp.factoryJson,
    };
  }

  return stageFactorySaveSyncOrIdbFallback(req);
}

export async function inspectFactoryIdbStorageAsync(): Promise<FactoryIdbStorageInspection> {
  const blobsByHash = new Map<string, FactoryIdbCompressedBlobRecord>();
  if (testAdapterOverride) {
    const [manifests, blobs] = await Promise.all([
      testAdapterOverride.listAllManifests(),
      testAdapterOverride.listAllBlobs(),
    ]);
    for (let i = 0; i < blobs.length; i++) {
      blobsByHash.set(blobs[i].hash, blobs[i]);
    }
    return { manifests, blobsByHash };
  }

  if (typeof indexedDB === 'undefined') {
    return { manifests: [], blobsByHash };
  }
  try {
    const idbWithList = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof idbWithList.databases === 'function') {
      const dbs = await idbWithList.databases();
      if (Array.isArray(dbs) && !dbs.some((d) => d?.name === FACTORY_IDB_DB_NAME)) {
        return { manifests: [], blobsByHash };
      }
    }
  } catch {
    // Fall through
  }

  const db = await openFactoryIdb();
  if (!db) {
    return { manifests: [], blobsByHash };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [FACTORY_IDB_MANIFEST_STORE_NAME, FACTORY_IDB_BLOB_STORE_NAME],
        'readonly'
      );
      let manifests: FactoryIdbManifestRecord[] = [];
      const manifestsReq = tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME).getAll();
      manifestsReq.onsuccess = () => {
        manifests = Array.isArray(manifestsReq.result)
          ? (manifestsReq.result as FactoryIdbManifestRecord[]).filter(
              (r) => r && typeof r.rev === 'number' && typeof r.playerBlobHash === 'string'
            )
          : [];
      };
      const blobsReq = tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME).getAll();
      blobsReq.onsuccess = () => {
        const rows = Array.isArray(blobsReq.result)
          ? (blobsReq.result as FactoryIdbCompressedBlobRecord[])
          : [];
        for (let i = 0; i < rows.length; i++) {
          const b = rows[i];
          if (b && typeof b.hash === 'string') {
            blobsByHash.set(b.hash, b);
          }
        }
      };
      tx.oncomplete = () => resolve({ manifests, blobsByHash });
      tx.onerror = () => resolve({ manifests: [], blobsByHash: new Map() });
      tx.onabort = () => resolve({ manifests: [], blobsByHash: new Map() });
    } catch {
      closeCachedFactoryIdb();
      resolve({ manifests: [], blobsByHash: new Map() });
    }
  });
}

export async function pruneFactoryRevisionsInIdb(keepRev: number): Promise<void> {
  if (testAdapterOverride) {
    await testAdapterOverride.pruneOlderThan(keepRev);
    return;
  }
  if (factorySaveWorker) {
    clearSaveWorkerIdleTimer();
    const requestId = factorySaveNextRequestId++;
    const ok = await new Promise<boolean>((resolve) => {
      pendingWorkerRequests.set(requestId, {
        kind: 'ack',
        resolve: (val) => resolve(val === true),
      });
      try {
        factorySaveWorker!.postMessage({
          type: 'prune_revisions',
          requestId,
          keepRev,
        });
      } catch {
        pendingWorkerRequests.delete(requestId);
        resolve(false);
      }
    });
    if (ok) return;
  }
  const db = await openFactoryIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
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

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      closeCachedFactoryIdb();
      resolve();
    }
  });
}

export async function clearAllFactoryRevisionsInIdb(): Promise<void> {
  workerSyncedSurfaceEpochs.clear();
  if (testAdapterOverride) {
    await testAdapterOverride.clearAll();
    return;
  }
  if (factorySaveWorker) {
    clearSaveWorkerIdleTimer();
    const requestId = factorySaveNextRequestId++;
    const ok = await new Promise<boolean>((resolve) => {
      pendingWorkerRequests.set(requestId, {
        kind: 'ack',
        resolve: (val) => resolve(val === true),
      });
      try {
        factorySaveWorker!.postMessage({
          type: 'clear_all',
          requestId,
        });
      } catch {
        pendingWorkerRequests.delete(requestId);
        resolve(false);
      }
    });
    if (ok) return;
  }
  const db = await openFactoryIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(
        [FACTORY_IDB_MANIFEST_STORE_NAME, FACTORY_IDB_BLOB_STORE_NAME],
        'readwrite'
      );
      tx.objectStore(FACTORY_IDB_MANIFEST_STORE_NAME).clear();
      tx.objectStore(FACTORY_IDB_BLOB_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      closeCachedFactoryIdb();
      resolve();
    }
  });
}
