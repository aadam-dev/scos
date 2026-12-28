/* SCOS offline queue: keeps the logbook form usable offline and retries queued hour logs.
 *
 * Pages always come from the network. A page is only kept for offline use when it is one
 * of OFFLINE_PAGES, and the browser only shows that copy when the network fails. Pages are
 * never answered from the cache first: committee records change (sign-offs, registers,
 * money), and a signed-in page must not outlive the session on a shared device.
 */
const CACHE = "scos-shell-v2";
const QUEUE = "scos-offline-activities";
const OFFLINE_PAGES = ["/activities/new"];
const OFFLINE_FALLBACK = "/activities/new";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Drop every older cache, including v1, which held signed-in pages answered cache-first.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "scos-clear") event.waitUntil(caches.delete(CACHE));
});

/* A phone alert. The number on the icon is the count of unread notifications. */
self.addEventListener("push", (event) => {
  let n = {};
  try {
    n = event.data ? event.data.json() : {};
  } catch {
    // Shown as a plain alert below.
  }
  const badge = Number(n.unread) || 0;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(n.title || "SCOS", {
        body: n.body || "",
        tag: n.tag,
        icon: "/brand/scos-192.png",
        badge: "/brand/scos-badge-96.png",
        data: { href: n.href || "/notifications" },
      }),
      self.navigator.setAppBadge ? self.navigator.setAppBadge(badge).catch(() => undefined) : undefined,
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.href || "/notifications", self.location.origin);
  // Only ever a page of SCOS.
  const href = target.origin === self.location.origin ? target.href : self.location.origin + "/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => "navigate" in w);
      if (!open) return self.clients.openWindow(href);
      await open.focus();
      return open.navigate(href).catch(() => self.clients.openWindow(href));
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Built files are content-hashed and never change: cache-first is safe.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode !== "navigate") return;

  // Signing in or out: forget every kept page.
  if (url.pathname === "/login") {
    event.waitUntil(clearPages());
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && !response.redirected && OFFLINE_PAGES.includes(url.pathname)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(url.pathname, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(url.pathname)) || (await caches.match(OFFLINE_FALLBACK)) || Response.error()),
  );
});

async function clearPages() {
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.filter((req) => !new URL(req.url).pathname.startsWith("/_next/static/")).map((req) => cache.delete(req)));
}

self.addEventListener("sync", (event) => {
  if (event.tag === "scos-flush-activities") {
    event.waitUntil(flushQueue());
  }
});

/* iPhones and some other browsers have no background sync, so an open page asks instead. */
self.addEventListener("message", (event) => {
  if (event.data?.type !== "flush-activities") return;
  event.waitUntil(flushQueue().then((sent) => event.ports[0]?.postMessage({ sent }), () => event.ports[0]?.postMessage({ sent: 0 })));
});

/* One run at a time, so a log can't be sent twice when both ask together. */
let flushing = null;
function flushQueue() {
  flushing ??= sendQueue().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function sendQueue() {
  const db = await openQueue();
  const items = await readAll(db);
  let sent = 0;
  for (const item of items) {
    try {
      const res = await fetch("/api/offline/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
        credentials: "include",
        // Signed out: a redirect to the sign-in page is not a saved log.
        redirect: "manual",
      });
      if (!res.ok) continue;
      await remove(db, item.id);
      sent += 1;
    } catch {
      // stay queued
    }
  }
  return sent;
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
