/* SCOS offline queue — caches the app shell and retries queued hour logs. */
const CACHE = "scos-shell-v1";
const QUEUE = "scos-offline-activities";
const SHELL = ["/", "/dashboard", "/activities", "/activities/new", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL).catch(() => undefined)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.url.includes("/api/") || request.url.includes("supabase")) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok && request.url.startsWith(self.location.origin)) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

self.addEventListener("sync", (event) => {
  if (event.tag === "scos-flush-activities") {
    event.waitUntil(flushQueue());
  }
});

async function flushQueue() {
  const db = await openQueue();
  const items = await readAll(db);
  for (const item of items) {
    try {
      const res = await fetch("/api/offline/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
        credentials: "include",
      });
      if (res.ok) await remove(db, item.id);
    } catch {
      // stay queued
    }
  }
}

function openQueue() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("items", { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readAll(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("items", "readonly");
    const req = tx.objectStore("items").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function remove(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("items", "readwrite");
    tx.objectStore("items").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
