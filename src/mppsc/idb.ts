import { IDB_NAME, IDB_STORES, IDB_VERSION } from './constants';

let dbPromise: Promise<IDBDatabase> | null = null;

function applySchema(db: IDBDatabase) {
  const ensure = (
    name: string,
    opts: IDBObjectStoreParameters,
    indexes: Array<[string, string | string[], IDBIndexParameters?]> = [],
  ) => {
    if (!db.objectStoreNames.contains(name)) {
      const store = db.createObjectStore(name, opts);
      for (const [idxName, keyPath, idxOpts] of indexes) {
        store.createIndex(idxName, keyPath, idxOpts);
      }
    }
  };

  ensure(IDB_STORES.QUESTIONS, { keyPath: 'id' }, [
    ['exam_track', 'exam_track'],
    ['paper_id', 'paper_id'],
    ['subject', 'classification.subject'],
    ['topic', 'classification.topic'],
    ['fingerprint', 'fingerprint'],
    ['year', 'year'],
  ]);
  ensure(IDB_STORES.PAPERS, { keyPath: 'paper_id' }, [
    ['exam_track', 'exam_track'],
    ['year', 'year'],
  ]);
  ensure(IDB_STORES.TESTS, { keyPath: 'id' }, [
    ['exam_track', 'exam_track'],
    ['status', 'status'],
    ['kind', 'kind'],
    ['paper_id', 'paper_id'],
  ]);
  ensure(IDB_STORES.ATTEMPTS, { keyPath: 'id' }, [
    ['exam_track', 'exam_track'],
    ['question_id', 'question_id'],
    ['test_id', 'test_id'],
    ['created_at', 'created_at'],
  ]);
  ensure(IDB_STORES.MISTAKES, { keyPath: 'key' }, [
    ['exam_track', 'exam_track'],
    ['question_id', 'question_id'],
    ['status', 'status'],
  ]);
  ensure(IDB_STORES.REVISION, { keyPath: 'question_id' }, [
    ['exam_track', 'exam_track'],
    ['next_due', 'next_due'],
    ['state', 'state'],
  ]);
  ensure(IDB_STORES.MPPSC_SYLLABUS_PROGRESS, { keyPath: 'node_id' }, [
    ['status', 'status'],
    ['updated_at', 'updated_at'],
  ]);
  ensure(IDB_STORES.IMPORTS, { keyPath: 'id' }, [
    ['imported_at', 'imported_at'],
    ['bank_id', 'bank_id'],
  ]);
  ensure(IDB_STORES.META, { keyPath: 'key' });
}

export function openIdb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => applySchema(req.result);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function txReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T = unknown>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readonly');
  return txReq(tx.objectStore(storeName).get(key));
}

export async function idbGetAll<T = unknown>(storeName: string): Promise<T[]> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readonly');
  return txReq(tx.objectStore(storeName).getAll());
}

export async function idbGetAllKeys(storeName: string): Promise<IDBValidKey[]> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readonly');
  return txReq(tx.objectStore(storeName).getAllKeys());
}

export async function idbGetByIndex<T = unknown>(storeName: string, indexName: string, key: IDBValidKey): Promise<T[]> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readonly');
  return txReq(tx.objectStore(storeName).index(indexName).getAll(key));
}

export async function idbCountByIndex(storeName: string, indexName: string, key: IDBValidKey): Promise<number> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readonly');
  return txReq(tx.objectStore(storeName).index(indexName).count(key));
}

export async function idbPut<T>(storeName: string, value: T): Promise<IDBValidKey> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readwrite');
  return txReq(tx.objectStore(storeName).put(value));
}

export async function idbPutMany<T>(
  storeName: string,
  values: T[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (!values.length) return;
  const db = await openIdb();
  const chunkSize = 250;
  for (let i = 0; i < values.length; i += chunkSize) {
    const slice = values.slice(i, i + chunkSize);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of slice) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    onProgress?.(Math.min(i + chunkSize, values.length), values.length);
  }
}

export async function idbRemove(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readwrite');
  await txReq(tx.objectStore(storeName).delete(key));
}

export async function idbClear(storeName: string): Promise<void> {
  const db = await openIdb();
  const tx = db.transaction(storeName, 'readwrite');
  await txReq(tx.objectStore(storeName).clear());
}

export async function idbWipeAll(): Promise<void> {
  for (const store of Object.values(IDB_STORES)) {
    await idbClear(store);
  }
}

export async function idbGetMeta<T = unknown>(key: string): Promise<T | undefined> {
  const row = await idbGet<{ key: string; value: T }>(IDB_STORES.META, key);
  return row?.value;
}

export async function idbSetMeta<T = unknown>(key: string, value: T): Promise<void> {
  await idbPut(IDB_STORES.META, { key, value, updated_at: new Date().toISOString() });
}
