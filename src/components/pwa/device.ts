"use client";

import { useSyncExternalStore } from "react";
import { dropPushDevice, savePushDevice } from "@/actions/push";

/** What this device can do: whether SCOS is installed on it, and whether it can show alerts. */
interface InstallPrompt extends Event { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> }
export type Platform = "ios" | "android" | "computer";
export interface Device {
  ready: boolean;
  installed: boolean;
  /** The browser offered its own install window. */
  canPrompt: boolean;
  platform: Platform;
  alerts: "unsupported" | "blocked" | "off" | "on";
}

const before: Device = { ready: false, installed: false, canPrompt: false, platform: "computer", alerts: "unsupported" };
let state = before;
let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (part: Partial<Device>) => {
  state = { ...state, ...part };
  listeners.forEach((l) => l());
};

const platform = (): Platform => {
  const ua = navigator.userAgent;
  // An iPad asks for desktop pages and calls itself a Mac, but a Mac has no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "computer";
};
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const current = async () => (supported() ? ((await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null) : null);

async function readAlerts() {
  if (!supported()) return set({ alerts: "unsupported" });
  if (Notification.permission === "denied") return set({ alerts: "blocked" });
  set({ alerts: Notification.permission === "granted" && (await current()) ? "on" : "off" });
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    set({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    set({ installed: true, canPrompt: false });
  });
}

let started = false;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    const standalone = matchMedia("(display-mode: standalone)");
    const installed = () => standalone.matches || (navigator as { standalone?: boolean }).standalone === true;
    standalone.addEventListener("change", () => set({ installed: installed() }));
    // After this render, so the first paint matches the server's.
    queueMicrotask(() => {
      set({ ready: true, installed: installed(), platform: platform() });
      void readAlerts();
    });
  }
  return () => void listeners.delete(listener);
}
export const useDevice = () => useSyncExternalStore(subscribe, () => state, () => before);

/** Opens the browser's own install window. False when there is none, so the caller can show the steps instead. */
export async function install(): Promise<boolean> {
  if (!offer) return false;
  const asked = offer;
  offer = null;
  const { outcome } = await asked.prompt();
  set({ canPrompt: false, installed: state.installed || outcome === "accepted" });
  return true;
}

const flag = (userId: string) => `scos:alerts:${userId}`;
const remember = (userId: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(flag(userId), "1");
    else localStorage.removeItem(flag(userId));
  } catch { /* storage unavailable: alerts still work until sign-out */ }
};
const wanted = (userId: string) => {
  try { return localStorage.getItem(flag(userId)) === "1"; } catch { return false; }
};

async function register(publicKey: string) {
  const worker = await navigator.serviceWorker.ready;
  const make = () => worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  // One made with an older key can't be reused.
  const sub = await make().catch(async () => {
    await (await worker.pushManager.getSubscription())?.unsubscribe();
    return make();
  });
  const { endpoint, keys } = sub.toJSON();
  const saved = await savePushDevice({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
  if (!saved.ok) await sub.unsubscribe();
  return saved;
}

export async function alertsOn(publicKey: string, userId: string): Promise<{ ok: boolean; message: string }> {
  if ((await Notification.requestPermission()) !== "granted") {
    await readAlerts();
    return { ok: false, message: "Your browser didn't allow alerts. You can change that in its settings for this site." };
  }
  try {
    const saved = await register(publicKey);
    if (saved.ok) remember(userId, true);
    await readAlerts();
    return saved;
  } catch {
    await readAlerts();
    return { ok: false, message: "Alerts couldn't be switched on in this browser. Try again, or use another browser." };
  }
}

export async function alertsOff(userId: string) {
  const sub = await current();
  remember(userId, false);
  if (sub) {
    await dropPushDevice(sub.endpoint);
    await sub.unsubscribe();
  }
  await readAlerts();
}

/** Someone who switched alerts on here gets them back after signing in again. */
export async function restoreAlerts(publicKey: string, userId: string) {
  if (!supported() || Notification.permission !== "granted" || !wanted(userId)) return;
  await register(publicKey).catch(() => undefined);
  await readAlerts();
}

/** Signed out: this device must not show the last person's alerts or count. */
export async function forgetAlerts() {
  if (typeof navigator === "undefined") return;
  await (navigator as { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => undefined);
  await (await current().catch(() => null))?.unsubscribe().catch(() => undefined);
}
