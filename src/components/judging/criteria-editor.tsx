"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { saveCriteria } from "@/actions/judging";
import { selectClass } from "@/components/judging/judge-link";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WButton } from "@/components/workspace/button";
import { maxTotal, type Criterion } from "@/lib/awareness/judging";

/** Change what is scored, until the first score is given. */
export function CriteriaEditor({ judgingId, initial }: { judgingId: string; initial: Criterion[] }) {
  const [list, setList] = useState(initial);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const edit = (i: number, change: Partial<Criterion>) => {
    setResult(null);
    setList((l) => l.map((c, n) => (n === i ? { ...c, ...change } : c)));
  };

  return (
    <div className="grid gap-3">
      {list.map((c, i) => (
        <fieldset key={c.key} className="grid gap-3 rounded-card border border-line p-4">
          <legend className="sr-only">Criterion {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-end">
            <Field id={`t-${c.key}`} label={`Criterion ${i + 1}`}>
              <Input id={`t-${c.key}`} value={c.title} maxLength={60} onChange={(e) => edit(i, { title: e.target.value })} />
            </Field>
            <Field id={`w-${c.key}`} label="Counts">
              <select id={`w-${c.key}`} value={c.weight} onChange={(e) => edit(i, { weight: Number(e.target.value) })} className={selectClass}>
                <option value={1}>Once</option>
                <option value={2}>Twice</option>
                <option value={3}>Three times</option>
              </select>
            </Field>
            <WButton type="button" variant="quiet" className="h-10" disabled={list.length <= 2} aria-label={`Remove ${c.title || `criterion ${i + 1}`}`} onClick={() => setList((l) => l.filter((_, n) => n !== i))}>
              <Trash2 aria-hidden />
            </WButton>
          </div>
          <Field id={`a-${c.key}`} label="What to look for">
            <Input id={`a-${c.key}`} value={c.about} maxLength={300} onChange={(e) => edit(i, { about: e.target.value })} />
          </Field>
          <details open={c.levels.some((l) => !l) || undefined}>
            <summary className="w-fit cursor-pointer text-[0.8125rem] text-brand hover:underline">What each score means</summary>
            <div className="mt-2 grid gap-2">
              {c.levels.map((text, v) => (
                <label key={v} className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-2 text-sm">
                  <span className="num text-ink">{v}</span>
                  <Input value={text} maxLength={200} aria-label={`What a ${v} means for ${c.title || `criterion ${i + 1}`}`} onChange={(e) => edit(i, { levels: c.levels.map((l, n) => (n === v ? e.target.value : l)) })} />
                </label>
              ))}
            </div>
          </details>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <WButton type="button" disabled={pending} onClick={() => start(async () => setResult(await saveCriteria(judgingId, list).catch(() => ({ ok: false, message: "No connection. Try again." }))))}>
          {pending ? "Saving…" : "Save criteria"}
        </WButton>
        {list.length < 8 ? (
          <WButton type="button" variant="secondary" onClick={() => setList((l) => [...l, { key: `own_${Date.now().toString(36)}`, title: "", about: "", weight: 1, levels: ["", "", "", "", "", ""] }])}>
            <Plus aria-hidden /> Add a criterion
          </WButton>
        ) : null}
        <p className="num text-[0.8125rem] text-ink-3">{maxTotal(list)} marks in all</p>
      </div>
      {result ? <p role="status" className={result.ok ? "text-sm text-pos" : "text-sm text-neg"}>{result.message}</p> : null}
      <p className="text-[0.8125rem] text-ink-3">When two reports get the same total, the higher first criterion wins, then the second.</p>
    </div>
  );
}
