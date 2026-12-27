import { hours, plural } from "@/lib/dates";

/** One committee's semester, person by person, from the database's `semester_record`. Pure, so it can be tested. */
export interface SemesterFigures {
  people: { name: string; claimed: number; reviewed: number; present: number; expected: number }[];
  claimed: number;
  reviewed: number;
  sent: number;
  unsent_logs: number;
  logs: number;
  logs_with_evidence: number;
  meetings: number;
  minutes_missing: number;
  kinds: { label: string; minutes: number }[];
  rows: { date: string; title: string; who: string; category: string; place: string; minutes: number; stage: string; evidence: boolean; reason: string | null }[];
}

export interface ClosedSemester {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  note: string | null;
  closed_at: string;
  closed_by: string | null;
  reopened_at: string | null;
  reopen_reason: string | null;
}

export const TARGET_MINUTES = 600;
export const attendanceOf = (p: { present: number; expected: number }) => (p.expected ? Math.round((p.present / p.expected) * 100) : null);
/** Both of the programme's minimums: 10 hours and 60% attendance. */
export const reached = (p: SemesterFigures["people"][number]) => p.claimed >= TARGET_MINUTES && (attendanceOf(p) ?? 0) >= 60;

/** What is still loose before a semester closes. Closing is allowed regardless: the chair decides. */
export function looseEnds(f: Pick<SemesterFigures, "unsent_logs" | "logs" | "logs_with_evidence" | "minutes_missing" | "sent">): { label: string; href: string }[] {
  const out: { label: string; href: string }[] = [];
  const bare = f.logs - f.logs_with_evidence;
  if (f.unsent_logs) out.push({ label: `${plural(f.unsent_logs, "log")} not yet sent to IOU`, href: "/admin/activities" });
  if (bare > 0) out.push({ label: `${plural(bare, "log")} without evidence`, href: "/admin/activities?show=missing" });
  if (f.minutes_missing) out.push({ label: `${plural(f.minutes_missing, "meeting")} without published minutes`, href: "/admin/meetings" });
  if (f.sent) out.push({ label: `${hours(f.sent)} hours still with IOU`, href: "/admin/activities?show=sent" });
  return out;
}

/** Where a committee is in its semester, on a given day. */
export function semesterStage(c: { semester_start: string; semester_end: string }, closed: Pick<ClosedSemester, "starts_on" | "ends_on" | "reopened_at">[], today: string): "upcoming" | "running" | "over" | "closed" {
  if (closed.some((s) => !s.reopened_at && s.starts_on <= c.semester_end && s.ends_on >= c.semester_start)) return "closed";
  if (today < c.semester_start) return "upcoming";
  return today > c.semester_end ? "over" : "running";
}

/** The day after the last one, and about five months: a starting point the chair can change. */
export function nextSemester(end: string): { from: string; to: string } {
  const day = (n: number) => new Date(Date.parse(`${end}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return { from: day(1), to: day(150) };
}
