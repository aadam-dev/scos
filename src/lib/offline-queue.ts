"use client";

const DB_NAME = "scos-offline-activities";
const STORE = "items";

export type OfflineActivityPayload = {
  title: string;
  date: string;
  category: string;
  description: string;
  durationMinutes: number;
  location: string;
  participationType: "on_ground" | "virtual";
  queuedAt: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Queue an hour log while offline; flushed by the service worker / sync tag. */
export async function queueOfflineActivity(payload: OfflineActivityPayload) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).add({ payload });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if ("serviceWorker" in navigator && "SyncManager" in window) {
    const reg = await navigator.serviceWorker.ready;
    // @ts-expect-error SyncManager is not in all TS lib DOM versions
    await reg.sync?.register?.("scos-flush-activities");
  }
}

export async function countQueuedActivities(): Promise<number> {
  if (typeof indexedDB === "undefined") return 0;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
