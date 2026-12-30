"use client";

import { useState } from "react";
import { confirmServiceForm, reportServiceForm, resendFormLink } from "@/actions/service-forms";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, WButton } from "@/components/workspace/button";
import type { ServiceForm } from "@/lib/service-form";

function Step({ id, step, children, quiet = false }: { id: string; step: string; children: React.ReactNode; quiet?: boolean }) {
  return (
    <ActionForm action={reportServiceForm}>
      <input type="hidden" name="formId" value={id} />
      <input type="hidden" name="step" value={step} />
      <FormSubmitButton variant={quiet ? "ghost" : "default"} pendingLabel="Saving...">{children}</FormSubmitButton>
    </ActionForm>
  );
}

/** The one thing to do next on your own form. */
export function MySteps({ form }: { form: ServiceForm }) {
  const [no, setNo] = useState(false);
  const pdf = <ButtonLink href={`/api/service-forms/${form.id}`} target="_blank" prefetch={false}>Download the signed form</ButtonLink>;
  switch (form.status) {
    case "sent":
      return (
        <div className="flex flex-wrap items-start gap-2">
          {form.kind === "outside" ? (
            <ActionForm action={resendFormLink}><input type="hidden" name="formId" value={form.id} /><FormSubmitButton variant="secondary" pendingLabel="Sending...">Send the email again</FormSubmitButton></ActionForm>
          ) : null}
          <Step id={form.id} step="withdrawn" quiet>Take it back</Step>
        </div>
      );
    case "returned":
      return <div className="flex flex-wrap items-start gap-2"><ButtonLink href={`/service-forms/new?change=${form.id}`}>Change it and send again</ButtonLink><Step id={form.id} step="withdrawn" quiet>Drop this form</Step></div>;
    case "signed":
      return <div className="flex flex-wrap items-start gap-2">{pdf}<Step id={form.id} step="uploaded" quiet>I&apos;ve uploaded it to IOU</Step></div>;
    case "uploaded":
      return no ? (
        <ActionForm action={reportServiceForm} className="step-in grid max-w-xl gap-3">
          <input type="hidden" name="formId" value={form.id} /><input type="hidden" name="step" value="declined" />
          <Field id="iou-note" label="What did IOU say?"><Textarea id="iou-note" name="note" required minLength={5} maxLength={600} rows={3} /></Field>
          <div className="flex gap-2"><FormSubmitButton pendingLabel="Saving...">Save</FormSubmitButton><WButton type="button" variant="quiet" onClick={() => setNo(false)}>Cancel</WButton></div>
        </ActionForm>
      ) : (
        <div className="flex flex-wrap items-start gap-2"><Step id={form.id} step="accepted">IOU approved it</Step><WButton type="button" variant="secondary" onClick={() => setNo(true)}>IOU didn&apos;t approve it</WButton><Step id={form.id} step="not_uploaded" quiet>I haven&apos;t uploaded it yet</Step></div>
      );
    case "accepted":
      return pdf;
    default:
      return null;
  }
}

export function ConfirmForm({ id, name }: { id: string; name: string }) {
  return <ActionForm action={confirmServiceForm}><input type="hidden" name="formId" value={id} /><FormSubmitButton size="sm" pendingLabel="Saving..." aria-label={`Confirm IOU approved ${name}'s form`}>Confirm</FormSubmitButton></ActionForm>;
}
