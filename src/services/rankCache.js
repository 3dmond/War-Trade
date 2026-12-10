// Persistent store for the rank scanner.
// It keeps three things between visits: the last country scan, the player and
// company names, and the rank history used to show movement.

const DB_NAME = 'warera_ranks';
const DB_VERSION = 2;
const SNAPSHOTS = 'snapshots';
const META = 'meta';
let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS);
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run(storeName, mode, action) {
  return openDb().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, mode);
        const req = action(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(req?.result ?? null);
        tx.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  });
}

export function readRankSnapshot(key) {
  if (!key) return Promise.resolve(null);
  return run(SNAPSHOTS, 'readonly', (store) => store.get(key));
}

export function writeRankSnapshot(key, snapshot) {
  if (!key) return Promise.resolve();
  return run(SNAPSHOTS, 'readwrite', (store) => store.put(snapshot, key));
}

export function readRankMeta(key) {
  if (!key) return Promise.resolve(null);
  return run(META, 'readonly', (store) => store.get(key));
}

export function writeRankMeta(key, value) {
  if (!key) return Promise.resolve();
  return run(META, 'readwrite', (store) => store.put(value, key));
}
