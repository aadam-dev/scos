"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, Check, ChevronUp } from "lucide-react";
import { giveComment, giveScore } from "@/actions/judge";
import { buttonClass } from "@/components/workspace/button";
import { countsText, maxTotal, sheetTotal, type Criterion } from "@/lib/awareness/judging";
import { cn } from "@/lib/utils";

const VALUES = [0, 1, 2, 3, 4, 5];

/**
 * The scoring sheet. Beside the report on a laptop; on a phone it rests at the
 * bottom of the screen and opens over the report. Every tap is saved at once, and a
 * score that could not be saved goes back to what it was, so what shows is what counts.
 */
export function ScoreSheet({
  judgeKey,
  reportId,
  committee,
  criteria,
  initialScores,
  initialComment,
  next,
}: {
  judgeKey: string;
  reportId: string;
  committee: string;
  criteria: Criterion[];
  initialScores: Record<string, number>;
  initialComment: string;
  next: { href: string; label: string };
}) {
  const [scores, setScores] = useState(initialScores);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);
  const saved = useRef(initialScores);
  const savedComment = useRef(initialComment);
  const waiting = useRef(0);

  const done = criteria.filter((c) => scores[c.key] !== undefined).length;
  const complete = done === criteria.length;
  const total = sheetTotal(criteria, scores);

  async function run(save: () => Promise<{ ok: boolean; message: string }>, undo?: () => void) {
    waiting.current += 1;
    setStatus({ text: "Saving…" });
    let result: { ok: boolean; message: string };
    try {
      result = await save();
    } catch {
      result = { ok: false, message: "No connection, so that wasn't saved. Try again." };
    }
    waiting.current -= 1;
    if (!result.ok) {
      undo?.();
      setStatus({ text: result.message, bad: true });
    } else if (waiting.current === 0) {
      setStatus((s) => (s?.bad ? s : { text: "All saved" }));
    }
    return result.ok;
  }

  function give(key: string, value: number) {
    setScores((s) => ({ ...s, [key]: value }));
    void run(
      () => giveScore(judgeKey, reportId, key, value),
      () =>
        setScores((s) => {
          const back = { ...s };
          if (saved.current[key] === undefined) delete back[key];
          else back[key] = saved.current[key]!;
          return back;
        }),
    ).then((ok) => {
      if (ok) saved.current = { ...saved.current, [key]: value };
    });
  }

  function comment(value: string) {
    if (value.trim() === savedComment.current.trim()) return;
    void run(() => giveComment(judgeKey, reportId, value)).then((ok) => {
      if (ok) savedComment.current = value;
    });
  }

  return (
    <aside
      aria-label={`Your scores for ${committee}`}
      className="fixed inset-x-0 bottom-0 z-20 flex max-h-[85dvh] flex-col rounded-t-[20px] border-t border-line bg-surface shadow-pop lg:sticky lg:inset-x-auto lg:top-4 lg:bottom-auto lg:max-h-[calc(100dvh-2rem)] lg:rounded-panel lg:border lg:shadow-card"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Your scores</p>
          <p role="status" className={cn("truncate text-[0.75rem]", status?.bad ? "text-neg" : "text-ink-3")}>
            {status?.text ?? (complete ? "All scored. You can still change them." : `${done} of ${criteria.length} scored`)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-ink" aria-label={`${total} out of ${maxTotal(criteria)}`}>
            <span className="num text-[1.75rem] leading-none font-light">{total}</span>
            <span className="num text-[0.8125rem] text-ink-3"> / {maxTotal(criteria)}</span>
          </p>
          <button type="button" aria-expanded={open} aria-controls="score-body" onClick={() => setOpen((o) => !o)} className={buttonClass(open ? "secondary" : "primary", "md", "lg:hidden")}>
            {open ? "Read on" : "Score"} <ChevronUp className={cn("transition-transform duration-150", open && "rotate-180")} aria-hidden />
          </button>
        </div>
      </div>

      <div id="score-body" className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line px-4 pb-5 sm:px-5 lg:block", !open && "hidden")}>
        {criteria.map((c) => (
          <CriterionField key={c.key} criterion={c} value={scores[c.key]} onGive={(v) => give(c.key, v)} />
        ))}
        <div className="grid gap-1.5 pt-4">
          <label htmlFor="judge-comment" className="text-sm font-medium text-ink">
            Comment for the committee <span className="font-normal text-ink-3">(optional)</span>
          </label>
          <textarea
            id="judge-comment"
            rows={3}
            maxLength={1500}
            defaultValue={initialComment}
            onBlur={(e) => comment(e.target.value)}
            className="w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] sm:text-sm"
          />
          <p className="text-xs text-ink-3">They read this after the results are published, without your name.</p>
        </div>
        <Link href={next.href} className={buttonClass(complete ? "primary" : "secondary", "lg", "mt-4 w-full")}>
          {next.label} <ArrowRight aria-hidden />
        </Link>
      </div>
    </aside>
  );
}

function CriterionField({ criterion: c, value, onGive }: { criterion: Criterion; value: number | undefined; onGive: (v: number) => void }) {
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
