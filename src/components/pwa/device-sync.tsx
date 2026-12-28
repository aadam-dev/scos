"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { flushOfflineActivities } from "@/lib/offline-queue";
import { restoreAlerts } from "./device";

/** Sends logs written offline, and keeps the number on the SCOS icon equal to the unread notifications, and alerts switched on for the person signed in. */
export function DeviceSync({ unread, userId, pushKey }: { unread: number; userId: string; pushKey: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const nav = navigator as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [unread]);
  useEffect(() => {
    if (pushKey) void restoreAlerts(pushKey, userId);
  }, [pushKey, userId]);
  useEffect(() => {
    const send = () => void flushOfflineActivities().then((n) => { if (n) router.refresh(); }, () => undefined);
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [router]);
  return null;
}
