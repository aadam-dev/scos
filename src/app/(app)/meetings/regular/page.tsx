import { MeetingPlanForm } from "@/components/meetings/plan-form";
import { ButtonLink, EmptyState, PageHeader, Section } from "@/components/workspace";
import { nextSlots, patternText, PLAN_COLUMNS, type MeetingPlan } from "@/lib/meetings/regular";
import { dayKey, DEFAULT_TIMEZONE, formatMeetingTime } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { isCommitteeAdmin } from "@/lib/rbac";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Regular meeting - SCOS" };

export default async function RegularMeetingPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data }, { data: dir }] = await Promise.all([
    supabase.from("committee_meeting_plans").select(PLAN_COLUMNS).eq("committee_id", profile.committee_id).maybeSingle(),
    supabase.rpc("committee_directory"),
  ]);
  const plan = data as unknown as MeetingPlan | null;
  const people = ((dir ?? []) as { id: string; full_name: string; role: string | null }[]).map((p) => ({ id: p.id, name: p.full_name, role: p.role }));
  const zones = [...new Set([DEFAULT_TIMEZONE, ...(plan ? [plan.timezone] : []), ...Intl.supportedValuesOf("timeZone")])].sort();
  const today = dayKey(new Date().toISOString(), plan?.timezone);

  return (
    <>
      <PageHeader
        title="Regular meeting"
        description={plan ? `${patternText(plan)}, ${plan.provider === "link" ? "online" : `at ${plan.location}`}.` : "IOU asks every committee to meet at least once a month."}
        actions={<ButtonLink href="/meetings" variant="secondary">All meetings</ButtonLink>}
      />
      {isCommitteeAdmin(profile.role) ? (
        <Section title={plan ? "Change it" : "Set when you meet"} description="SCOS puts each meeting in the calendar, invites everyone, reminds them, and asks for the minutes afterwards.">
          <div className="rounded-card bg-surface p-4 shadow-card sm:p-6">
            <MeetingPlanForm plan={plan} people={people} zones={zones} today={today} chairId={people.find((p) => p.role === "chair")?.id ?? null} secretaryId={people.find((p) => p.role === "secretary")?.id ?? null} />
          </div>
        </Section>
      ) : plan ? (
        <Section title="Coming up">
          <ol className="grid gap-2 rounded-card bg-surface p-4 text-[0.9375rem] text-ink shadow-card">
            {nextSlots(plan, 6).map((s) => (
              <li key={s.day}>
                {formatMeetingTime(s.start, s.end, plan.timezone)}
                {plan.topics[s.day.slice(0, 7)] ? <span className="block text-[0.8125rem] text-ink-3">{plan.topics[s.day.slice(0, 7)]}</span> : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : (
        <Section>
          <EmptyState title="No regular day yet">Your chair or secretary sets when the committee meets.</EmptyState>
        </Section>
      )}
    </>
  );
}
