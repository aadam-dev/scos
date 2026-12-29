"use client";

import { useState } from "react";
import { decideFunding } from "@/actions/funding";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import type { FundingLine } from "@/lib/funding";
import { amount, typedNumber, usd } from "@/lib/money";

/** An officer goes down the budget, lowers what should be lower, and sees what it does to the funds before deciding. */
export function DecisionForm({ requestId, seen, lines, ownShare, asked, left, half }: { requestId: string; seen: string; lines: FundingLine[]; ownShare: number; asked: number; left: number | null; half: string }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, String(l.usd)])));
  const total = Math.round((lines.reduce((n, l) => n + (typedNumber(values[l.id]) || 0), 0) - ownShare) * 100) / 100;
  const cut = total < asked;
  const over = left !== null && total > left;
  return (
    <ActionForm action={decideFunding} className="grid gap-4">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="seen" value={seen} />
      <div className="grid gap-2">
        <p className="text-[0.8125rem] text-ink-3">Lower any line you want to reduce. Set it to 0 to leave it out.</p>
        <ul className="divide-y divide-line">
          {lines.map((l) => {
            const lower = (typedNumber(values[l.id]) || 0) < l.usd;
            return (
              <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-3 py-2.5">
                <label htmlFor={`line-${l.id}`} className="min-w-0"><span className="block text-sm break-words text-ink">{l.item}</span><span className={lower ? "num text-xs text-warn" : "num text-xs text-ink-3"}>Asked {amount(l.usd)}</span></label>
                <Input id={`line-${l.id}`} name={`line-${l.id}`} inputMode="decimal" autoComplete="off" value={values[l.id]} onChange={(e) => setValues({ ...values, [l.id]: e.target.value })} className="num text-right" />
              </li>
            );
          })}
        </ul>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-line pt-3 text-sm" aria-live="polite">
        {ownShare ? <><dt className="text-ink-2">The committee pays</dt><dd className="num text-right text-ink-2">−{amount(ownShare)}</dd></> : null}
        <dt className="text-ink">You approve</dt><dd className="num text-right text-[1.375rem] tracking-[-0.02em] text-ink">{usd(Math.max(0, total))}</dd>
        {left !== null ? <><dt className="text-ink-2">Left for {half} after this</dt><dd className={over ? "num text-right text-neg" : "num text-right text-ink-2"}>{amount(left - Math.max(0, total))}</dd></> : null}
      </dl>
      <Field id="note" label="Note to the committee" hint={cut ? "Say why you reduced it." : "Needed for a question or if you decline."}><Textarea id="note" name="note" rows={3} maxLength={4000} /></Field>
      {over ? <p role="alert" className="text-sm text-neg">That is more than the funds left for {half}.</p> : null}
      <div className="flex flex-wrap gap-2">
        <WButton type="submit" name="to" value="approved" disabled={total <= 0 || over || left === null}>{cut ? "Approve the lower amount" : "Approve"}</WButton>
        <WButton type="submit" name="to" value="question" variant="secondary">Ask a question</WButton>
        <WButton type="submit" name="to" value="declined" variant="quiet" className="text-neg">Decline</WButton>
      </div>
    </ActionForm>
  );
}
