import Link from "@/components/workspace/link";
import { EmptyState, PageHeader, Section, StatusChip, Segmented } from "@/components/workspace";
import { MEETING_CATEGORIES } from "@/lib/meetings/categories";
import { asMinutesStatus, MINUTES_STATUS } from "@/lib/meetings/lifecycle";
import { MEETING_COLUMNS, toMeeting } from "@/lib/meetings/load";
import { formatMeetingTime } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Meetings archive - SCOS" };

/** Every meeting held or cancelled, by year: minutes, decisions and documents stay here across handovers. */
export default async function MeetingsArchivePage({ searchParams }: PageProps<"/meetings/archive">) {
  await requireProfile();
  const { year } = (await searchParams) as { year?: string };
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("meetings")
    .select(MEETING_COLUMNS)
    .in("status", ["completed", "cancelled"])
    .order("scheduled_at", { ascending: false })
    .limit(1000);
  const all = (rows ?? []).map((r) => toMeeting(r as Record<string, unknown>));
  const years = [...new Set(all.map((m) => m.scheduled_at.slice(0, 4)))];
  const chosen = year && years.includes(year) ? year : (years.find((y) => y <= String(new Date().getUTCFullYear())) ?? years[0] ?? null); // a cancelled meeting can be dated next year
  const meetings = chosen ? all.filter((m) => m.scheduled_at.startsWith(chosen)) : [];
  const ids = meetings.map((m) => m.id);

  const [{ data: minutes }, { data: resolutions }, { data: docs }, { data: turnout }] = ids.length
    ? await Promise.all([
        supabase.from("meeting_minutes").select("meeting_id, status").in("meeting_id", ids),
        supabase.from("meeting_resolutions").select("meeting_id").in("meeting_id", ids),
        supabase.from("documents").select("entity_id").eq("entity_type", "meeting").in("entity_id", ids).is("deleted_at", null),
        supabase.rpc("meeting_turnout", { p_meetings: ids }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const minutesOf = new Map((minutes ?? []).map((r) => [r.meeting_id, asMinutesStatus(r.status)]));
  const tally = (keys: (string | null | undefined)[]) => {
    const m = new Map<string, number>();
    for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  const decisions = tally((resolutions ?? []).map((r: { meeting_id: string }) => r.meeting_id));
  const files = tally((docs ?? []).map((d: { entity_id: string | null }) => d.entity_id));
  const present = new Map(((turnout ?? []) as { meeting_id: string; present: number }[]).map((t) => [t.meeting_id, Number(t.present)]));

  return (
    <>
      <PageHeader title="Meetings archive" description="Meetings held and cancelled, with their minutes, decisions and documents. Records stay here when the committee changes hands." />
      {years.length > 1 ? (
        <div className="mt-4">
          <Segmented label="Year" items={years.map((y) => ({ href: `/meetings/archive?year=${y}`, label: String(y), current: y === chosen }))} />
        </div>
      ) : null}
      <Section title={chosen ?? undefined}>
        {!meetings.length ? (
          <EmptyState title="No meetings held yet">Meetings appear here once they have been held or cancelled.</EmptyState>
        ) : (
          <ul className="grid gap-2">
            {meetings.map((m) => {
              const ms = minutesOf.get(m.id);
              return (
                <li key={m.id} className="rounded-card bg-surface p-3 shadow-card">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/meetings/${m.id}`} className="text-[0.9375rem] font-medium text-ink hover:underline">
                      {m.title}
                    </Link>
                    <span className="text-[0.75rem] text-ink-3">{MEETING_CATEGORIES[m.category].short}</span>
                    {m.status === "cancelled" ? <StatusChip label="Cancelled" tone="neg" /> : ms ? <StatusChip label={`Minutes: ${MINUTES_STATUS[ms].label.toLowerCase()}`} tone={MINUTES_STATUS[ms].tone} /> : <StatusChip label="No minutes" tone="warn" />}
                  </div>
                  <p className="text-[0.8125rem] text-ink-3">
                    {formatMeetingTime(m.scheduled_at, m.ends_at, m.timezone)}
                    {m.status === "completed" ? ` · ${present.get(m.id) ?? 0} present` : m.cancelled_reason ? ` · ${m.cancelled_reason}` : ""}
                    {decisions.get(m.id) ? ` · ${decisions.get(m.id)} decision${decisions.get(m.id) === 1 ? "" : "s"}` : ""}
                    {files.get(m.id) ? ` · ${files.get(m.id)} document${files.get(m.id) === 1 ? "" : "s"}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
