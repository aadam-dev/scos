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
  /** Who wrote it, so nobody else who signs in on this device sends it as their own. */
  owner: string;
  /** Becomes the log's own id, so sending it twice still saves it once. */
  key: string;
  /** Other members who were there. */
  people?: string[];
  /** Also draft it as Awareness Month evidence. */
  awareness?: "team_activity" | "individual_outreach";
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

/** Fired on the window once kept logs have reached the logbook. */
export const FLUSHED = "scos:activities-sent";

/** Asks the worker to send what is kept here. Needed on iPhones, which have no background sync. */
export async function flushOfflineActivities(): Promise<number> {
  if (!("serviceWorker" in navigator) || !navigator.onLine || !(await countQueuedActivities())) return 0;
  const worker = (await navigator.serviceWorker.ready).active;
  if (!worker) return 0;
  const sent = await new Promise<number>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const give = setTimeout(() => resolve(0), 30_000);
    port1.onmessage = (e) => {
      clearTimeout(give);
      resolve(Number(e.data?.sent) || 0);
    };
    worker.postMessage({ type: "flush-activities" }, [port2]);
  });
  if (sent) window.dispatchEvent(new Event(FLUSHED));
  return sent;
}

/** Queue an hour log while offline; the service worker sends it once there is a connection. */
export async function queueOfflineActivity(payload: OfflineActivityPayload) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).add({ payload });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  // The log is safe by now. A browser that refuses background sync must not turn that into an error.
  if ("serviceWorker" in navigator && "SyncManager" in window) {
    void navigator.serviceWorker.ready
      // @ts-expect-error SyncManager is not in all TS lib DOM versions
      .then((reg) => reg.sync?.register?.("scos-flush-activities"))
      .catch(() => undefined);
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
