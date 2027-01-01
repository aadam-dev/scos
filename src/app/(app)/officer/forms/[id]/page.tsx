import { notFound, redirect } from "next/navigation";
import { decideServiceForm } from "@/actions/service-forms";
import { Evaluation } from "@/components/service-forms/evaluation";
import { FormFacts } from "@/components/service-forms/form-facts";
import { ConfirmForm } from "@/components/service-forms/form-steps";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { COMMITTEE_WORK, COMMITTEE_WORK_LIMIT } from "@/content/hours-guide";
import { plainDate, plural, shortDate } from "@/lib/dates";
import { evidenceFiles } from "@/lib/home";
import { officerDesk } from "@/lib/officer-desk";
import { requireProfile } from "@/lib/profile";
import { exactHours, FORM_COLUMNS, formStage, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Sign a supervisor form | SCOS" };

export default async function OfficerFormPage({ params, searchParams }: PageProps<"/officer/forms/[id]">) {
  const [{ id }, { message }, profile, supabase] = await Promise.all([params, searchParams, requireProfile(), createClient()]);
  if (!officerDesk(profile)) redirect("/dashboard");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await supabase.from("service_forms").select(FORM_COLUMNS).eq("id", id).eq("kind", "committee").maybeSingle();
  if (!data) notFound();
  const form = data as unknown as ServiceForm;
  const [{ data: mine }, files] = await Promise.all([supabase.from("form_details").select("sign_name, sign_email, signature").eq("profile_id", profile.id).maybeSingle(), evidenceFiles(form.activities.map((a) => a.id))]);
  const stage = formStage(form);
  const committeeWork = form.activities.filter((a) => a.kind === COMMITTEE_WORK).reduce((n, a) => n + a.minutes, 0);
  const canSign = Boolean(mine?.signature && mine.sign_name && mine.sign_email);
  return (
    <>
      <PageHeader title={form.student_name} description={`${exactHours(form.minutes)} hours with ${form.organisation.replace("IOU Student Committee: ", "")}`} meta={<StatusChip label={stage.label} tone={stage.tone} />} back={{ href: "/officer/forms", label: "Supervisor forms" }} />
      {typeof message === "string" ? <Alert variant="success" className="mt-4">{message}</Alert> : null}
      <TwoColumn
        main={
          <>
            <Section id="activities" title="Check the work" description={`${plural(form.activities.length, "activity", "activities")}. Meetings come from the attendance register, so they have no photo.`}>
              <ul role="list" className="grid divide-y divide-line">
                {form.activities.map((a) => (
                  <li key={a.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0"><p dir="auto" className="text-[0.9375rem] text-ink">{a.title}</p><p className="text-xs text-ink-3">{shortDate(a.date)}, {a.kind}{a.register ? ", from the register" : ""}</p></div>
                      <span className="num shrink-0 text-[0.9375rem] text-ink">{exactHours(a.minutes)} h</span>
                    </div>
                    {files.get(a.id)?.length ? (
                      <ul className="flex flex-wrap gap-2">
                        {files.get(a.id)!.map((file) => <li key={file.id}><a href={file.href} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center rounded-full border border-line-strong px-3 text-[0.8125rem] text-brand hover:bg-surface-2">{file.image ? "See the photo" : "Open the file"}</a></li>)}
                      </ul>
                    ) : a.register ? null : <p className="text-[0.8125rem] text-warn">The file behind this one can&apos;t be opened. Ask the student for it.</p>}
                  </li>
                ))}
              </ul>
              {committeeWork > COMMITTEE_WORK_LIMIT * 60 ? <Alert variant="warning">{exactHours(committeeWork)} of these hours are committee work. IOU gives up to {COMMITTEE_WORK_LIMIT} a semester.</Alert> : null}
            </Section>
            <Section id="form" title="What the form says"><FormFacts form={form} /></Section>
          </>
        }
        side={
          form.status === "sent" ? (
            <Section id="sign" title="Grade and sign" description="Grade the performance of the student in each category.">
              {form.member_id === profile.id ? <p className="text-sm text-ink-2">This is your own form. Another SC Officer has to sign it.</p> : canSign ? (
                <Evaluation key={form.sent_at} action={decideServiceForm} hidden={{ formId: form.id, sentAt: form.sent_at }} signature={mine!.signature} who={{ name: mine!.sign_name!, email: mine!.sign_email! }} />
              ) : (
                <div className="grid justify-items-start gap-3"><p className="text-sm text-ink-2">Add your signature once, then come back to this form.</p><ButtonLink href="/officer/forms#signature">Add my signature</ButtonLink></div>
              )}
            </Section>
          ) : (
            <Section id="now" title="Where it is now">
              <p className="text-sm text-ink-2">
                {form.status === "signed" ? `Signed on ${plainDate(form.signed_at!)}. The student hasn't uploaded it yet.` : form.status === "uploaded" ? `Uploaded to IOU on ${plainDate(form.uploaded_at!)}.` : form.status === "accepted" ? (form.confirmed_at ? "IOU approved it, and the hours count." : "The student says IOU approved it.") : form.status === "returned" ? `Sent back: ${form.return_note}` : form.status === "declined" ? `IOU didn't approve it: ${form.iou_note}` : "The student took it back."}
              </p>
              {form.status === "accepted" && !form.confirmed_at && form.member_id !== profile.id ? <ConfirmForm id={form.id} name={form.student_name} /> : null}
              {form.code ? <ButtonLink variant="secondary" className="justify-self-start" href={`/api/service-forms/${form.id}`} target="_blank" prefetch={false}>Open the signed form</ButtonLink> : null}
              {["signed", "uploaded"].includes(form.status) && form.member_id !== profile.id ? (
                <details>
                  <summary className="w-fit cursor-pointer list-none py-1 text-[0.8125rem] font-medium text-neg hover:underline">Take back my signature</summary>
                  <SafeForm action={decideServiceForm} className="mt-3 grid gap-3">
                    <input type="hidden" name="formId" value={form.id} /><input type="hidden" name="step" value="unsign" />
                    <Field id="note" label="Why?" hint="The student reads this. The signed copy stops being valid."><Textarea id="note" name="note" required minLength={5} maxLength={600} rows={3} /></Field>
                    <FormSubmitButton variant="outline" className="justify-self-start" pendingLabel="Saving...">Take it back</FormSubmitButton>
                  </SafeForm>
                </details>
              ) : null}
            </Section>
          )
        }
      />
    </>
  );
}
