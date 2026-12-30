import { redirect } from "next/navigation";
import { AreaChart, ButtonLink, DataTable, EmptyState, Metric, MetricGroup, NeedsYouList, PageHeader, Section, SegmentBar, StatusChip, TwoColumn } from "@/components/workspace";
import { needIcon } from "@/components/workspace/need-icon";
import { hours, monthName, plural } from "@/lib/dates";
import { loadHome } from "@/lib/home";
import { requireAdminProfile } from "@/lib/profile";
import { pct } from "@/lib/standing";

export const metadata = { title: "Committee overview | SCOS" };

export default async function CommitteeOverviewPage() {
  await requireAdminProfile();
  const home = await loadHome();
  if (!home) redirect("/login");
  const { people: part, committee, team, needs, months, standing, profile } = home;
  const ours = standing.find((s) => s.row.committee_id === profile.committee_id);
  const mine = needs.filter((n) => n.href.startsWith("/admin") || n.href.startsWith("/awareness/report") || n.href.startsWith("/finance"));

  const state = (m: (typeof team)[number]) => {
    const [h, a] = [Number(m.total_hours), Number(m.attendance_rate)];
    if (h >= 10 && a >= 60) return { label: "Goals met", tone: "pos" as const, rank: 2 };
    if (h === 0 && a < 30) return { label: "Not yet active", tone: "neg" as const, rank: 0 };
    return { label: "On the way", tone: "brand" as const, rank: 1 };
  };
  const people = team.map((m) => ({ m, s: state(m) })).sort((a, b) => a.s.rank - b.s.rank || Number(a.m.total_hours) - Number(b.m.total_hours));
  const count = (rank: number) => people.filter((p) => p.s.rank === rank).length;

  return (
    <>
      <PageHeader
        title={committee?.name ?? "Our committee"}
        description="How the committee is doing this semester, and what is waiting on you."
        actions={
          <>
            <ButtonLink href="/admin/members" variant="secondary">Members</ButtonLink>
            <ButtonLink href="/meetings/new">Schedule a meeting</ButtonLink>
          </>
        }
      />
      <TwoColumn
        sideFirstOnMobile
        main={
          <>
          <Section id="semester" title="This semester" description="Service hours claimed each month">
            <MetricGroup>
              <Metric label="Hours claimed" value={hours(Number(ours?.row.minutes_claimed ?? 0))} size="lg" className="col-span-2" />
              <Metric label="Attendance" value={pct(Number(ours?.row.attendance_present ?? 0), Number(ours?.row.attendance_expected ?? 0))} unit="%" context="60% needed" />
              <Metric label="With evidence" value={pct(Number(ours?.row.logs_with_evidence ?? 0), Number(ours?.row.logs ?? 0))} unit="%" context={plural(Number(ours?.row.logs ?? 0), "log")} />
            </MetricGroup>
            <AreaChart label="Service hours claimed each month" points={months.map((m) => ({ label: monthName(m.month), value: Math.round(Number(m.minutes_claimed) / 6) / 10 }))} format={(n) => `${n} h`} height={210} />
          </Section>
      <Section id="taking-part" title="Who's taking part" description="Judged by recent meetings and service, by the same rules everywhere." actions={<ButtonLink href="/admin/taking-part" variant="secondary" size="sm">See who and why</ButtonLink>}>
        <SegmentBar
          label="Members by how they are taking part"
          segments={[
            { label: "Taking part", value: part.filter((p) => p.status === "taking_part").length, color: "var(--pos)" },
            { label: "Slipping", value: part.filter((p) => p.status === "slipping").length, color: "var(--warn)" },
            { label: "Fallen away", value: part.filter((p) => p.status === "fallen").length, color: "var(--neg)" },
            { label: "Away, new or too early", value: part.filter((p) => ["away", "new", "unknown"].includes(p.status)).length, color: "var(--line-strong)" },
          ]}
        />
      </Section>
      <Section id="people" title="Everyone's progress" description="Against 10 hours and 60% attendance. Those who may need a call come first.">
        {people.length ? (
          <>
            <SegmentBar
              label="Members by progress"
              segments={[
                { label: "Goals met", value: count(2), color: "var(--pos)" },
                { label: "On the way", value: count(1), color: "var(--chart-2)" },
                { label: "Not yet active", value: count(0), color: "var(--warn)" },
              ]}
            />
            <DataTable
              caption="Members' progress this semester"
              minWidth="32rem"
              columns={[{ label: "Member" }, { label: "Progress" }, { label: "Hours claimed", align: "right" }, { label: "Attendance", align: "right" }]}
              rows={people.map(({ m, s }) => ({
                key: m.member_id,
                cells: [m.full_name, <StatusChip key="s" label={s.label} tone={s.tone} />, Number(m.total_hours).toLocaleString("en-GB", { maximumFractionDigits: 1 }), `${Math.round(Number(m.attendance_rate))}%`],
              }))}
            />
          </>
        ) : (
          <EmptyState title="No members yet" action={<ButtonLink href="/admin/members#invite" size="sm">Invite someone</ButtonLink>}>Invite people by email and they join when they sign in.</EmptyState>
        )}
      </Section>
          </>
        }
        side={
          <>
            <Section id="waiting" title="Waiting on you" bodyClassName="p-2 sm:p-3">
              <NeedsYouList label="Waiting on you" max={5} items={mine.map((n) => ({ ...n, icon: needIcon(n.icon) }))} empty="Nothing is waiting on the committee's officers." />
            </Section>
            {ours ? (
              <Section id="standing" title="As your officer sees it" actions={<StatusChip label={ours.standing.label} tone={ours.standing.tone} />}>
                <p className="text-[0.8125rem] text-ink-2">
                  {ours.standing.reasons.length ? `Worth fixing: ${ours.standing.reasons.join(", ").toLowerCase()}.` : "Meetings, service, attendance and evidence are all where they should be."}
                </p>
              </Section>
            ) : null}
          </>
        }
      />
    </>
  );
}
