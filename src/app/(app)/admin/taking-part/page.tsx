import { PartList } from "@/components/members/part-list";
import { PartRules } from "@/components/members/part-rules";
import { ButtonLink, EmptyState, PageHeader, Section, SegmentBar, TwoColumn } from "@/components/workspace";
import { plural } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { byDistance, isFalling, needsCall } from "@/lib/taking-part";
import { peopleStanding } from "@/lib/taking-part-data";

export const metadata = { title: "Member engagement | SCOS" };

const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export default async function MemberEngagementPage() {
  const viewer = await requireAdminProfile();
  const [people, { data: contacts }] = await Promise.all([
    viewer.committee_id ? peopleStanding(viewer.committee_id) : null,
    (await createClient()).from("profiles").select("id, phone, email").eq("committee_id", viewer.committee_id).eq("membership_status", "active"),
  ]);
  const all = [...(people ?? [])].sort(byDistance);
  const falling = all.filter(isFalling);
  const away = all.filter((p) => p.status === "away");
  const rest = all.filter((p) => !isFalling(p) && p.status !== "away");
  const calls = falling.filter((p) => needsCall(p)).length;
  const reach = new Map((contacts ?? []).map((c) => [c.id as string, { phone: c.phone as string | null, email: c.email as string | null }]));
  const manage = { me: viewer.id, tomorrow: day(1), latest: day(183) };
  const n = (s: string) => all.filter((p) => p.status === s).length;

  return (
    <>
      <PageHeader title="Member engagement" description="Who is active, who has started missing meetings, and why." actions={<ButtonLink href="/admin/attendance" variant="secondary">Attendance</ButtonLink>} />
      {people === null ? (
        <Section><EmptyState title="This couldn't be loaded">Try again in a moment.</EmptyState></Section>
      ) : (
        <TwoColumn
          main={
            <>
              <Section id="calls" title="To follow up" description={falling.length ? (calls ? `${plural(calls, "person", "people")} nobody has contacted in the last two weeks.` : "Everyone here has been contacted.") : undefined}>
                {falling.length ? <PartList label="To follow up" people={falling} manage={manage} reach={reach} /> : <EmptyState title="Nobody to follow up">Everyone who can be judged has been to a recent meeting or done some service.</EmptyState>}
              </Section>
              {away.length ? <Section id="away" title="Away" description="Not counted until they are back."><PartList label="Away" people={away} manage={manage} /></Section> : null}
              {rest.length ? (
                <Section id="others" title="Everyone else">
                  <PartList label="Everyone else" people={rest} />
                </Section>
              ) : null}
            </>
          }
          side={
            <>
              <Section id="count" title="The committee">
                <SegmentBar
                  label="Members by engagement"
                  segments={[
                    { label: "Active", value: n("taking_part"), color: "var(--pos)" },
                    { label: "At risk", value: n("slipping"), color: "var(--warn)" },
                    { label: "Inactive", value: n("fallen"), color: "var(--neg)" },
                    { label: "Away, new or too early", value: n("away") + n("new") + n("unknown"), color: "var(--line-strong)" },
                  ]}
                />
              </Section>
              <PartRules />
            </>
          }
        />
      )}
    </>
  );
}
