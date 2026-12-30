import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { CommitteeForm, OutsideForm } from "@/components/service-forms/form-builder";
import { Alert } from "@/components/ui/alert";
import { ButtonLink, EmptyState, PageHeader, Section, Segmented } from "@/components/workspace";
import { myLogs } from "@/lib/home";
import { safeRows } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { FORM_COLUMNS, type ServiceForm } from "@/lib/service-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New supervisor form | SCOS" };

export default async function NewServiceFormPage({ searchParams }: PageProps<"/service-forms/new">) {
  const [profile, params, supabase] = await Promise.all([requireProfile(), searchParams, createClient()]);
  const change = typeof params.change === "string" ? params.change : null;
  let old: ServiceForm | null = null;
  if (change) {
    if (!/^[0-9a-f-]{36}$/i.test(change)) notFound();
    const { data } = await supabase.from("service_forms").select(FORM_COLUMNS).eq("id", change).eq("member_id", profile.id).eq("status", "returned").maybeSingle();
    if (!data) notFound();
    old = data as unknown as ServiceForm;
  }
  const outside = old ? old.kind === "outside" : params.where === "elsewhere";
  const [logs, taken, { data: saved }, { data: committee }] = await Promise.all([
    outside ? [] : myLogs(profile.id),
    outside ? [] : safeRows<{ activity_id: string }>(() => supabase.from("service_form_logs").select("activity_id, service_forms!inner(member_id, status)").eq("service_forms.member_id", profile.id).in("service_forms.status", ["sent", "signed", "uploaded", "accepted"])),
    supabase.from("form_details").select("student_number, country, city").eq("profile_id", profile.id).maybeSingle(),
    supabase.from("committees").select("name, country, city").eq("id", profile.committee_id).maybeSingle(),
  ]);
  const used = new Set(taken.map((t) => t.activity_id));
  const free = logs.filter((l) => ["logged", "exported", "submitted_to_iou"].includes(l.stage) && l.minutes > 0 && !used.has(l.id)).map((l) => ({ id: l.id, title: l.title, date: l.date, kind: l.category, minutes: l.minutes, evidence: l.hasEvidence }));
  const details = { student_number: saved?.student_number ?? "", country: old?.country ?? saved?.country ?? committee?.country ?? "", city: old?.city ?? saved?.city ?? committee?.city ?? "" };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={old ? "Change the form" : "New supervisor form"} description={outside ? "For volunteer work outside your Student Committee." : "For work with your Student Committee. The SC Officer signs it."} back={{ href: "/service-forms", label: "Supervisor forms" }} />
      {old ? (
        <Alert variant="warning" className="mt-4"><span className="font-medium">What to change:</span> {old.return_note}</Alert>
      ) : (
        <div className="mt-5"><Segmented label="Where you served" items={[{ href: "/service-forms/new", label: "With my committee", current: !outside }, { href: "/service-forms/new?where=elsewhere", label: "Somewhere else", current: outside }]} /></div>
      )}
      <div className="mt-6">
        {outside ? (
          <OutsideForm details={details} old={old} today={new Date().toISOString().slice(0, 10)} />
        ) : free.some((l) => l.evidence) ? (
          <CommitteeForm logs={free} details={details} committee={committee?.name ?? "the Student Committee"} old={old} />
        ) : (
          <Section id="logs" title="Your logs">
            <EmptyState icon={<ClipboardList />} title={free.length ? "Your logs need a photo first" : "No hours are waiting"} action={<ButtonLink size="sm" href={free.length ? "/activities?show=missing" : "/activities"}>{free.length ? "Add photos" : "Open my logbook"}</ButtonLink>}>
              {free.length ? "IOU asks for proof. Add a photo or file to a log, and it can go on a form." : "Every hour in your logbook is already on a form or approved."}
            </EmptyState>
          </Section>
        )}
      </div>
    </div>
  );
}
