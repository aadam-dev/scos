"use client";

import { useState } from "react";
import { FLOW } from "@/content/demo/case";
import { cn } from "@/lib/utils";

/** The heart of the case: one school visit in Awareness Month, as it travels today and in SCOS. */
export function Flow() {
  const [scos, setScos] = useState(false);
  return (
    <figure className="rounded-panel border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <figcaption className="font-medium">One school visit in Awareness Month</figcaption>
        <div role="group" aria-label="How the work travels" className="flex rounded-full bg-surface-2 p-1">
          {([[false, "Today"], [true, "With SCOS"]] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={scos === v} onClick={() => setScos(v)} className={cn("press min-h-9 rounded-full px-4 text-sm transition-colors duration-150", scos === v ? "bg-surface font-medium text-ink shadow-sm" : "text-ink-2 hover:text-ink")}>{label}</button>
          ))}
        </div>
      </div>
      <ol className="mt-4 divide-y divide-line">
        {FLOW.map((f, i) => (
          <li key={f.what} className="grid min-h-16 grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-3 py-3 sm:grid-cols-[1.75rem_9rem_minmax(0,1fr)]">
            <span aria-hidden className={cn("num grid size-7 place-items-center rounded-full border text-sm font-medium transition-colors duration-200", scos ? "border-transparent bg-[var(--iou-deep)] text-white" : "border-dashed border-ink-3 text-ink-3")}>{i + 1}</span>
            <span className="font-medium">{f.what}</span>
            <span key={String(scos)} className={cn("step-in text-[0.9375rem] max-sm:col-start-2", scos ? "text-ink" : "text-ink-2")}>{scos ? f.scos : f.today}</span>
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="mt-3 border-t border-line pt-3 text-sm text-ink-2">
        {scos ? "Put in once by the person who did it. Nobody collects it again." : "Collected, asked for and typed again, for every activity in the month."}
      </p>
    </figure>
  );
}
