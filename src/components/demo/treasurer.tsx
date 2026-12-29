"use client";

import { Receipt } from "lucide-react";
import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { WButton } from "@/components/workspace/button";
import { exercise, Spot } from "./engine";
import { Choices, DemoText, SampleFile, Sheet, Suggest } from "./parts";

const BEFORE = 310;
const money = (n: number) => `USD ${n.toLocaleString("en-GB", { minimumFractionDigits: 2 })}`;
/** "45", "12.50" and "12,50" are amounts, in Arabic digits too. Anything else is not. */
const amountOf = (v: string) => {
  const t = v.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/^(\d+)[,٫](\d{1,2})$/, "$1.$2");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : 0;
};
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
              {s.amount && !amountOf(s.amount) ? <p role="alert" className="text-xs text-neg">Type an amount such as 45 or 12.50.</p> : null}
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

const LINES = [{ item: "Hall hire", local: 1250 }, { item: "400 flyers", local: 1000 }];
const RATE = 12.5;
const funding = exercise<{ priced: boolean; rate: string; rateDone: boolean; share: string | null; sent: boolean }>({
  screen: "Funding",
  initial: () => ({ priced: false, rate: "", rateDone: false, share: null, sent: false }),
  steps: [
    { key: "prices", say: "Add the prices from your quotes. They are in cedis.", done: (s) => s.priced, auto: (s) => ({ ...s, priced: true }) },
    { key: "rate", say: "Type today's exchange rate. SCOS works out the dollars.", done: (s) => s.rateDone, auto: (s) => ({ ...s, rate: String(RATE), rateDone: true }) },
    { key: "share", say: "Say what your committee can pay itself.", done: (s) => s.share !== null, auto: (s) => ({ ...s, share: "30" }) },
    { key: "send", say: "Send it to the SC Officers.", done: (s) => s.sent, auto: (s) => ({ ...s, sent: true }) },
  ],
  Screen: ({ s, set }) => {
    const rate = s.rateDone ? Number(s.rate) : 0;
    const usd = (local: number) => (rate ? Math.round((local / rate) * 100) / 100 : 0);
    const asked = LINES.reduce((n, l) => n + usd(l.local), 0) - Number(s.share ?? 0);
    const fineRate = (v: string) => Number(v) >= 1 && Number(v) <= 1000;
    return (
      <Sheet title="Open day at the community hall" actions={s.sent ? <StatusChip label="With the officers" tone="brand" /> : undefined}>
        <Spot name="prices">
          {s.priced ? (
            <ul className="step-in divide-y divide-line text-sm">
              {LINES.map((l) => <li key={l.item} className="flex items-center justify-between gap-3 py-2.5"><span>{l.item}<span className="num block text-xs text-ink-3">GHS {l.local.toLocaleString("en-GB")}</span></span><span className="num">{rate ? money(usd(l.local)) : "USD ..."}</span></li>)}
            </ul>
          ) : <WButton type="button" variant="secondary" size="lg" className="w-full" onClick={() => set({ priced: true })}>Add the two sample prices</WButton>}
        </Spot>
        {s.sent ? null : (
          <>
            <Spot name="rate">
              <Field id="demo-rate" label="How many GHS is 1 USD?" hint="Make sure the rate is current before you save.">
                <DemoText id="demo-rate" inputMode="decimal" value={s.rate} maxLength={7} placeholder={String(RATE)} onChange={(v) => set({ rate: v, rateDone: s.rateDone && fineRate(v) })} onDone={() => set({ rateDone: fineRate(s.rate) })} />
                {s.rate && !fineRate(s.rate) ? <p role="alert" className="text-xs text-neg">Type a rate between 1 and 1,000, such as {RATE}.</p> : null}
                <Suggest label="Example" items={[String(RATE)]} onPick={(v) => set({ rate: v, rateDone: true })} />
              </Field>
            </Spot>
            <Spot name="share">
              <Choices name="demo-share" legend="Your committee pays" columns={3} value={s.share} options={[{ value: "0", label: "Nothing" }, { value: "30", label: "USD 30" }, { value: "60", label: "USD 60" }]} onPick={(share) => set({ share })} />
            </Spot>
          </>
        )}
        <p className="flex items-baseline justify-between gap-3 border-t border-line pt-3 text-sm text-ink-2" aria-live="polite">You ask IOU for<span className="num text-[1.5rem] font-light text-ink">{money(Math.max(0, asked))}</span></p>
        {s.priced && s.rateDone && s.share !== null && asked <= 0 ? <p role="alert" className="text-sm text-neg">At that rate your committee can pay for all of it, so there is nothing to ask for. Try {RATE}, or a smaller share.</p> : null}
        <Spot name="send" className="w-fit">
          {s.sent ? null : <WButton type="button" size="lg" disabled={!s.priced || !s.rateDone || s.share === null || asked <= 0} onClick={() => set({ sent: true })}>Send to the SC Officers</WButton>}
        </Spot>
      </Sheet>
    );
  },
});

export const EXERCISES = { "record-an-expense": expense, "ask-for-funding": funding };
