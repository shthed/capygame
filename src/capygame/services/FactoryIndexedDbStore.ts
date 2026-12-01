export const FACTORY_IDB_DB_NAME = 'capy_game_factory_idb_v1';
export const FACTORY_IDB_STORE_NAME = 'factory_revisions';
export const FACTORY_IDB_DB_VERSION = 1;

export interface FactoryIdbRevisionRecord {
  rev: number;
  tabId: string;
  updatedAtMs: number;
  bytes: number;
  machineCount: number;
  factoryJson: string;
}

export interface FactoryIdbAdapter {
  writeRevision(record: FactoryIdbRevisionRecord): Promise<boolean>;
  readRevision(rev: number): Promise<FactoryIdbRevisionRecord | null>;
  pruneExcept(keepRev: number): Promise<void>;
  clearAll(): Promise<void>;
}

let testAdapterOverride: FactoryIdbAdapter | null = null;

export function setFactoryIdbAdapterForTest(adapter: FactoryIdbAdapter | null): void {
  testAdapterOverride = adapter;
}

function openFactoryIdb(): Promise<IDBDatabase | null> {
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
        db.close();
        resolve(result && typeof result.factoryJson === 'string' ? result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function pruneFactoryRevisionsInIdb(keepRev: number): Promise<void> {
  if (testAdapterOverride) {
    await testAdapterOverride.pruneExcept(keepRev);
    return;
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
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearAllFactoryRevisionsInIdb(): Promise<void> {
  if (testAdapterOverride) {
    await testAdapterOverride.clearAll();
    return;
  }
  const db = await openFactoryIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(FACTORY_IDB_STORE_NAME, 'readwrite');
      tx.objectStore(FACTORY_IDB_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
