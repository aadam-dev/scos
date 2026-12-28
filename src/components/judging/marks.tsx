import { countsText, mark, TOP_SCORE, type Criterion } from "@/lib/awareness/judging";

/** The judges' average on each criterion, as a bar out of 5. */
export function Marks({ criteria, averages }: { criteria: Pick<Criterion, "key" | "title" | "weight">[]; averages: Record<string, number> }) {
  return (
    <dl className="grid gap-3">
      {criteria.map((c) => {
        const v = Number(averages[c.key] ?? 0);
        return (
          <div key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1.5">
            <dt className="text-[0.875rem] text-ink">
              {c.title}
              {countsText(c.weight) ? <span className="ml-2 text-[0.75rem] text-ink-3">{countsText(c.weight)}</span> : null}
            </dt>
            <dd className="num text-[0.875rem] text-ink">
              {mark(v)} <span className="text-ink-3">/ {TOP_SCORE}</span>
            </dd>
            <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full rounded-full bg-brand" style={{ width: `${(v / TOP_SCORE) * 100}%` }} />
            </div>
          </div>
        );
      })}
    </dl>
  );
}
