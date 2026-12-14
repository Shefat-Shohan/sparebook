import type { Persistence } from './sqlJsDb';

const STORE = 'files';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sparebook', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** One database file per shop, kept in the browser's IndexedDB so it survives closing the tab. */
export function indexedDbPersistence(shopId: string): Persistence {
  const key = `shop-${shopId}.sqlite`;
  return {
    async load() {
      const db = await openDatabase();
      const value = await wrap(db.transaction(STORE).objectStore(STORE).get(key));
      db.close();
      return value instanceof Uint8Array ? value : null;
    },
    async save(bytes) {
      const db = await openDatabase();
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(bytes, key);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve(); // only now is it on disk
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
  };
}
