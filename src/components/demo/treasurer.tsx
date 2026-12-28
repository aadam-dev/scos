"use client";

import { Receipt } from "lucide-react";
import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { WButton } from "@/components/workspace/button";
import { exercise, Spot } from "./engine";
import { Choices, DemoText, SampleFile, Sheet, Suggest } from "./parts";

const BEFORE = 310;
const money = (n: number) => `USD ${n.toLocaleString("en-GB", { minimumFractionDigits: 2 })}`;
const amountOf = (v: string) => Number(v.replace(/[^\d.]/g, "")) || 0;
const fine = (v: string) => amountOf(v) > 0 && amountOf(v) <= BEFORE;

const expense = exercise<{ what: string | null; amount: string; amountDone: boolean; receipt: boolean; saved: boolean }>({
  screen: "Finance",
  initial: () => ({ what: null, amount: "", amountDone: false, receipt: false, saved: false }),
  steps: [
    { key: "what", say: "Choose what the money was spent on.", done: (s) => s.what !== null, auto: (s) => ({ ...s, what: "Printing" }) },
    { key: "amount", say: "Type the amount.", done: (s) => s.amountDone, auto: (s) => ({ ...s, amount: "45", amountDone: true }) },
    { key: "receipt", say: "Add the receipt.", done: (s) => s.receipt, auto: (s) => ({ ...s, receipt: true }) },
    { key: "save", say: "Save it and watch the balance.", done: (s) => s.saved, auto: (s) => ({ ...s, saved: true }) },
  ],
  Screen: ({ s, set }) => (
    <>
      <Sheet title="Balance">
        <p className="num text-[2.5rem] leading-none font-light text-ink" aria-live="polite">{money(s.saved ? BEFORE - amountOf(s.amount) : BEFORE)}</p>
        {s.saved ? (
          <div className="step-in flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
            <span>{s.what}, 200 Awareness Month flyers</span>
            <span className="flex items-center gap-3"><span className="num">−{money(amountOf(s.amount))}</span><StatusChip label="Has a receipt" tone="pos" /></span>
          </div>
        ) : null}
      </Sheet>
      {s.saved ? null : (
        <Sheet title="Money out" className="mt-4">
          <Spot name="what">
            <Choices name="demo-what" legend="Spent on" columns={3} value={s.what} options={["Printing", "Transport", "Refreshments"].map((v) => ({ value: v, label: v }))} onPick={(what) => set({ what })} />
          </Spot>
          <Spot name="amount">
            <Field id="demo-amount" label="Amount in US dollars">
              <DemoText id="demo-amount" inputMode="decimal" value={s.amount} maxLength={8} placeholder="45" onChange={(amount) => set({ amount, amountDone: s.amountDone && fine(amount) })} onDone={() => set({ amountDone: fine(s.amount) })} />
              {s.amount && amountOf(s.amount) > BEFORE ? <p role="alert" className="text-xs text-neg">That is more than the balance. Try a smaller amount.</p> : null}
              <Suggest label="Example" items={["45"]} onPick={(amount) => set({ amount, amountDone: true })} />
            </Field>
          </Spot>
          <Spot name="receipt">
            {s.receipt ? <SampleFile kind="paper" name="print-shop-receipt.jpg" /> : <WButton type="button" variant="secondary" size="lg" className="w-full" onClick={() => set({ receipt: true })}><Receipt aria-hidden /> Add the sample receipt</WButton>}
          </Spot>
          <Spot name="save" className="w-fit">
            <WButton type="button" size="lg" disabled={!s.what || !s.amountDone || !s.receipt} onClick={() => set({ saved: true })}>Save entry</WButton>
          </Spot>
        </Sheet>
      )}
    </>
  ),
});

export const EXERCISES = { "record-an-expense": expense };
