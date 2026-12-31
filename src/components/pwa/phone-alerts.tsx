"use client";

import { BellRing, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { WButton } from "@/components/workspace/button";
import { alertsOff, alertsOn, useDevice } from "./device";
import { InstallButton } from "./install-button";

/** Alerts for this one device, with the reason in words whenever they can't be switched on. */
export function PhoneAlerts({ pushKey, userId }: { pushKey: string | null; userId: string }) {
  const device = useDevice();
  const [pending, begin] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  const iosFirst = device.platform === "ios" && !device.installed;
  const text = !pushKey
    ? "Alerts aren't set up on this SCOS yet."
    : iosFirst
      ? "On an iPhone or iPad, add SCOS to your Home Screen first. Open it from there and switch alerts on."
      : { unsupported: "This browser can't show alerts. Try Chrome, Edge, Firefox or Safari.", blocked: "Alerts are blocked for SCOS in this browser. Allow notifications in its settings for this site, then come back.", off: "Get an alert when something needs you, even when SCOS is closed. The SCOS icon shows how many are waiting.", on: "Alerts are on for this device. The SCOS icon shows how many are waiting." }[device.alerts];
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card bg-surface p-5 shadow-card">
      <BellRing className="size-5 text-ink-3" aria-hidden />
      <div className="grid min-w-0 flex-1 basis-64 gap-1"><p className="text-sm text-ink-2">{text}</p>{said ? <p role="status" className="text-sm text-ink">{said}</p> : null}</div>
      {!device.ready || !pushKey ? null : iosFirst ? (
        <InstallButton label="Show me how" className="text-sm font-medium text-brand" />
      ) : device.alerts === "off" ? (
        <WButton type="button" disabled={pending} onClick={() => begin(async () => setSaid((await alertsOn(pushKey, userId)).message))}>{pending ? "Switching on..." : "Turn on alerts"}</WButton>
      ) : device.alerts === "on" ? (
        <WButton type="button" variant="secondary" disabled={pending} onClick={() => begin(async () => { await alertsOff(userId); setSaid("Alerts are off for this device."); })}>Turn off</WButton>
      ) : null}
    </div>
  );
}

const HIDE = { install: "scos:device-card-until", alerts: "scos:alerts-card-until" } as const;
/** On Home until it is done or put away: install first, then alerts. Each comes back after two weeks. Where alerts work without installing, putting one away still offers the other. */
export function DeviceCard({ pushKey, userId }: { pushKey: string | null; userId: string }) {
  const device = useDevice();
  const [hidden, setHidden] = useState<{ install: boolean; alerts: boolean } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const away = (key: string) => { try { return Number(localStorage.getItem(key) ?? 0) > Date.now(); } catch { return false; } };
      setHidden({ install: away(HIDE.install), alerts: away(HIDE.alerts) });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const canAlert = Boolean(pushKey) && device.alerts === "off" && (device.installed || device.platform !== "ios");
  const step = !device.installed && !hidden?.install ? "install" : canAlert && !hidden?.alerts ? "alerts" : null;
  if (!device.ready || !hidden || !step) return null;
  const later = () => {
    try { localStorage.setItem(HIDE[step], String(Date.now() + 14 * 86_400_000)); } catch { /* it simply shows again */ }
    setSaid(null);
    setHidden({ ...hidden, [step]: true });
  };
  return (
    <aside aria-label="SCOS on this device" className="enter mt-4 flex items-start gap-3.5 rounded-panel bg-brand-tint p-4 sm:items-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static icon */}
      <img src="/brand/scos-192.png" alt="" width={44} height={44} className="rounded-[11px] shadow-card" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
          <p className="font-medium text-ink">{step === "install" ? "Put SCOS on this device" : "Turn on alerts"}</p>
          <p className="text-[0.8125rem] text-ink-2">{said ?? (step === "install" ? "Open it like any other app, with a count of what is waiting on its icon." : "Hear about meetings, tasks and anything that needs you, even when SCOS is closed.")}</p>
        </div>
        {step === "install" ? <InstallButton label="Install" className="h-9 rounded-full bg-[var(--btn-bg)] px-4 text-sm font-medium text-[var(--btn-ink)]" /> : <WButton type="button" disabled={pending} onClick={() => begin(async () => setSaid((await alertsOn(pushKey!, userId)).message))}>Turn on</WButton>}
      </div>
      <button type="button" onClick={later} aria-label="Not now" className="press -mt-1 -mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface hover:text-ink"><X className="size-4" aria-hidden /></button>
    </aside>
  );
}
