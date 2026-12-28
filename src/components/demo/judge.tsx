"use client";

import { CriterionField } from "@/components/judging/criterion-field";
import { WButton } from "@/components/workspace/button";
import { DEFAULT_CRITERIA, maxTotal, sheetTotal } from "@/lib/awareness/judging";
import { exercise, Spot } from "./engine";
import { Facts, Sheet } from "./parts";

const all = (scores: Record<string, number>) => DEFAULT_CRITERIA.every((c) => scores[c.key] !== undefined);

const score = exercise<{ read: boolean; scores: Record<string, number>; finished: boolean }>({
  screen: "Judging: Nairobi's report",
  initial: () => ({ read: false, scores: {}, finished: false }),
  steps: [
    { key: "read", say: "Read the report first, then say you have.", done: (s) => s.read, auto: (s) => ({ ...s, read: true }) },
    { key: "score", say: "Give each question a score from 0 to 5. The text under it says what that score means.", done: (s) => all(s.scores), auto: (s) => ({ ...s, scores: { activities: 4, reach: 4, teamwork: 5, evidence: 3, report: 4, ...s.scores } }) },
    { key: "finish", say: "Finish. In SCOS every tap is saved as you go.", done: (s) => s.finished, auto: (s) => ({ ...s, finished: true }) },
  ],
  Screen: ({ s, set }) => (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Sheet title="The report">
        <Facts items={[["Activities", "Five school talks, a mosque open day and a radio interview"], ["People reached", "About 640"], ["Members taking part", "15 of 17"], ["Evidence", "12 photos, one activity without any"], ["Lesson", "Talks before midday had twice the audience"]]} />
        <Spot name="read" className="w-fit">
          <WButton type="button" size="lg" variant="secondary" disabled={s.read} onClick={() => set({ read: true })}>{s.read ? "Read" : "I've read it"}</WButton>
        </Spot>
      </Sheet>
      {s.read ? (
        <Sheet
          title="Your scores"
          className="step-in"
          actions={<p aria-live="polite" className="text-ink"><span className="num text-[1.5rem] leading-none font-light">{sheetTotal(DEFAULT_CRITERIA, s.scores)}</span><span className="num text-[0.8125rem] text-ink-3"> / {maxTotal(DEFAULT_CRITERIA)}</span></p>}
        >
          <Spot name="score">
            {DEFAULT_CRITERIA.map((c) => <CriterionField key={c.key} criterion={c} value={s.scores[c.key]} onGive={(v) => set({ scores: { ...s.scores, [c.key]: v } })} />)}
          </Spot>
          <Spot name="finish" className="w-fit"><WButton type="button" size="lg" disabled={!all(s.scores)} onClick={() => set({ finished: true })}>Finish this report</WButton></Spot>
        </Sheet>
      ) : null}
    </div>
  ),
});

export const EXERCISES = { "score-a-report": score };
