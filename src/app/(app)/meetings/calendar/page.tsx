import Link from "@/components/workspace/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ButtonLink, PageHeader, Section } from "@/components/workspace";
import { type MeetingCategory } from "@/lib/meetings/categories";
import { loadMeetings, myInvitations, type MeetingRow } from "@/lib/meetings/load";
import { RSVP_LABEL } from "@/lib/meetings/lifecycle";
import { DEFAULT_TIMEZONE, dayKey } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Meetings calendar - SCOS" };

/** Colour groups, always shown with a text label too. */
const GROUP: Record<MeetingCategory, { label: string; dot: string }> = {
  executive: { label: "Internal", dot: "bg-brand" },
  general: { label: "Internal", dot: "bg-brand" },
  emergency: { label: "Internal", dot: "bg-neg" },
  finance: { label: "Internal", dot: "bg-brand" },
  departmental: { label: "Departmental", dot: "bg-pos" },
  working_group: { label: "Departmental", dot: "bg-pos" },
  training: { label: "Training", dot: "bg-warn" },
  workshop: { label: "Training", dot: "bg-warn" },
  institutional: { label: "Institutional", dot: "bg-ink-2" },
  other: { label: "Other", dot: "bg-ink-3" },
};

function monthParam(v: string | undefined): { y: number; m: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(v ?? "");
   
  const now = new Date();
  return match ? { y: +match[1], m: +match[2] - 1 } : { y: now.getUTCFullYear(), m: now.getUTCMonth() };
}

const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;

export default async function MeetingsCalendarPage({ searchParams }: PageProps<"/meetings/calendar">) {
  const profile = await requireProfile();
  const { month } = (await searchParams) as { month?: string };
  const { y, m } = monthParam(month);
  const first = new Date(Date.UTC(y, m, 1));
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const supabase = await createClient();
  const meetings = await loadMeetings(supabase, {
    from: new Date(Date.UTC(y, m, 1) - 86_400_000).toISOString(),
    to: new Date(Date.UTC(y, m + 1, 1) + 86_400_000).toISOString(),
  });
  const invites = await myInvitations(supabase, profile.id, meetings.map((x) => x.id));
  const byDay = new Map<string, MeetingRow[]>();
  for (const x of meetings) {
    const k = dayKey(x.scheduled_at, x.timezone);
    byDay.set(k, [...(byDay.get(k) ?? []), x]);
  }
  const clock = (x: MeetingRow) => new Intl.DateTimeFormat("en-GB", { timeZone: x.timezone || DEFAULT_TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(x.scheduled_at));
  const title = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  const prev = key(m === 0 ? y - 1 : y, (m + 11) % 12);
  const next = key(m === 11 ? y + 1 : y, (m + 1) % 12);
   
  const todayKey = dayKey(new Date().toISOString());
  const cells = Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => {
    const d = i - lead + 1;
    return d >= 1 && d <= daysInMonth ? `${key(y, m)}-${String(d).padStart(2, "0")}` : null;
  });
  const isAdmin = profile.role === "chair" || profile.role === "secretary";

  const Item = ({ x }: { x: MeetingRow }) => (
    <Link
      href={`/meetings/${x.id}`}
      className={cn("flex items-start gap-1.5 rounded-[6px] px-1.5 py-1 text-[0.75rem] leading-snug hover:bg-surface-2", x.status === "cancelled" && "line-through opacity-60")}
    >
      <span className={cn("mt-1 size-2 shrink-0 rounded-full", GROUP[x.category].dot)} aria-hidden />
      <span className="min-w-0">
        <span className="text-ink-3">{clock(x)} </span>
        <span className="text-ink">{x.title}</span>
        <span className="sr-only">
          {" "}
          ({GROUP[x.category].label}
          {x.status === "cancelled" ? ", cancelled" : ""}
          {invites.get(x.id) ? `, you: ${RSVP_LABEL[invites.get(x.id)!.rsvp]}` : ""})
        </span>
      </span>
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Meetings calendar"
        description="Times are shown in each meeting's own time zone (Accra unless set otherwise)."
        actions={isAdmin ? <ButtonLink href="/meetings/new">Schedule a meeting</ButtonLink> : undefined}
      />
      <Section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            <ButtonLink href={`/meetings/calendar?month=${prev}`} variant="quiet" size="sm" aria-label="Previous month">
              <ChevronLeft aria-hidden />
            </ButtonLink>
            <h2 className="min-w-0 text-center sm:min-w-40 text-[1.0625rem] font-medium text-ink">{title}</h2>
            <ButtonLink href={`/meetings/calendar?month=${next}`} variant="quiet" size="sm" aria-label="Next month">
              <ChevronRight aria-hidden />
            </ButtonLink>
            <ButtonLink href="/meetings/calendar" variant="secondary" size="sm">
              Today
            </ButtonLink>
          </div>
          <ul className="flex flex-wrap gap-3 text-[0.75rem] text-ink-2" aria-label="Key">
            {[...new Map(Object.values(GROUP).map((g) => [g.label, g])).values()].map((g) => (
              <li key={g.label} className="inline-flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", g.dot)} aria-hidden /> {g.label}
              </li>
            ))}
          </ul>
        </div>

        <div className="hidden overflow-hidden rounded-card bg-surface shadow-card md:block">
          <div className="grid grid-cols-7 border-b border-line text-[0.75rem] text-ink-3">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="px-2 py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((c, i) => (
              <div key={c ?? `x${i}`} className={cn("min-h-28 border-b border-r border-line p-1 [&:nth-child(7n)]:border-r-0", !c && "bg-surface-2/40")}>
                {c ? (
                  <>
                    <div className={cn("px-1.5 pb-1 text-[0.75rem]", c === todayKey ? "font-semibold text-brand-strong" : "text-ink-3")}>
                      {+c.slice(8)}
                      {c === todayKey ? <span className="sr-only"> (today)</span> : null}
                    </div>
                    <div className="grid gap-0.5">
                      {(byDay.get(c) ?? []).map((x) => (
                        <Item key={x.id} x={x} />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <ol className="grid gap-3 md:hidden">
          {cells
            .filter((c): c is string => Boolean(c && byDay.get(c)?.length))
            .map((c) => (
              <li key={c} className="rounded-card bg-surface p-3 shadow-card">
                <p className={cn("mb-1 text-[0.8125rem] font-medium", c === todayKey ? "text-brand-strong" : "text-ink-2")}>
                  {new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${c}T12:00:00Z`))}
                  {c === todayKey ? " · Today" : ""}
                </p>
                {(byDay.get(c) ?? []).map((x) => (
                  <Item key={x.id} x={x} />
                ))}
              </li>
            ))}
          {!meetings.some((x) => dayKey(x.scheduled_at, x.timezone).startsWith(key(y, m))) ? <li className="text-[0.875rem] text-ink-3">No meetings this month.</li> : null}
        </ol>
      </Section>
    </>
  );
}
