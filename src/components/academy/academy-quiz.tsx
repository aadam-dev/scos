"use client";

import { useState } from "react";
import { submitAcademyQuiz } from "@/actions/public-tools";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { WButton } from "@/components/workspace";
import { academyQuiz, QUIZ_PASS_PERCENT } from "@/content/academy/quiz";

export function AcademyQuiz({ alreadyPassed }: { alreadyPassed: boolean }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  /** The answers as they stood when last checked, so changing one clears its note. */
  const [checked, setChecked] = useState<Record<string, number>>({});
  const done = Object.keys(answers).length;
  const right = academyQuiz.filter((q) => checked[q.id] === q.correctIndex).length;

  return (
    <form action={submitAcademyQuiz} className="grid gap-8">
      <p className="text-[0.875rem] text-ink-2">
        {alreadyPassed ? "You have passed. You can take it again whenever you like." : `Get ${QUIZ_PASS_PERCENT}% right to pass. You can check your answers first, and try as often as you need.`}
      </p>
      {academyQuiz.map((q, i) => {
        const picked = answers[q.id];
        const seen = picked !== undefined && checked[q.id] === picked;
        return (
          <fieldset key={q.id} className="grid max-w-[46rem] gap-2">
            <legend className="mb-2 text-sm font-medium">
              <span className="num mr-2 text-ink-3">{i + 1}</span>
              {q.prompt}
            </legend>
            {q.options.map((option, n) => (
              <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-line-strong px-3.5 py-2 text-sm transition-colors duration-150 hover:border-ink-3 has-checked:border-brand has-checked:bg-brand-tint">
                <input type="radio" name={q.id} value={n} required className="accent-[var(--brand)]" onChange={() => setAnswers((a) => ({ ...a, [q.id]: n }))} />
                {option}
              </label>
            ))}
            {seen ? (
              <p role="status" className={picked === q.correctIndex ? "text-[0.8125rem] text-pos" : "rounded-control bg-warn-soft px-3.5 py-2.5 text-[0.8125rem] text-ink"}>
                {picked === q.correctIndex ? "That's right." : q.explain}
              </p>
            ) : null}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <FormSubmitButton pendingLabel="Sending...">Finish the quiz</FormSubmitButton>
        <WButton type="button" variant="secondary" disabled={!done} onClick={() => setChecked(answers)}>
          Check my answers
        </WButton>
        <p role="status" className="text-[0.8125rem] text-ink-3">
          {Object.keys(checked).length ? `${right} right so far` : `${done} of ${academyQuiz.length} answered`}
        </p>
      </div>
    </form>
  );
}
