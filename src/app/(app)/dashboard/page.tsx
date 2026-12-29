import { DeviceCard } from "@/components/pwa/phone-alerts";
import { pushKey } from "@/lib/push";
import { SEMESTER_TARGET } from "@/content/hours-guide";
import Link from "@/components/workspace/link";
import { redirect } from "next/navigation";
import { CalendarDays, CalendarRange, ClipboardList, Plus } from "lucide-react";
import { Launcher } from "@/components/layout/launcher";
import {
  AreaChart,
  Bullet,
  ButtonLink,
  EmptyState,
  Greeting,
  Insight,
  NeedsYouList,
  Section,
  SegmentBar,
  StatusChip,
  TwoColumn,
  greetingFor,
  type HeadlineFigure,
} from "@/components/workspace";
import { needIcon } from "@/components/workspace/need-icon";
import { dayTime, daysTo, hours, longDate, monthName, plural, shortDate } from "@/lib/dates";
import { loadHome, type MyLog, type UpNext } from "@/lib/home";
import { STAGE } from "@/lib/log-stages";
import { pct } from "@/lib/standing";

export const metadata = { title: "Home | SCOS" };

const firstName = (name: string) => name.replace(/^(Sister|Brother|Demo) /, "").split(/\s+/)[0] ?? "";

export default async function HomePage() {
  const home = await loadHome();
  if (!home) redirect("/login");
  const { profile, viewer, apps, stats, team, committee, logs, needs, upNext, cycle, reports, standing, months, balance, signals } = home;
  if (!viewer.active && !viewer.officer) redirect("/membership");

  const target = SEMESTER_TARGET;
  const myHours = Number(stats?.total_hours ?? 0);
  const attendance = Math.round(Number(stats?.attendance_rate ?? 0));
  const weeksLeft = committee ? Math.max(0, Math.ceil(daysTo(committee.semester_end) / 7)) : null;

  const summary = needs.length
    ? `${needs.length === 1 ? "One thing needs" : `${needs.length} things need`} you.${upNext[0] ? ` Next up: ${upNext[0].title}, ${dayTime(upNext[0].at)}.` : ""}`
    : `You're all caught up.${upNext[0] ? ` Next up: ${upNext[0].title}, ${dayTime(upNext[0].at)}.` : ""}`;

  const decided = reports.filter((r) => r.status === "accepted").length;
  const figures: HeadlineFigure[] = viewer.officer
    ? [
        { label: "Active committees", value: standing.length },
        { label: "Reports to decide", value: reports.filter((r) => r.status === "submitted").length, sub: `${decided} accepted` },
      ]
    : [
        { label: "Hours claimed", value: myHours.toLocaleString("en-GB", { maximumFractionDigits: 1 }), sub: `of ${target} this semester`, tone: myHours >= target ? "pos" : "muted" },
        { label: "Attendance", value: `${attendance}%`, sub: attendance >= 60 ? "above the 60% needed" : "60% needed", tone: attendance >= 60 ? "pos" : "warn" },
        ...(viewer.treasurer && balance ? [{ label: `Balance, ${balance.currency}`, value: balance.value.toLocaleString("en-GB", { maximumFractionDigits: 0 }) }] : []),
      ];

  const needsYou = (
    <div data-tour="needs-you">
      <Section id="needs-you" title="Needs you" actions={needs.length ? <span className="num text-[0.8125rem] text-ink-3">{needs.length}</span> : null} bodyClassName="p-2 sm:p-3">
        <NeedsYouList label="Needs you" max={6} items={needs.map((n) => ({ ...n, icon: needIcon(n.icon) }))} empty="Nothing is waiting on you." />
      </Section>
    </div>
  );

  return (
    <>
      <Greeting
        meta={longDate(new Date())}
        title={greetingFor(viewer.officer ? profile.full_name.replace(/^Sister (\w+).*/, "Sister$1") : firstName(profile.full_name)).replace(/Sister(\w)/, "Sister $1")}
        summary={summary}
        figures={figures}
        actions={
          viewer.officer ? (
            <ButtonLink href="/officer">Open the officer desk</ButtonLink>
          ) : (
            <ButtonLink href="/activities/new">
              <Plus className="size-4" aria-hidden /> Log an activity
            </ButtonLink>
          )
        }
      />

      <DeviceCard pushKey={pushKey()} userId={profile.id} />

      <TwoColumn
        sideFirstOnMobile
        main={
          <>
            {viewer.officer ? (
              <>
                <ProgrammeCard months={months} />
                <AwarenessProgress reports={reports} title={cycle?.title ?? "Awareness Month"} />
              </>
            ) : viewer.admin ? <CommitteeCard name={committee?.name ?? "Our committee"} months={months} team={team} /> : null}
            {viewer.officer ? null : (
              <Section
                id="my-semester"
                title="My semester"
                description={committee ? `${shortDate(committee.semester_start)} to ${shortDate(committee.semester_end)}` : undefined}
                actions={<ButtonLink href="/reports" variant="secondary" size="sm">My report</ButtonLink>}
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <Bullet label="Service hours claimed" value={myHours} max={Math.max(target, myHours)} target={target} format={(n) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} tone={myHours >= target ? "pos" : "brand"} />
                  <Bullet label="Meeting attendance" value={attendance} max={100} target={60} format={(n) => `${Math.round(n)}%`} tone={attendance >= 60 ? "pos" : "warn"} />
                </div>
                <RecentLogs logs={logs.slice(0, viewer.admin ? 3 : 5)} />
              </Section>
            )}
            {viewer.officer ? null : <ComingUp items={upNext.slice(0, 4)} />}
          </>
        }
        side={
          <>
            {needsYou}
            {viewer.officer ? null : (
              <Semester hours={myHours} target={target} attendance={attendance} weeksLeft={weeksLeft} />
            )}
          </>
        }
      />

      <Section id="apps" title="Your apps" className="mt-4" bodyClassName="bg-transparent p-0 shadow-none sm:p-0">
        <Launcher apps={apps.filter((a) => a.key !== "home")} signals={signals} />
      </Section>
    </>
  );
}

function RecentLogs({ logs }: { logs: MyLog[] }) {
  if (!logs.length)
    return (
      <EmptyState icon={<ClipboardList />} title="Your logbook is empty" action={<ButtonLink href="/activities/new" size="sm">Log your first activity</ButtonLink>}>
        Log what you did while it is fresh. It takes about a minute.
      </EmptyState>
    );
  return (
    <div className="grid gap-1">
      <ul role="list" aria-label="Recent logs" className="data-row-body grid divide-y divide-line">
        {logs.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-2.5">
            <span className="grid w-11 shrink-0 text-center leading-tight">
              <span className="num text-[1.0625rem] text-ink">{new Date(`${l.date}T12:00:00Z`).getUTCDate()}</span>
              <span className="text-[0.6875rem] text-ink-3">{monthName(l.date)}</span>
            </span>
            <span className="grid min-w-0 flex-1">
              <span className="truncate text-sm font-medium">{l.title}</span>
              <span className="truncate text-xs text-ink-3">
                {l.category}
                {l.hasEvidence ? "" : ", no evidence yet"}
              </span>
            </span>
            <span className="num shrink-0 text-sm">{hours(l.minutes)} h</span>
            <StatusChip label={STAGE[l.stage]?.label ?? "Logged"} tone={STAGE[l.stage]?.tone ?? "neutral"} className="hidden sm:inline-flex" />
          </li>
        ))}
      </ul>
      <Link href="/activities" className="w-fit pt-1 text-[0.8125rem] font-medium text-ink-2 hover:text-ink">
        Open my logbook
      </Link>
    </div>
  );
}

function ComingUp({ items }: { items: UpNext[] }) {
  return (
    <Section id="coming-up" title="Coming up" bodyClassName="p-2 sm:p-3">
      {items.length ? (
        <ul role="list" className="data-row-body soft-rows grid">
          {items.map((u) => (
            <li key={`${u.kind}:${u.id}`} className="relative flex items-center gap-3 rounded-[12px] px-2 py-2.5 transition-colors hover:bg-surface-2">
              <span className="grid size-10 shrink-0 place-content-center rounded-[12px] bg-surface-2 text-center leading-none">
                <span className="num text-[0.9375rem] text-ink">{new Date(u.at).getUTCDate()}</span>
                <span className="mt-0.5 text-[0.625rem] text-ink-3">{monthName(u.at)}</span>
              </span>
              <span className="grid min-w-0 flex-1">
                <Link href={u.href} className="truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-[12px] focus-visible:after:outline-2 focus-visible:after:outline-[var(--focus)]">
                  {u.title}
                </Link>
                <span className="truncate text-xs text-ink-3">
                  {dayTime(u.at)}
                  {u.answer ? `, ${u.answer.toLowerCase()}` : ""}
                </span>
              </span>
              {u.kind === "Meeting" ? <CalendarDays className="size-4 shrink-0 text-ink-3" aria-label="Meeting" /> : <CalendarRange className="size-4 shrink-0 text-ink-3" aria-label="Event" />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 py-4 text-[0.8125rem] text-ink-3">Nothing in the diary yet.</p>
      )}
    </Section>
  );
}

/** One finding about the semester, from the two published thresholds. */
function Semester({ hours: done, target, attendance, weeksLeft }: { hours: number; target: number; attendance: number; weeksLeft: number | null }) {
  const left = Math.max(0, target - done);
  const source = { kind: "rule" as const, label: `${target} hours and 60% attendance` };
  if (left === 0 && attendance >= 60)
    return (
      <Insight className="mt-4" headline="You're there" figure={`${done.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h`} tone="positive" source={source} action={{ label: "Get my report", href: "/reports" }}>
        Both semester goals are met. Your report is ready when you need it.
      </Insight>
    );
  if (left > 0)
    return (
      <Insight className="mt-4" headline={weeksLeft ? `${plural(weeksLeft, "week")} left` : "Semester closing"} figure={`${left.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h`} source={source} action={{ label: "Log an activity", href: "/activities/new" }}>
        {weeksLeft ? `to go. About ${(left / weeksLeft).toLocaleString("en-GB", { maximumFractionDigits: 1 })} hours a week gets you to ${target}.` : `short of ${target} hours.`}
      </Insight>
    );
  return (
    <Insight className="mt-4" headline="Attendance" figure={`${attendance}%`} tone="attention" source={source} action={{ label: "See meetings", href: "/meetings" }}>
      Your hours are done. Coming to the next meetings brings attendance up to 60%.
    </Insight>
  );
}

function CommitteeCard({ name, months, team }: { name: string; months: { month: string; minutes_claimed: number }[]; team: { total_hours: number; attendance_rate: number }[] }) {
  const onCourse = team.filter((m) => Number(m.total_hours) >= 10 && Number(m.attendance_rate) >= 60).length;
  const inactive = team.filter((m) => Number(m.total_hours) === 0 && Number(m.attendance_rate) < 30).length;
  return (
    <Section id="committee" title={name} description="Service hours claimed each month" actions={<ButtonLink href="/admin" variant="secondary" size="sm">Overview</ButtonLink>}>
      <AreaChart label="Service hours claimed each month" points={months.map((m) => ({ label: monthName(m.month), value: Math.round(Number(m.minutes_claimed) / 6) / 10 }))} format={(n) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h`} height={200} />
      {team.length ? (
        <SegmentBar
          label="How members are doing against 10 hours and 60% attendance"
          segments={[
            { label: "Both goals met", value: onCourse, color: "var(--pos)" },
            { label: "On the way", value: team.length - onCourse - inactive, color: "var(--chart-2)" },
            { label: "Not yet active", value: inactive, color: "var(--warn)" },
          ]}
        />
      ) : null}
    </Section>
  );
}

function ProgrammeCard({ months }: { months: { month: string; minutes_claimed: number; attendance_present: number; attendance_expected: number }[] }) {
  const latest = months.at(-1);
  const rate = latest ? pct(Number(latest.attendance_present), Number(latest.attendance_expected)) : null;
  return (
    <Section id="programme" title="The programme" description="Service hours claimed by every committee, month by month" actions={<ButtonLink href="/officer/trends" variant="secondary" size="sm">Trends</ButtonLink>}>
      <AreaChart label="Service hours claimed by every committee each month" points={months.map((m) => ({ label: monthName(m.month), value: Math.round(Number(m.minutes_claimed) / 60) }))} format={(n) => `${n.toLocaleString("en-GB")} h`} height={240} />
      {rate !== null ? <p className="text-[0.8125rem] text-ink-3">Attendance across all meetings this month: {rate}%.</p> : null}
    </Section>
  );
}

function AwarenessProgress({ reports, title }: { reports: { status: string }[]; title: string }) {
  const n = (s: string) => reports.filter((r) => r.status === s).length;
  return (
    <Section id="awareness" title={title} actions={<ButtonLink href="/officer/awareness" variant="secondary" size="sm">All reports</ButtonLink>}>
      {reports.length ? (
        <SegmentBar
          label="Where every committee's report has got to"
          segments={[
            { label: "Accepted", value: n("accepted"), color: "var(--pos)" },
            { label: "Waiting for you", value: n("submitted"), color: "var(--chart-1)" },
            { label: "Sent back", value: n("returned"), color: "var(--warn)" },
            { label: "Being written", value: n("draft"), color: "var(--line-strong)" },
          ]}
        />
      ) : (
        <p className="text-[0.8125rem] text-ink-3">No committee has started a report yet.</p>
      )}
    </Section>
  );
}
