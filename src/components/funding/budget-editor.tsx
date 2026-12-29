"use client";

import { attempt } from "@/lib/attempt";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { saveBudget } from "@/actions/funding";
import { CurrencySelect, RateField } from "@/components/money/money-fields";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { Section } from "@/components/workspace/section";
import { CURRENCY, toUsd, typedNumber, usd, type Rate } from "@/lib/money";

interface Line { key: number; item: string; quantity: string; cost: string }
export interface BudgetStart {
  id: string | null;
  /** The version being changed, so a newer one is never written over. */
  seen: string | null;
  title: string; programme_on: string; place: string; audience: string; goal: string; needed_by: string;
  price_currency: string; rate: string; own_share: string;
  lines: { item: string; quantity: string; cost: string }[];
}

/** A programme and what it costs, line by line. Prices are typed in the currency they were quoted in; everything is added up in dollars. */
export function BudgetEditor({ start, rates, today }: { start: BudgetStart; rates: Rate[]; today: string }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [seen] = useState(start.seen);
  const unsaved = useRef(false);
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (unsaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);
  const [problem, setProblem] = useState<string | null>(null);
  const nextKey = useRef(start.lines.length || 2);
  const table = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<Line[]>(() => (start.lines.length ? start.lines : [{ item: "", quantity: "1", cost: "" }, { item: "", quantity: "1", cost: "" }]).map((l, key) => ({ ...l, key })));
  const [currency, setCurrency] = useState(start.price_currency);
  const [rate, setRate] = useState(start.rate);
  const [share, setShare] = useState(start.own_share);

  const local = currency !== CURRENCY;
  const perUsd = local ? typedNumber(rate) : 1;
  const dollars = (l: Line) => toUsd(typedNumber(l.quantity) * typedNumber(l.cost), perUsd) ?? 0;
  const total = Math.round(lines.reduce((n, l) => n + dollars(l), 0) * 100) / 100;
  const asked = Math.max(0, Math.round((total - (typedNumber(share) || 0)) * 100) / 100);
  const used = lines.filter((l) => l.item.trim() || l.cost);
  const change = (key: number, part: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...part } : l)));
  const add = () => {
    setLines([...lines, { key: nextKey.current++, item: "", quantity: "1", cost: "" }]);
    requestAnimationFrame(() => table.current?.querySelector<HTMLInputElement>("[data-line]:last-of-type input")?.focus());
  };
  const pick = (code: string) => {
    setCurrency(code);
    setRate(String(rates.find((r) => r.currency === code)?.per_usd ?? ""));
  };

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    setProblem(null);
    begin(async () => {
      const result = await attempt<Awaited<ReturnType<typeof saveBudget>>>(() => saveBudget({
        id: start.id, title: text("title"), programme_on: text("programme_on"), place: text("place"), audience: text("audience"), goal: text("goal"), needed_by: text("needed_by"),
        price_currency: currency, rate: perUsd, seen, own_share: share.trim() ? typedNumber(share) : 0,
        lines: used.map((l) => ({ item: l.item, quantity: typedNumber(l.quantity), unit_cost: typedNumber(l.cost) })),
      }));
      if (result.ok && "id" in result && result.id) {
        unsaved.current = false;
        router.push(`/funding/${result.id}`);
      }
      else setProblem(result.message);
    });
  }

  return (
    <form onSubmit={save} onChange={() => { unsaved.current = true; }}>
      <Section id="programme" index={1} title="The programme">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="title" label="Name of the programme" className="sm:col-span-2"><Input id="title" name="title" required minLength={3} maxLength={160} defaultValue={start.title} placeholder="Open day at the community hall" /></Field>
          <Field id="programme_on" label="Day"><Input id="programme_on" name="programme_on" type="date" required min={today} defaultValue={start.programme_on} /></Field>
          <Field id="place" label="Place"><Input id="place" name="place" required minLength={2} maxLength={160} defaultValue={start.place} /></Field>
          <Field id="audience" label="Who is it for?" className="sm:col-span-2"><Input id="audience" name="audience" required minLength={2} maxLength={300} defaultValue={start.audience} placeholder="About 80 school leavers and their parents" /></Field>
          <Field id="goal" label="What should it achieve?" className="sm:col-span-2"><Textarea id="goal" name="goal" required minLength={10} maxLength={3000} rows={3} defaultValue={start.goal} placeholder="What will happen on the day, and what you expect from it" /></Field>
          <Field id="needed_by" label="Answer needed by" hint="Leave it empty if there is no rush."><Input id="needed_by" name="needed_by" type="date" min={today} defaultValue={start.needed_by} /></Field>
        </div>
      </Section>

      <Section id="budget" index={2} title="The budget" description="One line for each thing you will pay for.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="price_currency" label="Prices are in" hint={local ? undefined : "Pick your own currency to have SCOS work out the dollars."}><CurrencySelect id="price_currency" value={currency} onChange={pick} rates={rates} /></Field>
          {local ? <RateField id="rate" currency={currency} value={rate} onChange={setRate} rates={rates} /> : null}
        </div>
        <div ref={table} role="group" aria-label="Budget lines" className="grid gap-3 sm:gap-2">
          <div aria-hidden className="hidden grid-cols-[minmax(0,1fr)_5.5rem_8rem_7rem_2.25rem] gap-2 text-xs text-ink-3 sm:grid"><span>Item</span><span>How many</span><span>{`Price each, ${currency}`}</span><span className="text-right">USD</span><span /></div>
          {lines.map((l, i) => (
            <div key={l.key} data-line className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-2 rounded-control border border-line p-2.5 sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem_7rem_2.25rem] sm:border-0 sm:p-0">
              <Input aria-label={`Line ${i + 1}: item`} value={l.item} maxLength={160} placeholder={["Hall hire", "Flyers", "Refreshments"][i] ?? "Item"} onChange={(e) => change(l.key, { item: e.target.value })} className="col-span-3 sm:col-span-1" />
              <Input aria-label={`Line ${i + 1}: how many`} inputMode="decimal" autoComplete="off" value={l.quantity} onChange={(e) => change(l.key, { quantity: e.target.value })} />
              <Input aria-label={`Line ${i + 1}: price each, ${currency}`} inputMode="decimal" autoComplete="off" placeholder="Price each" value={l.cost} onChange={(e) => change(l.key, { cost: e.target.value })} className="col-span-2 sm:col-span-1" />
              <span className="num col-span-2 text-sm text-ink sm:col-span-1 sm:text-right"><span className="text-ink-3 sm:hidden">USD </span>{dollars(l).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              <button type="button" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="press grid size-9 place-items-center justify-self-end rounded-full text-ink-3 hover:bg-surface-2 hover:text-neg disabled:opacity-30"><Trash2 className="size-4" aria-hidden /></button>
            </div>
          ))}
          <WButton type="button" variant="secondary" size="sm" className="justify-self-start" disabled={lines.length >= 40} onClick={add}><Plus aria-hidden /> Add a line</WButton>
        </div>
        <div className="grid items-end gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <Field id="own_share" label="What your committee will pay itself, USD" hint="Leave it empty if you are asking for all of it."><Input id="own_share" inputMode="decimal" autoComplete="off" value={share} onChange={(e) => setShare(e.target.value)} /></Field>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm sm:justify-self-end" aria-live="polite">
            <dt className="text-ink-2">Whole budget</dt><dd className="num text-right text-ink">{usd(total)}</dd>
            <dt className="text-ink-2">You ask IOU for</dt><dd className="num text-right text-[1.375rem] tracking-[-0.02em] text-ink">{usd(asked)}</dd>
          </dl>
        </div>
      </Section>

      <div className="mt-4 flex flex-wrap items-center gap-3 px-1">
        <WButton type="submit" size="lg" disabled={pending}>{pending ? "Saving..." : "Save and look it over"}</WButton>
        <p className="text-[0.8125rem] text-ink-3">Nothing is sent yet.</p>
        {problem ? <p role="alert" className="basis-full text-sm text-neg">{problem}</p> : null}
      </div>
    </form>
  );
}
