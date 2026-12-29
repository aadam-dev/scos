import { SafeForm } from "@/components/ui/safe-form";
import { updateIntakeStatus } from "@/actions/public-tools";
import { JoinRequests } from "@/components/members/join-requests";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Select } from "@/components/ui/select";
import { ButtonLink, PageHeader, Section, StatusChip, type StatusTone } from "@/components/workspace";
import { getPendingMembershipRequests } from "@/lib/data";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Join requests | SCOS" };

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  new: { label: "New", tone: "brand" },
  contacted: { label: "Contacted", tone: "warn" },
  accepted: { label: "Accepted", tone: "pos" },
  declined: { label: "Declined", tone: "neutral" },
};

interface Enquiry {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: string;
  about: string;
  note: string | null;
}

function Enquiries({ kind, rows, empty }: { kind: "internship" | "outreach"; rows: Enquiry[]; empty: string }) {
  if (!rows.length) return <p className="text-[0.8125rem] text-ink-3">{empty}</p>;
  return (
    <ul role="list" className="grid divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-6">
          <div className="grid gap-1">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {r.full_name} <StatusChip label={STATUS[r.status]?.label ?? r.status} tone={STATUS[r.status]?.tone ?? "neutral"} />
            </p>
            <p className="text-xs text-ink-3">{[r.about, r.email, r.phone].filter(Boolean).join(", ")}</p>
            {r.note ? <p className="mt-1 max-w-[65ch] text-[0.875rem] text-ink-2">{r.note}</p> : null}
          </div>
          <SafeForm action={updateIntakeStatus} className="flex items-center gap-2">
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={r.id} />
            <Select name="status" defaultValue={r.status} aria-label={`Status for ${r.full_name}`} className="h-8 w-32 text-[0.8125rem]">
              {Object.entries(STATUS).map(([v, s]) => (
                <option key={v} value={v}>{s.label}</option>
              ))}
            </Select>
            <FormSubmitButton size="sm" variant="outline" pendingLabel="...">Save</FormSubmitButton>
          </SafeForm>
        </li>
      ))}
    </ul>
  );
}

export default async function JoinRequestsPage({ searchParams }: PageProps<"/admin/intake">) {
  await requireAdminProfile();
  const [params, requests, supabase] = await Promise.all([searchParams, getPendingMembershipRequests(), createClient()]);
  const [{ data: internships }, { data: signups }] = await Promise.all([
    supabase.from("internship_applications").select("*").order("created_at", { ascending: false }),
    supabase.from("outreach_signups").select("*, outreach_opportunities(title)").order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <PageHeader title="Join requests" description="People who want to join the committee, and those who wrote in from the public site." actions={<ButtonLink href="/admin/members" variant="secondary">Members</ButtonLink>} />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <Section id="requests" title="Waiting for an answer" description="Accepting gives them access straight away. Either way, they are told.">
        <JoinRequests requests={requests} />
      </Section>
      <div className="grid gap-x-4 xl:grid-cols-2">
        <Section id="outreach" title="Outreach sign-ups" description="From the outreach page" actions={<ButtonLink href="/admin/outreach" variant="secondary" size="sm">Listings</ButtonLink>}>
          <Enquiries
            kind="outreach"
            empty="Nobody has signed up yet."
            rows={(signups ?? []).map((r) => {
              const o = Array.isArray(r.outreach_opportunities) ? r.outreach_opportunities[0] : r.outreach_opportunities;
              return { ...r, about: o?.title ?? "Outreach", note: r.note };
            })}
          />
        </Section>
        <Section id="internships" title="Internship applications" description="From the internships page">
          <Enquiries kind="internship" empty="No applications yet." rows={(internships ?? []).map((r) => ({ ...r, about: [r.track, r.school_program].filter(Boolean).join(", "), note: r.motivation }))} />
        </Section>
      </div>
    </>
  );
}
