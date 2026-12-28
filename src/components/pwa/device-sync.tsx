"use client";

import { useEffect } from "react";
import { restoreAlerts } from "./device";

/** Keeps the number on the SCOS icon equal to the unread notifications, and alerts switched on for the person signed in. */
export function DeviceSync({ unread, userId, pushKey }: { unread: number; userId: string; pushKey: string | null }) {
  useEffect(() => {
    const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [unread]);
  useEffect(() => {
    if (pushKey) void restoreAlerts(pushKey, userId);
  }, [pushKey, userId]);
  return null;
}
