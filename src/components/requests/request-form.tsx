"use client";

import { useState } from "react";
import { sendRequest } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { REQUEST_KINDS, type RequestKind } from "@/lib/requests";

/** One form for every kind of request. Only the fields that kind needs are shown. */
export function RequestForm({ kinds }: { kinds: RequestKind[] }) {
  const [kind, setKind] = useState<RequestKind>(kinds[0]!);
  const k = REQUEST_KINDS[kind];
  return (
    <ActionForm action={sendRequest} className="grid gap-5 sm:grid-cols-2">
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">What is it about?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {kinds.map((x) => (
            <label key={x} className="press flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 text-sm has-checked:border-brand has-checked:bg-brand-tint">
              <input type="radio" name="kind" value={x} checked={kind === x} onChange={() => setKind(x)} className="accent-[var(--brand)]" /> {REQUEST_KINDS[x].label}
            </label>
          ))}
        </div>
        <p className="text-[0.8125rem] text-ink-3" aria-live="polite">{k.hint}</p>
      </fieldset>
      <Field id="title" label="In a few words" className="sm:col-span-2"><Input id="title" name="title" required minLength={3} maxLength={160} /></Field>
      {kind === "funding" ? (
        <>
          <Field id="amount" label="How much"><Input id="amount" name="amount" type="number" inputMode="decimal" min={0.01} step="0.01" required /></Field>
          <Field id="currency" label="Currency"><Input id="currency" name="currency" required maxLength={3} minLength={3} placeholder="USD" className="uppercase" /></Field>
        </>
      ) : null}
      <Field id="details" label="Details" className="sm:col-span-2"><Textarea id="details" name="details" required minLength={10} maxLength={4000} rows={5} placeholder={k.placeholder} /></Field>
      {kind === "speaker" || kind === "funding" ? <Field id="neededBy" label="Answer needed by"><Input id="neededBy" name="neededBy" type="date" /></Field> : null}
      <WButton type="submit" size="lg" className="justify-self-start sm:col-span-2">Send to the SC Officers</WButton>
    </ActionForm>
  );
}
