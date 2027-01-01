import { redirect } from "next/navigation";
import { FileSignature } from "lucide-react";
import { saveSignature } from "@/actions/service-forms";
import { ConfirmForm } from "@/components/service-forms/form-steps";
import { SignaturePad } from "@/components/service-forms/signature-pad";
import { ActionForm } from "@/components/ui/action-form";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { ButtonLink, DataList, DataRow, EmptyState, PageHeader, Section, Segmented, StatusChip, TwoColumn } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { officerDesk } from "@/lib/officer-desk";
import { requireProfile } from "@/lib/profile";
import { exactHours, FORM_COLUMNS, formStage, type FormStatus, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Supervisor forms | SCOS" };

const SHOW: { key: string; label: string; status: FormStatus[] }[] = [
  { key: "sign", label: "To sign", status: ["sent"] },
  { key: "signed", label: "Not uploaded", status: ["signed"] },
  { key: "iou", label: "With IOU", status: ["uploaded", "accepted"] },
  { key: "all", label: "All", status: ["sent", "returned", "signed", "uploaded", "accepted", "declined"] },
];

export default async function OfficerFormsPage({ searchParams }: PageProps<"/officer/forms">) {
  const [profile, params, supabase] = await Promise.all([requireProfile(), searchParams, createClient()]);
  if (!officerDesk(profile)) redirect("/dashboard");
  const show = SHOW.find((s) => s.key === params.show) ?? SHOW[0]!;
  const [forms, { data: mine }, committees, { count: waiting }] = await Promise.all([
    safeRows<ServiceForm>(() => {
      const q = supabase.from("service_forms").select(FORM_COLUMNS).in("status", show.status);
      return (show.key === "sign" ? q.eq("kind", "committee").order("sent_at") : q.order("sent_at", { ascending: false })).limit(200);
    }),
    supabase.from("form_details").select("sign_name, sign_email, signature").eq("profile_id", profile.id).maybeSingle(),
    safeRows<{ id: string; name: string }>(() => supabase.from("committees").select("id, name").eq("is_sandbox", Boolean(profile.sandbox_view))),
    supabase.from("service_forms").select("id", { count: "exact", head: true }).eq("status", "sent").eq("kind", "committee"),
  ]);
  const nameOf = new Map(committees.map((c) => [c.id, c.name.replace(/ Student Committee$/, "")]));
  const columns = [{ label: "Hours" }];
  return (
    <>
      <PageHeader title="Supervisor forms" description="Students send their hours here. You check the work, grade it and sign as their supervisor. They upload it to IOU." actions={waiting && forms[0] && show.key === "sign" ? <ButtonLink href={`/officer/forms/${forms[0].id}`}>Start with the oldest</ButtonLink> : null} />
      {typeof params.message === "string" ? <Alert variant="success" className="mt-4">{params.message}</Alert> : null}
      <TwoColumn
        main={
          <Section id="forms" title={show.key === "sign" ? "Waiting for you" : show.label} description={forms.length ? plural(forms.length, "form") : undefined} actions={<Segmented label="Show" items={SHOW.map((s) => ({ href: s.key === "sign" ? "/officer/forms" : `/officer/forms?show=${s.key}`, label: s.label, current: s.key === show.key }))} />}>
            {forms.length ? (
              <DataList label="Forms" metrics={columns} showHeader={false}>
                {forms.map((f) => {
                  const stage = formStage(f);
                  return <DataRow key={f.id} id={f.id} href={f.kind === "committee" ? `/officer/forms/${f.id}` : `/service-forms/${f.id}`} title={f.student_name} meta={[f.committee_id ? (nameOf.get(f.committee_id) ?? "") : "", f.kind === "outside" ? `Outside: ${f.organisation}` : "", `Sent ${shortDate(f.sent_at)}`].filter(Boolean)} columns={columns} metrics={[{ value: `${exactHours(f.minutes)} h` }]} status={<StatusChip label={stage.label} tone={stage.tone} />} trailing={f.status === "accepted" && !f.confirmed_at && f.member_id !== profile.id ? <ConfirmForm id={f.id} name={f.student_name} /> : undefined} />;
                })}
              </DataList>
            ) : (
              <EmptyState icon={<FileSignature />} title={show.key === "sign" ? "Nothing to sign" : "None here"}>{show.key === "sign" ? "You'll be told when a student sends a form." : "Forms show here as they move along."}</EmptyState>
            )}
          </Section>
        }
        side={
          <Section id="signature" title="Your signature" description={mine?.signature ? "Used when you sign a form. Only you can see it here." : "Add it once, and every form needs only a press."}>
            {mine?.signature ? (
              // eslint-disable-next-line @next/next/no-img-element -- a private picture inside the page itself
              <img src={`data:image/png;base64,${mine.signature}`} alt="Your saved signature" className="h-24 w-fit rounded-[12px] border border-line bg-white px-3" />
            ) : null}
            <details className="group" open={!mine?.signature}>
              <summary className="w-fit cursor-pointer list-none py-1 text-[0.8125rem] font-medium text-brand hover:underline">{mine?.signature ? "Change it" : "Add your signature"}</summary>
              <ActionForm key={mine?.signature?.slice(-40) ?? "none"} action={saveSignature} className="mt-3 grid gap-4">
                <Field id="sign_name" label="Name on the form"><Input id="sign_name" name="sign_name" required minLength={2} maxLength={120} defaultValue={mine?.sign_name ?? profile.full_name} /></Field>
                <Field id="sign_email" label="Email on the form" hint="Students and IOU see this one."><Input id="sign_email" name="sign_email" type="email" required maxLength={254} defaultValue={mine?.sign_email ?? profile.email ?? ""} /></Field>
                <SignaturePad />
                <FormSubmitButton className="justify-self-start" pendingLabel="Saving...">Save my signature</FormSubmitButton>
              </ActionForm>
            </details>
          </Section>
        }
      />
    </>
  );
}
