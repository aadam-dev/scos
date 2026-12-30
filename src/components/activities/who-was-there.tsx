"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import type { Mate } from "@/lib/outreach-data";

const tick = "press flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 text-sm has-checked:border-brand has-checked:bg-brand-tint";

/** Tick the members who took part. The names go with the form as `people`. */
export function PeopleTicks({ people, chosen = [], label, onCount }: { people: Mate[]; chosen?: string[]; label: string; onCount?: (n: number) => void }) {
  const [picked, setPicked] = useState(() => new Set(chosen));
  const [find, setFind] = useState("");
  const shown = people.filter((p) => p.full_name.toLowerCase().includes(find.trim().toLowerCase()));
  const set = (next: Set<string>) => {
    setPicked(next);
    onCount?.(next.size);
  };
  return (
    <div className="grid gap-2" role="group" aria-label={label}>
      {[...picked].map((id) => <input key={id} type="hidden" name="people" value={id} />)}
      <div className="flex items-center justify-between gap-3 text-[0.8125rem] text-ink-3">
        <span aria-live="polite">{picked.size} of {people.length} ticked</span>
        <button type="button" className="-my-1 py-1 font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]" onClick={() => set(picked.size === people.length ? new Set() : new Set(people.map((p) => p.id)))}>
          {picked.size === people.length ? "Clear all" : "Tick everyone"}
        </button>
      </div>
      {people.length > 10 ? <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Find a name" aria-label="Find a name" /> : null}
      <div className="grid max-h-72 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
        {shown.map((p) => (
          <label key={p.id} className={tick}>
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[var(--brand)]"
              checked={picked.has(p.id)}
              onChange={(e) => {
                const next = new Set(picked);
                if (e.target.checked) next.add(p.id);
                else next.delete(p.id);
                set(next);
              }}
            />
            <span className="min-w-0 truncate">{p.full_name}</span>
          </label>
        ))}
        {shown.length ? null : <p className="text-sm text-ink-3">No member by that name.</p>}
      </div>
    </div>
  );
}

/** Every log says who was there, so nobody who came has to write it again. */
export function WhoWasThere({ mates }: { mates: Mate[] }) {
  const [who, setWho] = useState<"" | "me" | "others">("");
  return (
    <fieldset className="grid gap-2 sm:col-span-2">
      <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">Who was there?</legend>
      <div className="grid grid-cols-2 gap-2">
        {([["me", "Just me"], ["others", "Other members too"]] as const).map(([value, text]) => (
          <label key={value} className={tick}>
            <input type="radio" name="who" value={value} required checked={who === value} onChange={() => setWho(value)} className="accent-[var(--brand)]" /> {text}
          </label>
        ))}
      </div>
      {who === "others" ? (
        <div className="step-in grid gap-2">
          <p className="text-[0.8125rem] text-ink-3">Tick everyone who took part, apart from you. The same hours go in their logbooks, and one photo covers you all.</p>
          <PeopleTicks people={mates} label="Members who took part" />
        </div>
      ) : null}
    </fieldset>
  );
}
