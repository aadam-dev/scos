import { notFound } from "next/navigation";
import { FormFacts } from "@/components/service-forms/form-facts";
import { ConfirmForm, MySteps } from "@/components/service-forms/form-steps";
import { Alert } from "@/components/ui/alert";
import { ButtonLink, DataList, DataRow, PageHeader, Section, StatusChip } from "@/components/workspace";
import { plainDate, plural, shortDate } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { exactHours, FORM_COLUMNS, formStage, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Supervisor form | SCOS" };

const next = (f: ServiceForm, mine: boolean): string => {
  const who = mine ? "you" : f.student_name;
  switch (f.status) {
    case "sent": return f.kind === "outside" ? `SCOS emailed ${f.supervisor_name} a private link on ${plainDate(f.sent_at)}. It works until ${plainDate(f.link_until ?? f.sent_at)}.` : "The SC Officer reads it, then signs it or sends it back.";
    case "returned": return `Sent back: ${f.return_note}`;
    case "signed": return mine ? "Download it, then upload it on IOU's community service portal from your own IOU account." : `Signed on ${plainDate(f.signed_at!)}. ${f.student_name} still has to upload it to IOU.`;
    case "uploaded": return mine ? `Uploaded on ${plainDate(f.uploaded_at!)}. When IOU answers, tell SCOS here.` : `Uploaded on ${plainDate(f.uploaded_at!)}. Waiting for IOU's answer.`;
    case "accepted": return f.confirmed_at ? "IOU approved it, and the hours count as reviewed." : mine ? "You said IOU approved it. Your chair, secretary or SC Officer confirms that, and then the hours count." : `${who} says IOU approved it. Confirm it, and the hours count.`;
    case "declined": return `IOU didn't approve it: ${f.iou_note}`;
    default: return "This form was taken back. Its logs are free to use again.";
  }
};

export default async function ServiceFormPage({ params, searchParams }: PageProps<"/service-forms/[id]">) {
  const [{ id }, { message }, profile, supabase] = await Promise.all([params, searchParams, requireProfile(), createClient()]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await supabase.from("service_forms").select(FORM_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const form = data as unknown as ServiceForm;
  const mine = form.member_id === profile.id;
  const stage = formStage(form);
  const columns = [{ label: "Hours" }];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={mine ? form.organisation : form.student_name} description={`${exactHours(form.minutes)} hours, ${plainDate(form.starts_on)} to ${plainDate(form.ends_on)}`} meta={<StatusChip label={stage.label} tone={stage.tone} />} back={mine ? { href: "/service-forms", label: "Supervisor forms" } : { href: "/admin/service-forms", label: "Committee forms" }} />
      {typeof message === "string" ? <Alert variant="success" className="mt-4">{message}</Alert> : null}
      <Section id="next" title="What happens next">
        <p className="max-w-[62ch] text-[0.9375rem] text-ink-2">{next(form, mine)}</p>
        {mine ? <MySteps form={form} /> : (
          <div className="flex flex-wrap gap-2">
            {form.status === "accepted" && !form.confirmed_at ? <ConfirmForm id={form.id} name={form.student_name} /> : null}
            {form.code ? <ButtonLink size="sm" variant="secondary" href={`/api/service-forms/${form.id}`} target="_blank" prefetch={false}>Open the signed form</ButtonLink> : null}
          </div>
        )}
      </Section>
      <Section id="form" title="The form"><FormFacts form={form} /></Section>
      {form.activities.length ? (
        <Section id="activities" title="Activities" description={plural(form.activities.length, "log")}>
          <DataList label="Activities on this form" metrics={columns} showHeader={false}>
            {form.activities.map((a) => <DataRow key={a.id} id={a.id} title={a.title} meta={[shortDate(a.date), a.kind]} columns={columns} metrics={[{ value: `${exactHours(a.minutes)} h` }]} />)}
          </DataList>
        </Section>
      ) : null}
    </div>
  );
}
