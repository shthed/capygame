import {
  FACTORY_IDB_DB_NAME,
  FACTORY_IDB_DB_VERSION,
  FACTORY_IDB_STORE_NAME,
  measureUtf8ByteLength,
  type FactoryIdbRevisionRecord,
} from './FactoryIdbConstants';

export {
  FACTORY_IDB_DB_NAME,
  FACTORY_IDB_DB_VERSION,
  FACTORY_IDB_STORE_NAME,
  measureUtf8ByteLength,
  type FactoryIdbRevisionRecord,
};

export interface FactoryIdbAdapter {
  writeRevision(record: FactoryIdbRevisionRecord): Promise<boolean>;
  readRevision(rev: number): Promise<FactoryIdbRevisionRecord | null>;
  listAllRevisions?(): Promise<FactoryIdbRevisionRecord[]>;
  pruneExcept(keepRev: number): Promise<void>;
  clearAll(): Promise<void>;
}

export interface FactoryOffThreadStageRequest {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  machineCount: number;
  overflowThresholdBytes: number;
  factorySnapshot: unknown;
  forceIdb?: boolean;
}

export interface FactoryOffThreadStageResult {
  ok: boolean;
  overflowed: boolean;
  rev: number;
  bytes: number;
  machineCount: number;
  updatedAtMs: number;
  factoryJson?: string;
}

interface PendingWorkerRequest {
  kind: 'stage' | 'ack';
  resolve: (value: unknown) => void;
}

const SAVE_WORKER_IDLE_SHUTDOWN_MS = 15_000;

let testAdapterOverride: FactoryIdbAdapter | null = null;
let factorySaveWorker: Worker | null = null;
let factorySaveWorkerDisabled = false;
let factorySaveNextRequestId = 1;
let factorySaveIdleTimer: ReturnType<typeof setTimeout> | null = null;
const pendingWorkerRequests = new Map<number, PendingWorkerRequest>();
let cachedFactoryIdb: IDBDatabase | null = null;
let pendingFactoryIdbOpen: Promise<IDBDatabase | null> | null = null;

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

export function disposeFactorySaveWorker(): void {
  clearSaveWorkerIdleTimer();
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
        | {
            type: 'stage_factory_save_result';
            requestId: number;
            ok: boolean;
            overflowed: boolean;
            rev: number;
            bytes: number;
            machineCount: number;
            updatedAtMs: number;
            factoryJson?: string;
          }
        | { type: 'ack'; requestId: number; ok: boolean }
        | null;
      if (!msg || typeof msg.requestId !== 'number') return;
      const pending = pendingWorkerRequests.get(msg.requestId);
      if (!pending) return;
      pendingWorkerRequests.delete(msg.requestId);
      if (msg.type === 'stage_factory_save_result') {
        const result: FactoryOffThreadStageResult = {
          ok: msg.ok,
          overflowed: msg.overflowed,
          rev: msg.rev,
          bytes: msg.bytes,
          machineCount: msg.machineCount,
          updatedAtMs: msg.updatedAtMs,
          factoryJson: msg.factoryJson,
        };
        pending.resolve(result);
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
    return worker;
  } catch {
    factorySaveWorkerDisabled = true;
    return null;
  }
}

export async function stageFactorySaveSyncOrIdbFallback(
  req: FactoryOffThreadStageRequest
): Promise<FactoryOffThreadStageResult> {
  let factoryJson = '';
  try {
    factoryJson = JSON.stringify(req.factorySnapshot);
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
  const bytes = measureUtf8ByteLength(factoryJson);
  const shouldOverflow = Boolean(req.forceIdb) || bytes >= req.overflowThresholdBytes;
  if (shouldOverflow) {
    const staged = await writeFactoryRevisionToIdb({
      rev: req.rev,
      tabId: req.tabId,
      updatedAtMs: req.updatedAtMs,
      bytes,
      machineCount: req.machineCount,
      factoryJson,
    });
    return {
      ok: staged,
      overflowed: true,
      rev: req.rev,
      bytes,
      machineCount: req.machineCount,
      updatedAtMs: req.updatedAtMs,
    };
  }
  return {
    ok: true,
    overflowed: false,
    rev: req.rev,
    bytes,
    machineCount: req.machineCount,
    updatedAtMs: req.updatedAtMs,
    factoryJson,
  };
}

export async function stageFactorySaveOffThread(
  req: FactoryOffThreadStageRequest
): Promise<FactoryOffThreadStageResult> {
  const worker = ensureFactorySaveWorker();
  if (!worker) {
    return stageFactorySaveSyncOrIdbFallback(req);
  }
  clearSaveWorkerIdleTimer();
  const requestId = factorySaveNextRequestId++;
  const workerResult = await new Promise<FactoryOffThreadStageResult | null>((resolve) => {
    pendingWorkerRequests.set(requestId, {
      kind: 'stage',
      resolve: (val) => resolve(val as FactoryOffThreadStageResult | null),
    });
    try {
      worker.postMessage({
        type: 'stage_factory_save',
        requestId,
        rev: req.rev,
        tabId: req.tabId,
        updatedAtMs: req.updatedAtMs,
        machineCount: req.machineCount,
        overflowThresholdBytes: req.overflowThresholdBytes,
        factorySnapshot: req.factorySnapshot,
        forceIdb: req.forceIdb,
      });
    } catch {
      pendingWorkerRequests.delete(requestId);
      factorySaveWorkerDisabled = true;
      disposeFactorySaveWorker();
      resolve(null);
    }
  });
  if (workerResult) {
    return workerResult;
  }
  return stageFactorySaveSyncOrIdbFallback(req);
}

function openFactoryIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedFactoryIdb) return Promise.resolve(cachedFactoryIdb);
  if (pendingFactoryIdbOpen) return pendingFactoryIdbOpen;
  pendingFactoryIdbOpen = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(FACTORY_IDB_DB_NAME, FACTORY_IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FACTORY_IDB_STORE_NAME)) {
          db.createObjectStore(FACTORY_IDB_STORE_NAME, { keyPath: 'rev' });
        }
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
        cachedFactoryIdb = db;
        pendingFactoryIdbOpen = null;
        resolve(db);
      };
      req.onerror = () => {
        pendingFactoryIdbOpen = null;
        resolve(null);
      };
      req.onblocked = () => {
        pendingFactoryIdbOpen = null;
        resolve(null);
      };
    } catch {
      pendingFactoryIdbOpen = null;
      resolve(null);
    }
  });
  return pendingFactoryIdbOpen;
}

export async function writeFactoryRevisionToIdb(
  record: FactoryIdbRevisionRecord
): Promise<boolean> {
  if (testAdapterOverride) {
    return testAdapterOverride.writeRevision(record);
  }
  const db = await openFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      closeCachedFactoryIdb();
      resolve(false);
    }
  });
}

export async function readFactoryRevisionFromIdb(
  rev: number
): Promise<FactoryIdbRevisionRecord | null> {
  if (!Number.isFinite(rev) || rev <= 0) return null;
  if (testAdapterOverride) {
    return testAdapterOverride.readRevision(rev);
  }
  const db = await openFactoryIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(FACTORY_IDB_STORE_NAME).get(rev);
      req.onsuccess = () => {
        const result = req.result as FactoryIdbRevisionRecord | undefined;
        resolve(result && typeof result.factoryJson === 'string' ? result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      closeCachedFactoryIdb();
      resolve(null);
    }
  });
}

export async function readAllFactoryRevisionsFromIdb(): Promise<FactoryIdbRevisionRecord[]> {
  if (testAdapterOverride) {
    if (typeof testAdapterOverride.listAllRevisions === 'function') {
      return testAdapterOverride.listAllRevisions();
    }
    return [];
  }
  if (typeof indexedDB === 'undefined') return [];
  try {
    const idbWithList = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof idbWithList.databases === 'function') {
      const dbs = await idbWithList.databases();
      if (Array.isArray(dbs) && !dbs.some((d) => d?.name === FACTORY_IDB_DB_NAME)) {
        return [];
      }
    }
  } catch {
    // Fall through to openFactoryIdb if databases() is unavailable or restricted
  }
  const db = await openFactoryIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(FACTORY_IDB_STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as FactoryIdbRevisionRecord[]).filter(
              (r) => r && typeof r.rev === 'number' && typeof r.factoryJson === 'string'
            )
          : [];
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      closeCachedFactoryIdb();
      resolve([]);
    }
  });
}

export async function pruneFactoryRevisionsInIdb(keepRev: number): Promise<void> {
  if (testAdapterOverride) {
    await testAdapterOverride.pruneExcept(keepRev);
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
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FACTORY_IDB_STORE_NAME);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = keysReq.result;
        for (let i = 0; i < keys.length; i++) {
          if (keys[i] !== keepRev) {
            store.delete(keys[i]);
          }
        }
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
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      closeCachedFactoryIdb();
      resolve();
    }
  });
}
