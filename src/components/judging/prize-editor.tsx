"use client";

import { useState, useTransition } from "react";
import { savePrizes } from "@/actions/prizes";
import { Input } from "@/components/ui/input";
import { WButton } from "@/components/workspace";
import { DEFAULT_PRIZES, PRIZE_OPTIONS, type PlacePrize, type PrizeOption } from "@/lib/awareness/prizes";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const KEYS = Object.keys(PRIZE_OPTIONS) as PrizeOption[];

function Options({ legend, value, onChange }: { legend: string; value: PrizeOption[]; onChange: (v: PrizeOption[]) => void }) {
  return (
    <fieldset className="grid content-start gap-1.5">
      <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">{legend}</legend>
      {KEYS.map((k) => (
        <label key={k} className="flex min-h-8 cursor-pointer items-center gap-2.5 text-[0.875rem]">
          <input type="checkbox" checked={value.includes(k)} onChange={(e) => onChange(e.target.checked ? KEYS.filter((x) => x === k || value.includes(x)) : value.filter((x) => x !== k))} className="size-4 accent-[var(--brand)]" />
          {PRIZE_OPTIONS[k]}
        </label>
      ))}
    </fieldset>
  );
}

/** Officers change what each place wins. Ticking two prizes lets the person choose. */
export function PrizeEditor({ judgingId, initial }: { judgingId: string; initial: PlacePrize[] }) {
  const [prizes, setPrizes] = useState(initial);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [saving, start] = useTransition();
  const change = (place: number, next: Partial<PlacePrize>) => {
    setResult(null);
    setPrizes((all) => all.map((p) => (p.place === place ? { ...p, ...next } : p)));
  };
  return (
    <div className="grid gap-4">
      <p className="text-[0.875rem] text-ink-2">Tick two or three prizes to let the person choose between them.</p>
      <div className="divide-y divide-line">
        {prizes.map((p) => (
          <details key={p.place} className="py-2.5">
            <summary className="cursor-pointer font-medium text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Place {p.place}</summary>
            <div className="mt-3 grid gap-5 rounded-card bg-surface-2/60 p-4 sm:grid-cols-2">
              <Options legend="The chair" value={p.chair} onChange={(chair) => change(p.place, { chair })} />
              <div className="grid content-start gap-3">
                <label className="flex items-center gap-3 text-[0.8125rem] font-medium text-ink-2">
                  How many members
                  <Input type="number" min={0} max={20} value={p.members.count} onChange={(e) => change(p.place, { members: { ...p.members, count: Math.max(0, Math.min(20, Number(e.target.value) || 0)) } })} className="w-20" />
                </label>
                <Options legend="Each of them" value={p.members.options} onChange={(options) => change(p.place, { members: { ...p.members, options } })} />
              </div>
            </div>
          </details>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <WButton type="button" disabled={saving} onClick={() => start(async () => setResult(await savePrizes(judgingId, prizes)))}>{saving ? "Saving" : "Save prizes"}</WButton>
        <WButton type="button" variant="quiet" disabled={saving} onClick={() => { setResult(null); setPrizes(DEFAULT_PRIZES); }}>Use IOU&apos;s table</WButton>
        {result ? <p role="status" className={cn("text-sm", result.ok ? "text-pos" : "text-neg")}>{result.message}</p> : null}
      </div>
    </div>
  );
}
