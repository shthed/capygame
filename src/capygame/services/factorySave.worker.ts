/// <reference lib="webworker" />

// Dedicated Web Worker for CapyGame factory autosave serialization and IndexedDB staging.
// Moves heavy JSON.stringify() and IndexedDB transactions off the UI/render main thread.

import {
  FACTORY_IDB_DB_NAME,
  FACTORY_IDB_DB_VERSION,
  FACTORY_IDB_STORE_NAME,
  measureUtf8ByteLength,
  type FactoryIdbRevisionRecord,
} from './FactoryIdbConstants';

type WorkerInboundMessage =
  | {
      type: 'stage_factory_save';
      requestId: number;
      rev: number;
      tabId: string;
      updatedAtMs: number;
      machineCount: number;
      overflowThresholdBytes: number;
      factorySnapshot: unknown;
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
      machineCount: number;
      updatedAtMs: number;
      factoryJson?: string;
    }
  | {
      type: 'ack';
      requestId: number;
      ok: boolean;
    };

let cachedWorkerIdb: IDBDatabase | null = null;
let pendingWorkerIdbOpen: Promise<IDBDatabase | null> | null = null;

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

function openWorkerFactoryIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedWorkerIdb) return Promise.resolve(cachedWorkerIdb);
  if (pendingWorkerIdbOpen) return pendingWorkerIdbOpen;
  pendingWorkerIdbOpen = new Promise<IDBDatabase | null>((resolve) => {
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
        cachedWorkerIdb = db;
        pendingWorkerIdbOpen = null;
        resolve(db);
      };
      req.onerror = () => {
        pendingWorkerIdbOpen = null;
        resolve(null);
      };
      req.onblocked = () => {
        pendingWorkerIdbOpen = null;
        resolve(null);
      };
    } catch {
      pendingWorkerIdbOpen = null;
      resolve(null);
    }
  });
  return pendingWorkerIdbOpen;
}

async function writeRevisionInWorker(record: FactoryIdbRevisionRecord): Promise<boolean> {
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      closeCachedWorkerIdb();
      resolve(false);
    }
  });
}

async function pruneRevisionsInWorker(keepRev: number): Promise<boolean> {
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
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
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).clear();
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

workerScope.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'stage_factory_save') {
    let factoryJson = '';
    try {
      factoryJson = JSON.stringify(msg.factorySnapshot);
    } catch {
      const reply: WorkerOutboundMessage = {
        type: 'stage_factory_save_result',
        requestId: msg.requestId,
        ok: false,
        overflowed: false,
        rev: msg.rev,
        bytes: 0,
        machineCount: msg.machineCount,
        updatedAtMs: msg.updatedAtMs,
      };
      workerScope.postMessage(reply);
      return;
    }

    const bytes = measureUtf8ByteLength(factoryJson);
    const shouldOverflow = Boolean(msg.forceIdb) || bytes >= msg.overflowThresholdBytes;
    if (shouldOverflow) {
      const staged = await writeRevisionInWorker({
        rev: msg.rev,
        tabId: msg.tabId,
        updatedAtMs: msg.updatedAtMs,
        bytes,
        machineCount: msg.machineCount,
        factoryJson,
      });
      const reply: WorkerOutboundMessage = {
        type: 'stage_factory_save_result',
        requestId: msg.requestId,
        ok: staged,
        overflowed: true,
        rev: msg.rev,
        bytes,
        machineCount: msg.machineCount,
        updatedAtMs: msg.updatedAtMs,
      };
      workerScope.postMessage(reply);
      return;
    }

    const reply: WorkerOutboundMessage = {
      type: 'stage_factory_save_result',
      requestId: msg.requestId,
      ok: true,
      overflowed: false,
      rev: msg.rev,
      bytes,
      machineCount: msg.machineCount,
      updatedAtMs: msg.updatedAtMs,
      factoryJson,
    };
    workerScope.postMessage(reply);
    return;
  }

  if (msg.type === 'prune_revisions') {
    const ok = await pruneRevisionsInWorker(msg.keepRev);
    const reply: WorkerOutboundMessage = {
      type: 'ack',
      requestId: msg.requestId,
      ok,
    };
    workerScope.postMessage(reply);
    return;
  }

  if (msg.type === 'clear_all') {
    const ok = await clearAllRevisionsInWorker();
    const reply: WorkerOutboundMessage = {
      type: 'ack',
      requestId: msg.requestId,
      ok,
    };
    workerScope.postMessage(reply);
  }
};
