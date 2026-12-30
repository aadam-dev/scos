"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { WButton } from "@/components/workspace/button";
import { JOURNEY } from "@/content/demo/case";
import { cn } from "@/lib/utils";

/** One activity, followed from a member's phone to the published result. Press a step, or walk through with Next. */
export function Journey() {
  const [at, setAt] = useState(0);
  const step = JOURNEY[at]!;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-10">
      <ol className="flex gap-1.5 lg:grid lg:gap-0">
        {JOURNEY.map((s, i) => (
          <li key={s.name} className="relative min-w-0 flex-1">
            {i < JOURNEY.length - 1 ? <span aria-hidden className={cn("absolute top-10 left-[1.4375rem] hidden h-[calc(100%-2.25rem)] w-0.5 lg:block", i < at ? "bg-pos" : "bg-line")} /> : null}
            <button type="button" aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)} className={cn("press flex min-h-11 w-full items-center gap-3 rounded-[14px] text-left max-lg:justify-center lg:min-h-14 lg:px-2.5", i === at && "lg:bg-surface-2")}>
              <span aria-hidden className={cn("num relative grid size-7 shrink-0 place-items-center rounded-full text-sm font-medium transition-colors duration-200", i < at ? "bg-pos text-surface" : i === at ? "bg-[var(--iou-deep)] text-white" : "bg-brand-soft text-brand-strong")}>{i < at ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}</span>
              <span className={cn("max-lg:sr-only", i === at ? "font-medium text-ink" : "text-ink-2")}>{s.name}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-col rounded-panel border border-line bg-surface p-5 sm:p-7">
        <div key={at} aria-live="polite" className="step-in">
          <p className="text-sm text-ink-3">{step.who}</p>
          <h3 className="mt-1 text-[1.375rem] leading-snug font-medium">{step.name}</h3>
          <p className="mt-2 max-w-[52ch] text-ink-2 sm:min-h-[4.5em]">{step.text}</p>
          <dl className="mt-5 divide-y divide-line rounded-[14px] bg-surface-2 px-4">
            {step.shows.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 py-3 text-[0.9375rem]"><dt className="text-ink-2">{k}</dt><dd className="num text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <WButton type="button" variant="quiet" size="lg" disabled={at === 0} onClick={() => setAt(at - 1)}><ArrowLeft aria-hidden /> Back</WButton>
          {at < JOURNEY.length - 1 ? (
            <WButton type="button" size="lg" onClick={() => setAt(at + 1)}>Next <ArrowRight aria-hidden /></WButton>
          ) : (
            <WButton type="button" variant="secondary" size="lg" onClick={() => setAt(0)}>From the start</WButton>
          )}
        </div>
      </div>
    </div>
  );
}
