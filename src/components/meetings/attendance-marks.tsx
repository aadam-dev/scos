"use client";

import { useState } from "react";
import { WButton } from "@/components/workspace";
import type { Mark } from "@/lib/meeting-minutes";
import { cn } from "@/lib/utils";

export type MarkPerson = { id: string; name: string; mark: Mark | null; note?: string };
const OPTIONS: { value: Mark; label: string; on: string }[] = [
  { value: "present", label: "Present", on: "text-pos" },
  { value: "absent", label: "Absent", on: "text-neg" },
  { value: "excused", label: "Excused", on: "text-warn" },
];

/** The attendance part of the minutes. What people checked in with is filled in already. */
export function AttendanceMarks({ people }: { people: MarkPerson[] }) {
  const [marks, setMarks] = useState<Record<string, Mark | null>>(() => Object.fromEntries(people.map((p) => [p.id, p.mark])));
  const count = (m: Mark | null) => people.filter((p) => marks[p.id] === m).length;
  const rest = (m: Mark) => setMarks((x) => Object.fromEntries(people.map((p) => [p.id, x[p.id] ?? m])));
  const blank = count(null);
  return (
    <section aria-labelledby="att-title" className="grid gap-3 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="att-title" className="text-sm font-semibold text-ink">Who came</h2>
          <p className="text-[0.8125rem] text-ink-3" aria-live="polite">
            {count("present")} present, {count("absent")} absent, {count("excused")} excused{blank ? `, ${blank} not marked` : ""}
          </p>
        </div>
        {blank ? (
          <div className="flex flex-wrap gap-2">
            <WButton type="button" size="sm" variant="secondary" onClick={() => rest("present")}>Mark the rest present</WButton>
            <WButton type="button" size="sm" variant="secondary" onClick={() => rest("absent")}>Mark the rest absent</WButton>
          </div>
        ) : null}
      </div>
      <ul className="grid gap-x-8 lg:grid-cols-2">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line py-2">
            <span className="min-w-0 text-[0.875rem] text-ink">
              {p.name}
              {p.note ? <span className="block text-[0.75rem] text-ink-3">{p.note}</span> : null}
            </span>
            <input type="hidden" name="person" value={p.id} />
            <span role="radiogroup" aria-label={`Attendance for ${p.name}`} className="inline-flex rounded-full bg-surface-2 p-0.5">
              {OPTIONS.map((o) => (
                <label key={o.value} className={cn("cursor-pointer rounded-full px-3 py-1.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand", marks[p.id] === o.value ? cn(o.on, "bg-surface font-medium shadow-card") : "text-ink-2 hover:text-ink")}>
                  <input type="radio" name={`att-${p.id}`} value={o.value} checked={marks[p.id] === o.value} onChange={() => setMarks((x) => ({ ...x, [p.id]: o.value }))} className="sr-only" />
                  {o.label}
                </label>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
