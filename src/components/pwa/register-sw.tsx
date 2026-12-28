"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { forgetAlerts } from "./device";

/** Pages the offline worker kept for this person. Removed whenever the sign-in page shows. */
export async function forgetOfflinePages() {
  if (typeof window === "undefined" || !("caches" in window)) return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith("scos-shell")).map((k) => caches.delete(k)));
}

/** Registers the offline service worker (also on localhost, so the offline queue can be tested). */
export function RegisterServiceWorker() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* ignore: private mode / unsupported */
    });
  }, []);
  useEffect(() => {
    // Signed out, or the session ended: nothing from the last person stays on this device.
    if (pathname !== "/login") return;
    void forgetOfflinePages();
    void forgetAlerts();
  }, [pathname]);
  return null;
}
