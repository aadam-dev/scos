import { AreaChart, ColumnChart, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented } from "@/components/workspace";
import { monthName } from "@/lib/dates";
import { monthsFor } from "@/lib/home";
import { requireOfficerProfile } from "@/lib/officer";
import { loadProgramme } from "@/lib/programme";
import { pct } from "@/lib/standing";

export const metadata = { title: "Trends | SCOS" };

export default async function OfficerTrendsPage({ searchParams }: PageProps<"/officer/trends">) {
  const [, params] = await Promise.all([requireOfficerProfile(), searchParams]);
  const span = params.months === "12" ? 12 : 6;
  const [months, { active }] = await Promise.all([monthsFor(null, span), loadProgramme()]);

  const logs = months.reduce((n, m) => n + Number(m.logs), 0);
  const meetings = months.reduce((n, m) => n + Number(m.meetings_held), 0);
  const claimed = months.reduce((n, m) => n + Number(m.minutes_claimed), 0);
  // The current month is still running, so the comparison uses the last two whole months.
  const [before, last] = months.slice(-3, -1).map((m) => Math.round(Number(m.minutes_claimed) / 60));
  const change = before ? Math.round((((last ?? 0) - before) / before) * 100) : null;
  const top = [...active].sort((a, b) => Number(b.row.minutes_claimed) - Number(a.row.minutes_claimed)).slice(0, 8);

  return (
    <>
      <PageHeader
        title="Trends"
        description="Service, attendance and meetings across every committee, counted from their own records."
        actions={<Segmented label="Period" items={[6, 12].map((n) => ({ href: n === 6 ? "/officer/trends" : "/officer/trends?months=12", label: `${n} months`, current: n === span }))} />}
      />
      {logs + meetings === 0 ? (
        <Section title="Nothing to chart yet">
          <EmptyState title="No records in this period">Charts appear once committees log service and hold meetings.</EmptyState>
        </Section>
      ) : (
        <>
          <Section id="hours" title="Service hours claimed" description="Each month, all committees together. This month is still running.">
            <MetricGroup>
              <Metric
                label={`Last ${span} months`}
                value={Math.round(claimed / 60).toLocaleString("en-GB")}
                unit="h"
                size="lg"
                className="col-span-2"
                comparison={change === null ? undefined : { delta: `${Math.abs(change)}%`, against: "last full month against the one before", direction: change > 0 ? "up" : change < 0 ? "down" : "flat", tone: change >= 0 ? "pos" : "warn" }}
              />
              <Metric label="Logs written" value={logs} />
              <Metric label="Meetings held" value={meetings} />
            </MetricGroup>
            <AreaChart label="Service hours claimed each month" points={months.map((m) => ({ label: monthName(m.month), value: Math.round(Number(m.minutes_claimed) / 60) }))} format={(n) => `${n.toLocaleString("en-GB")} h`} height={260} />
          </Section>
          <div className="grid gap-x-4 xl:grid-cols-2">
            <Section id="attendance" title="Attendance" description="Members present, of those expected">
              <AreaChart
                label="Attendance each month"
                points={months.map((m) => ({ label: monthName(m.month), value: pct(Number(m.attendance_present), Number(m.attendance_expected)) ?? 0 }))}
                format={(n) => `${n}%`}
                target={{ value: 60, label: "60% needed" }}
                height={210}
              />
            </Section>
            <Section id="by-committee" title="Hours by committee" description="This semester, the eight busiest">
              <ColumnChart
                caption="Hours claimed this semester by committee"
                groups={top.map((a) => ({ label: a.row.city ?? a.row.name, values: { h: Math.round(Number(a.row.minutes_claimed) / 60) } }))}
                series={[{ key: "h", label: "Hours claimed", color: "var(--chart-1)" }]}
                format={(n) => `${Math.round(n)} h`}
                height={210}
              />
            </Section>
          </div>
        </>
      )}
    </>
  );
}
