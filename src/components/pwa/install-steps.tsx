"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { install, useDevice, type Platform } from "./device";

const STEPS: Record<Platform, { label: string; ways: { browser: string; steps: string[] }[] }> = {
  ios: { label: "iPhone or iPad", ways: [{ browser: "In Safari", steps: ["Open this page in Safari.", "Tap the Share button: a square with an arrow pointing up. If you don't see it, tap the three dots first.", "Scroll down and tap Add to Home Screen.", "Leave Open as Web App on if it is shown, then tap Add.", "Open SCOS from its new icon, sign in, and turn on alerts on your profile."] }] },
  android: { label: "Android", ways: [{ browser: "In Chrome", steps: ["Tap the three dots at the top right.", "Tap Add to Home screen, then Install.", "Open SCOS from its new icon, sign in, and turn on alerts."] }, { browser: "In Samsung Internet", steps: ["Tap the menu at the bottom right.", "Tap Add page to, then Home screen."] }] },
  computer: { label: "Computer", ways: [{ browser: "In Chrome or Edge", steps: ["Look at the right end of the address bar for the install icon and click it.", "Click Install. SCOS opens in its own window."] }, { browser: "In Safari on a Mac", steps: ["Open the File menu and choose Add to Dock.", "Click Add."] }] },
};

export function InstallSteps() {
  const device = useDevice();
  const [picked, setPicked] = useState<Platform | null>(null);
  const shown = picked ?? device.platform;
  if (device.installed) return <p className="mt-10 flex items-center gap-2 text-lg font-medium text-pos"><Check className="size-5" aria-hidden /> SCOS is installed on this device.</p>;
  return (
    <div className="mt-10 grid gap-8">
      {device.canPrompt ? <button type="button" onClick={() => void install()} className="press h-12 justify-self-start rounded-full bg-ink px-6 font-medium text-white hover:bg-brand">Install SCOS now</button> : null}
      <div role="group" aria-label="Your device" className="flex flex-wrap gap-2">
        {(Object.keys(STEPS) as Platform[]).map((p) => <button key={p} type="button" aria-pressed={shown === p} onClick={() => setPicked(p)} className={cn("press h-10 rounded-full border px-4 text-sm font-medium", shown === p ? "border-brand bg-brand-tint text-brand-strong" : "border-line bg-surface text-ink-2 hover:text-ink")}>{STEPS[p].label}</button>)}
      </div>
      {STEPS[shown].ways.map((w) => (
        <section key={w.browser} aria-label={w.browser}>
          <h2 className="text-lg font-medium text-ink">{w.browser}</h2>
          <ol className="mt-4 grid gap-3.5">{w.steps.map((s, i) => <li key={s} className="flex gap-3.5 leading-relaxed text-ink-2"><span className="num grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-medium text-brand-strong">{i + 1}</span><span>{s}</span></li>)}</ol>
        </section>
      ))}
    </div>
  );
}
