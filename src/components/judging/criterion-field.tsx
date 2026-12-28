"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { countsText, type Criterion } from "@/lib/awareness/judging";
import { cn } from "@/lib/utils";

const VALUES = [0, 1, 2, 3, 4, 5];

/** One question on the scoring sheet. Saves nothing itself, so the demo page uses it as it is. */
export function CriterionField({ criterion: c, value, onGive }: { criterion: Criterion; value: number | undefined; onGive: (v: number) => void }) {
  const [peek, setPeek] = useState<number | null>(null);
  const shown = peek ?? value;
  const counts = countsText(c.weight);
  return (
    <fieldset className="border-b border-line py-4">
      <legend className="float-left flex w-full items-center gap-2 text-sm font-medium text-ink">
        {c.title}
        {counts ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[0.6875rem] font-medium text-brand-strong">{counts}</span> : null}
        {value !== undefined ? <Check className="ml-auto size-4 text-pos" aria-label="Scored" /> : null}
      </legend>
      {c.about ? <p className="clear-both pt-0.5 text-[0.8125rem] text-ink-3">{c.about}</p> : null}
      <div className="clear-both mt-2.5 grid grid-cols-6 gap-1 rounded-[12px] bg-surface-2 p-1" onPointerLeave={() => setPeek(null)}>
        {VALUES.map((v) => (
          <label key={v} onPointerEnter={(e) => e.pointerType === "mouse" && setPeek(v)} className="relative cursor-pointer">
            <input type="radio" name={`score-${c.key}`} value={v} checked={value === v} onChange={() => onGive(v)} aria-label={`${v}: ${c.levels[v]}`} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span
              aria-hidden
              className="num grid h-11 place-items-center rounded-[9px] text-[0.9375rem] text-ink-2 transition-[background-color,color,transform] duration-150 peer-checked:bg-[var(--btn-bg)] peer-checked:font-semibold peer-checked:text-[var(--btn-ink)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--focus)] peer-active:scale-95 peer-[:not(:checked):hover]:bg-surface lg:h-9"
            >
              {v}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 min-h-[2.5em] text-[0.8125rem] leading-snug text-ink-2" aria-hidden>
        {shown === undefined ? <span className="text-ink-3">0 is the lowest, 5 the highest.</span> : <><span className="num font-medium">{shown}</span> · {c.levels[shown]}</>}
      </p>
      <details>
        <summary className="w-fit cursor-pointer text-[0.75rem] text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">What each score means</summary>
        <Levels levels={c.levels} className="mt-2" />
      </details>
    </fieldset>
  );
}

export function Levels({ levels, className }: { levels: string[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[1.25rem_minmax(0,1fr)] gap-y-1 text-[0.8125rem] text-ink-2", className)}>
      {levels.map((text, v) => (
        <div key={v} className="contents">
          <dt className="num font-medium text-ink">{v}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}
