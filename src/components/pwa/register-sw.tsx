"use client";

import { useEffect } from "react";

/** Registers the offline service worker once per session in production-like hosts. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      // Still register locally so installability / offline queue can be tested.
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* ignore: private mode / unsupported */
    });
  }, []);
  return null;
}
