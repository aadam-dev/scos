import { FileSignature, Plus } from "lucide-react";
import { ButtonLink, DataList, DataRow, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { exactHours, FORM_COLUMNS, formStage, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Supervisor forms | SCOS" };

const HOW = [
  ["You send it", "Choose your logs. SCOS fills in IOU's form for you."],
  ["Your supervisor signs", "For committee work, that is the SC Officer."],
  ["You upload it to IOU", "Download the signed form and upload it on IOU's community service portal."],
  ["Tell SCOS the answer", "Your chair or secretary confirms it, and the hours count."],
] as const;

export default async function ServiceFormsPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const forms = await safeRows<ServiceForm>(() => supabase.from("service_forms").select(FORM_COLUMNS).eq("member_id", profile.id).order("created_at", { ascending: false }).limit(100));
  const columns = [{ label: "Hours" }];
  return (
    <>
      <PageHeader title="Supervisor forms" description="The form IOU asks for before it approves your community service hours." actions={<ButtonLink href="/service-forms/new"><Plus className="size-4" aria-hidden /> New form</ButtonLink>} />
      <Section id="forms" title="Your forms" description={forms.length ? plural(forms.length, "form") : undefined}>
        {forms.length ? (
          <DataList label="Your forms" metrics={columns} showHeader={false}>
            {forms.map((f) => {
              const stage = formStage(f);
              return <DataRow key={f.id} id={f.id} href={`/service-forms/${f.id}`} title={f.organisation} meta={[`Sent ${shortDate(f.sent_at)}`, `${shortDate(f.starts_on)} to ${shortDate(f.ends_on)}`]} columns={columns} metrics={[{ value: `${exactHours(f.minutes)} h` }]} status={<StatusChip label={stage.label} tone={stage.tone} />} />;
            })}
          </DataList>
        ) : (
          <EmptyState icon={<FileSignature />} title="No forms yet" action={<ButtonLink href="/service-forms/new" size="sm">Start a form</ButtonLink>}>When you have hours ready for IOU, send them for a signature here.</EmptyState>
        )}
      </Section>
      <Section id="how" title="How it works">
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {HOW.map(([title, text], i) => (
            <li key={title} className="grid content-start gap-1"><span className="num text-[1.5rem] font-light text-brand" aria-hidden>{i + 1}</span><span className="text-sm font-medium text-ink">{title}</span><span className="text-[0.8125rem] text-ink-3">{text}</span></li>
          ))}
        </ol>
      </Section>
    </>
  );
}
