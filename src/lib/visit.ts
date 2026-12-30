/**
 * First-party visit counting for my back office (aadambuilds.dev/office): pages, what people tried and
 * time on the page. Nothing is sent for visitors with Do Not Track or Global Privacy Control, for my own
 * devices (see mine below), or from anywhere but the live address.
 * The portfolio's src/lib/office/sites.ts checks everything again on arrival.
 */
const HOST = "scos.aadambuilds.dev";
const OFFICE = "https://aadambuilds.dev/api/track";
const IGNORE = "scout-ignore";

/**
 * My own browser. aadambuilds.dev sets a cookie for every subdomain when I open the Office or
 * /?scout-ignore=1 there; the same address here marks only this site.
 */
function mine() {
  try {
    return document.cookie.split("; ").includes(`${IGNORE}=1`) || localStorage.getItem(IGNORE) === "1";
  } catch {
    return false;
  }
}

type Item = { type: "view" | "kit"; path: string; name?: string; detail?: string };

/** Where to send, or null to send nothing. NEXT_PUBLIC_VISITS_URL is for testing on this computer. */
const target = () => (location.hostname === HOST ? OFFICE : process.env.NEXT_PUBLIC_VISITS_URL || null);

function keep(store: () => Storage, key: string) {
  try {
    const s = store();
    let v = s.getItem(key);
    if (!v) s.setItem(key, (v = crypto.randomUUID()));
    return v;
  } catch {
    return null;
  }
}

/** The address as it was opened: a page may tidy its own query before counting starts. */
let opened = typeof location === "undefined" ? "" : location.search;
let url: string | null = null;
let sid = "";
let vid: string | undefined;
const queue: Item[] = [];
let page = "";
let first = true;
let shown = 0; // ms on screen this visit
let since = 0;
let timer = 0;
const sent = new Set<string>();

function pause() {
  if (since) shown += performance.now() - since;
  since = 0;
  try {
    sessionStorage.setItem("visit-ms", String(Math.round(shown)));
  } catch {}
}

function flush(leaving = false) {
  window.clearTimeout(timer);
  timer = 0;
  if (!url || (!queue.length && !leaving)) return;
  const seconds = Math.round((shown + (since ? performance.now() - since : 0)) / 1000);
  const body: Record<string, unknown> = { sid, vid, seconds, items: queue.splice(0, 50) };
  if (first) {
    first = false;
    if (document.referrer && !document.referrer.startsWith(location.origin)) body.ref = document.referrer;
    body.utm = Object.fromEntries([...new URLSearchParams(opened)].filter(([k]) => k.startsWith("utm_")));
  }
  const text = JSON.stringify(body);
  // Plain text, so the browser asks no permission first. The answer is never read.
  if (leaving && navigator.sendBeacon?.(url, new Blob([text], { type: "text/plain" }))) return;
  void fetch(url, { method: "POST", mode: "no-cors", credentials: "omit", keepalive: true, body: text, headers: { "Content-Type": "text/plain" } }).catch(() => {});
}

function push(i: Item) {
  queue.push(i);
  if (i.type === "view") flush();
  else if (!timer) timer = window.setTimeout(() => flush(), 4000);
}

/** Something a visitor did. The same thing counts once per page load, so dragging and repeat presses stay quiet. */
export function track(name: string, detail?: string) {
  if (!url || !page) return;
  const key = `${page}|${name}|${detail ?? ""}`;
  if (sent.has(key)) return;
  sent.add(key);
  push({ type: "kit", path: page, name, detail });
}

export function viewPage(path: string) {
  if (!url) return;
  page = path;
  push({ type: "view", path });
}

const mark = (e: Event, selector: string) => {
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null;
  if (el?.dataset.visit) track(el.dataset.visit, el.dataset.visitDetail);
};
// Anything marked data-visit counts when pressed, or when played if it is a video.
const onClick = (e: Event) => mark(e, "[data-visit]:not(video)");
const onPlay = (e: Event) => mark(e, "video[data-visit]");
const onHide = () => {
  if (document.visibilityState === "hidden") {
    pause();
    flush(true);
  } else since ||= performance.now();
};
const onLeave = () => {
  pause();
  flush(true);
};

/** Starts counting. Returns how to stop. */
export function startVisit() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return () => {};
  if (mine()) return () => {};
  url = target();
  if (!url) return () => {};
  sid ||= keep(() => sessionStorage, "visit-sid") ?? crypto.randomUUID();
  vid = keep(() => localStorage, "visit-vid") ?? undefined;
  try {
    shown = Number(sessionStorage.getItem("visit-ms")) || 0;
  } catch {}
  since = document.visibilityState === "visible" ? performance.now() : 0;
  document.addEventListener("click", onClick, true);
  document.addEventListener("play", onPlay, true);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", onLeave);
  return () => {
    onLeave();
    url = null;
    page = "";
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("play", onPlay, true);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", onLeave);
  };
}

/** ?scout-ignore=1 stops counting this browser, =0 starts again. Returns what to say, or null. */
export function ignoreSwitch() {
  const v = new URLSearchParams(opened).get(IGNORE) ?? new URLSearchParams(location.search).get(IGNORE);
  if (v !== "1" && v !== "0") return null;
  try {
    if (v === "1") localStorage.setItem(IGNORE, "1");
    else {
      localStorage.removeItem(IGNORE);
      document.cookie = `${IGNORE}=; path=/; max-age=0; domain=aadambuilds.dev`; // the shared one too
    }
  } catch {
    return "This browser blocks storage, so the choice can't be kept";
  }
  opened = "";
  const at = new URL(location.href);
  at.searchParams.delete(IGNORE);
  history.replaceState(history.state, "", at.pathname + at.search + at.hash);
  return v === "1" ? "This browser won't be counted" : "This browser is counted again";
}
