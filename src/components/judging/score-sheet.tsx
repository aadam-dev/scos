"use client";

import Link from "@/components/workspace/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronUp } from "lucide-react";
import { giveComment, giveScore } from "@/actions/judge";
import { CriterionField } from "@/components/judging/criterion-field";
import { buttonClass } from "@/components/workspace/button";
import { maxTotal, sheetTotal, type Criterion } from "@/lib/awareness/judging";
import { cn } from "@/lib/utils";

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
  const box = useRef<HTMLTextAreaElement>(null);
  // A comment that could not be saved stays in the box, so it is tried again rather than forgotten.
  const unsaved = useRef(false);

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
      if (unsaved.current && box.current) comment(box.current.value);
      else setStatus((s) => (s?.bad ? s : { text: "All saved" }));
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
    unsaved.current = false;
    if (value.trim() === savedComment.current.trim()) return;
    void run(
      () => giveComment(judgeKey, reportId, value),
      () => {
        unsaved.current = true;
      },
    ).then((ok) => {
      if (ok) savedComment.current = value;
    });
  }

  const retry = useRef(() => {});
  useEffect(() => {
    retry.current = () => {
      if (unsaved.current && box.current) comment(box.current.value);
    };
  });
  useEffect(() => {
    const again = () => retry.current();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);

  return (
    <aside
      aria-label={`Your scores for ${committee}`}
      className="fixed inset-x-0 bottom-0 z-20 flex max-h-[85dvh] flex-col rounded-t-[20px] border-t border-line bg-surface shadow-pop lg:sticky lg:inset-x-auto lg:top-4 lg:bottom-auto lg:max-h-[calc(100dvh-2rem)] lg:rounded-panel lg:border lg:shadow-card"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Your scores</p>
          <p role="status" className={cn("text-[0.75rem]", status?.bad ? "text-neg" : "truncate text-ink-3")}>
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
            ref={box}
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
