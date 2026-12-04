/// <reference lib="webworker" />

// Dedicated Web Worker for CapyGame factory autosave serialization and IndexedDB staging.
// Moves heavy JSON.stringify() and IndexedDB transactions off the UI/render main thread.

const FACTORY_IDB_DB_NAME = 'capy_game_factory_idb_v1';
const FACTORY_IDB_STORE_NAME = 'factory_revisions';
const FACTORY_IDB_DB_VERSION = 1;

interface FactoryIdbRevisionRecord {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  bytes: number;
  machineCount: number;
  factoryJson: string;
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

function openWorkerFactoryIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FACTORY_IDB_DB_NAME, FACTORY_IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FACTORY_IDB_STORE_NAME)) {
          db.createObjectStore(FACTORY_IDB_STORE_NAME, { keyPath: 'rev' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeRevisionInWorker(record: FactoryIdbRevisionRecord): Promise<boolean> {
  const db = await openWorkerFactoryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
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
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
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
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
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

    const bytes = factoryJson.length;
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
