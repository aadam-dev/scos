"use client";

import { useState } from "react";
import { SignaturePad } from "@/components/service-forms/signature-pad";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { SafeForm } from "@/components/ui/safe-form";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { AFFIRMATION, GRADED, GRADES } from "@/lib/service-form";

type Props = { action: (f: FormData) => Promise<unknown>; hidden: Record<string, string>; signature?: string | null; who?: { name: string; email: string }; supervisorName?: string };

/** The supervisor's half of the form: three grades, a few words, and a signature. Or send it back. */
export function Evaluation({ action, hidden, signature, who, supervisorName }: Props) {
  const [back, setBack] = useState(false);
  const [signed, setSigned] = useState(Boolean(signature));
  const inputs = Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);

  if (back)
    return (
      <SafeForm action={action} className="step-in grid gap-4">
        {inputs}
        <input type="hidden" name="step" value="return" />
        <Field id="note" label="What needs changing?" hint="The student reads this, then fixes the form and sends it again."><Textarea id="note" name="note" required minLength={5} maxLength={600} rows={4} autoFocus /></Field>
        <div className="flex flex-wrap gap-2">
          <FormSubmitButton pendingLabel="Sending...">Send it back</FormSubmitButton>
          <WButton type="button" variant="quiet" onClick={() => setBack(false)}>Cancel</WButton>
        </div>
      </SafeForm>
    );

  return (
    <SafeForm action={action} className="grid gap-6">
      {inputs}
      <input type="hidden" name="step" value="sign" />
      {Object.entries(GRADED).map(([key, label]) => (
        <fieldset key={key} className="grid gap-2">
          <legend className="mb-2 text-sm font-medium text-ink">{label}</legend>
          <div className="grid grid-cols-6 gap-1.5">
            {Object.entries(GRADES).map(([value, text]) => (
              <label key={value} className="press relative grid min-h-11 col-span-2 cursor-pointer nth-[n+4]:col-span-3 place-items-center rounded-control border border-line-strong px-3 text-center text-[0.8125rem] text-ink-2 has-checked:border-brand has-checked:bg-brand-tint has-checked:font-medium has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-[var(--focus)]">
                <input type="radio" name={`grade_${key}`} value={value} required className="sr-only" />{text}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <Field id="remarks" label="Additional remarks" hint="Optional."><Textarea id="remarks" name="remarks" maxLength={600} rows={3} /></Field>
      <div className="grid gap-4 border-t border-line pt-5">
        <label className="flex items-start gap-3 text-sm text-ink"><input type="checkbox" name="affirm" required className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" /><span>{AFFIRMATION}</span></label>
        {signature ? (
          <div className="flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private picture inside the page itself */}
            <img src={`data:image/png;base64,${signature}`} alt="Your saved signature" className="h-20 rounded-[12px] border border-line bg-white px-3" />
            <p className="text-[0.8125rem] text-ink-3">{who?.name}<br />{who?.email}</p>
          </div>
        ) : (
          <>
            {supervisorName !== undefined ? <Field id="sign_name" label="Your full name"><Input id="sign_name" name="sign_name" required minLength={2} maxLength={120} defaultValue={supervisorName} /></Field> : null}
            <SignaturePad onReady={setSigned} />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FormSubmitButton size="lg" pendingLabel="Signing..." disabled={!signed}>Sign the form</FormSubmitButton>
        <WButton type="button" size="lg" variant="secondary" onClick={() => setBack(true)}>Send it back</WButton>
      </div>
    </SafeForm>
  );
}
