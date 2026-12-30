import { DataTable, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, StatusChip } from "@/components/workspace";
import { plural, shortDate, whenText } from "@/lib/dates";
import { rhythmOf, type RhythmRow } from "@/lib/meetings/rhythm";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Committee meetings | SCOS" };
const SHOW = [{ key: "all", label: "All" }, { key: "behind", label: "Behind" }, { key: "waiting", label: "Something waiting" }, { key: "on_track", label: "On track" }] as const;
const ORDER = { behind: 0, waiting: 1, on_track: 2 };

export default async function OfficerMeetingsPage({ searchParams }: PageProps<"/officer/meetings">) {
  await requireOfficerProfile();
  const params = await searchParams;
  const supabase = await createClient();
  const [{ data, error }, { data: reasons }] = await Promise.all([
    supabase.rpc("meeting_rhythm"),
    supabase.from("meetings").select("id, title, scheduled_at, cancelled_reason, committees(name)").eq("did_not_happen", true).order("scheduled_at", { ascending: false }).limit(12),
  ]);
  const all = ((data ?? []) as RhythmRow[]).filter((r) => Number(r.members)).map((row) => ({ row, state: rhythmOf(row) })).sort((a, b) => ORDER[a.state.key] - ORDER[b.state.key] || a.row.name.localeCompare(b.row.name));
  const show = SHOW.find((s) => s.key === params.show)?.key ?? "all";
  const list = show === "all" ? all : all.filter((a) => a.state.key === show);
  const missed = (reasons ?? []) as unknown as { id: string; title: string; scheduled_at: string; cancelled_reason: string; committees: { name: string } | null }[];
  const short = (n: string) => n.replace(/ Student Committee$/, "");

  return (
    <>
      <PageHeader title="Committee meetings" description="Whether each committee meets every month and writes it down. SCOS does the reminding, so you only step in where it hasn't worked." />
      {error ? <Section><EmptyState title="The figures didn't load">Refresh the page to try again.</EmptyState></Section> : (
        <>
          <Section id="now" title="Right now">
            <MetricGroup>
              <Metric label="Met this month" value={all.filter((a) => Number(a.row.held_this_month)).length} unit={`of ${all.length}`} context="Committees with members" size="lg" />
              <Metric label="Have a regular day" value={all.filter((a) => a.row.has_plan).length} unit={`of ${all.length}`} />
              <Metric label="Minutes still to come" value={all.reduce((n, a) => n + Number(a.row.minutes_owed), 0)} context="Held, not signed off" />
              <Metric label="Didn't happen" value={all.reduce((n, a) => n + Number(a.row.not_held), 0)} context="This semester, with a reason" />
            </MetricGroup>
          </Section>
          <Section id="all" title="Side by side" description={plural(list.length, "committee")} actions={<Segmented label="Show" items={SHOW.map((s) => ({ href: s.key === "all" ? "/officer/meetings" : `/officer/meetings?show=${s.key}`, label: s.label, current: s.key === show }))} />}>
            {list.length ? (
              <DataTable
                caption="Committee meetings compared"
                minWidth="46rem"
                columns={[{ label: "Committee" }, { label: "How it is going" }, { label: "Last held", align: "right" }, { label: "Next", align: "right" }, { label: "Minutes to come", align: "right" }, { label: "Didn't happen", align: "right", hideBelow: "lg" }]}
                rows={list.map(({ row, state }) => ({
                  key: row.committee_id,
                  href: `/officer/committees?c=${row.slug ?? row.committee_id}#committee`,
                  cells: [
                    <span key="n" className="grid">{short(row.name)}<span className="text-xs font-normal text-ink-3">{row.country}</span></span>,
                    <span key="s" className="grid min-w-0 justify-items-end gap-1 [overflow-wrap:anywhere] sm:justify-items-start">
                      <StatusChip label={state.label} tone={state.tone} />
                      {state.reasons.length ? <span className="text-xs text-ink-3">{state.reasons.map((r, i) => (i ? r.charAt(0).toLowerCase() + r.slice(1) : r)).join(", ")}</span> : null}
                    </span>,
                    row.last_held_at ? whenText(row.last_held_at) : "Never",
                    row.next_at ? shortDate(row.next_at) : "None planned",
                    Number(row.minutes_owed) || "None",
                    Number(row.not_held) || "None",
                  ],
                }))}
              />
            ) : <EmptyState title="None right now">No committee is in this group.</EmptyState>}
          </Section>
          {missed.length ? (
            <Section id="reasons" title="Why meetings didn't happen" description="The latest reasons committees gave.">
              <ul className="grid gap-3">
                {missed.map((m) => (
                  <li key={m.id} className="grid gap-0.5 border-t border-line pt-3 first:border-0 first:pt-0">
                    <span className="text-[0.875rem] text-ink">{short(m.committees?.name ?? "A committee")}: {m.title}, {shortDate(m.scheduled_at)}</span>
                    <span className="text-[0.875rem] text-ink-2">{m.cancelled_reason}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </>
  );
}
