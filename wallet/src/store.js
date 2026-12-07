// IndexedDB persistence: a single record under a fixed key. Nothing leaves the device.
const DB = 'pqvault-wallet';
const STORE = 'wallet';
const KEY = 'record';

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      d.close();
      resolve(req?.result);
    };
    t.onerror = () => reject(t.error);
  });
}

export const loadRecord = () => tx('readonly', (s) => s.get(KEY));
export const saveRecord = (r) => tx('readwrite', (s) => s.put(JSON.parse(JSON.stringify(r)), KEY));
export const deleteRecord = () => tx('readwrite', (s) => s.delete(KEY));
