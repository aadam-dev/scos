import { FileSignature } from "lucide-react";
import { ConfirmForm } from "@/components/service-forms/form-steps";
import { DataList, DataRow, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { requireAdminProfile } from "@/lib/profile";
import { exactHours, FORM_COLUMNS, formStage, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Committee forms | SCOS" };

/** What needs the chair first, then what needs the student, then the rest. */
const GROUPS: { id: string; title: string; about: string; has: (f: ServiceForm) => boolean }[] = [
  { id: "confirm", title: "Confirm IOU's answer", about: "The student says IOU approved these. Ask to see it, then confirm.", has: (f) => f.status === "accepted" && !f.confirmed_at },
  { id: "upload", title: "Signed, not uploaded yet", about: "The student still has to upload these to IOU.", has: (f) => f.status === "signed" },
  { id: "moving", title: "On the way", about: "Waiting for a signature or for IOU.", has: (f) => ["sent", "returned", "uploaded"].includes(f.status) },
  { id: "done", title: "Finished", about: "", has: (f) => (f.status === "accepted" && Boolean(f.confirmed_at)) || f.status === "declined" },
];

export default async function CommitteeFormsPage() {
  const profile = await requireAdminProfile();
  const supabase = await createClient();
  const forms = await safeRows<ServiceForm>(() => supabase.from("service_forms").select(FORM_COLUMNS).eq("committee_id", profile.committee_id).neq("status", "withdrawn").order("sent_at", { ascending: false }).limit(300));
  const columns = [{ label: "Hours" }];
  return (
    <>
      <PageHeader title="Committee forms" description="Every supervisor form your members have sent, and who still has something to do." />
      {forms.length ? GROUPS.map((g) => {
        const list = forms.filter(g.has);
        return list.length ? (
          <Section key={g.id} id={g.id} title={g.title} description={g.about || plural(list.length, "form")}>
            <DataList label={g.title} metrics={columns} showHeader={false}>
              {list.map((f) => {
                const stage = formStage(f);
                const own = f.member_id === profile.id;
                return <DataRow key={f.id} id={f.id} href={`/service-forms/${f.id}`} title={own ? `${f.student_name} (you)` : f.student_name} meta={[f.kind === "outside" ? f.organisation : "Committee work", `Sent ${shortDate(f.sent_at)}`]} columns={columns} metrics={[{ value: `${exactHours(f.minutes)} h` }]} status={<StatusChip label={stage.label} tone={stage.tone} />} trailing={g.id !== "confirm" ? undefined : own ? <span className="max-w-32 text-xs text-ink-3">Someone else confirms yours</span> : <ConfirmForm id={f.id} name={f.student_name} />} />;
              })}
            </DataList>
          </Section>
        ) : null;
      }) : (
        <Section id="forms" title="Forms"><EmptyState icon={<FileSignature />} title="No forms yet">When a member sends their hours for a signature, it shows here.</EmptyState></Section>
      )}
    </>
  );
}
