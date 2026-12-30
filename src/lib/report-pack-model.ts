import { hours, plural } from "@/lib/dates";
import { fallingText, type PartCounts } from "@/lib/taking-part";
import { byNeed, pct, standingOf, type Standing, type StandingRow } from "@/lib/standing";

/**
 * The semester report pack, worked out once and shown three ways: on screen, as
 * a PDF and as a spreadsheet. Pure, so the same figures can be tested without a
 * database. Hours are always "claimed": IOU decides on them, not SCOS.
 */
export interface PackCommittee extends StandingRow {
  minutes_sent: number;
  minutes_reviewed: number;
}
export interface PackMonth {
  month: string;
  minutes_claimed: number;
  logs: number;
  meetings_held: number;
  attendance_present: number;
  attendance_expected: number;
}
export interface PackKind {
  category: string | null;
  logs: number;
  minutes_claimed: number;
}
export interface PackFigures {
  committees: PackCommittee[];
  months: PackMonth[];
  kinds: PackKind[];
}

export interface PackAwarenessRow {
  committeeId: string;
  committee: string;
  stage: string;
  stageKey: string;
  late: boolean;
  submittedAt: string | null;
  /** Null until the report has reached the officers. */
  activities: number | null;
  reach: number | null;
  people: number | null;
}
export interface PackAwareness {
  title: string;
  deadline: string | null;
  rows: PackAwarenessRow[];
}

export interface Period {
  from: string;
  to: string;
}

const DAY = 86_400_000;
export const MAX_DAYS = 400;
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** The semester most committees are in. */
export function commonSemester(rows: { semester_start: string; semester_end: string }[], today: string): Period {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(`${r.semester_start} ${r.semester_end}`, (seen.get(`${r.semester_start} ${r.semester_end}`) ?? 0) + 1);
  const top = [...seen].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  if (top) {
    const [from, to] = top[0].split(" ") as [string, string];
    return { from, to };
  }
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

/** The period asked for, or the semester. A period that makes no sense says why. */
export function readPeriod(params: Record<string, string | string[] | undefined>, semester: Period): Period & { problem: string | null } {
  const { from, to } = params;
  if (!from && !to) return { ...semester, problem: null };
  if (!isDay(from) || !isDay(to)) return { ...semester, problem: "Choose both a first and a last day." };
  if (to < from) return { ...semester, problem: "The last day comes before the first." };
  if ((Date.parse(to) - Date.parse(from)) / DAY > MAX_DAYS) return { ...semester, problem: "Choose a period of up to 400 days." };
  return { from, to, problem: null };
}

const day = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${v.slice(0, 10)}T12:00:00Z`));
export const periodText = (p: Period) => `${day(p.from)} to ${day(p.to)}`;
export const shortName = (n: string) => n.replace(/ Student Committee$/, "");

export interface ReportPack {
  /** Members slipping and fallen away today, by committee. Null for a period that is over: it can only be known now. */
  falling: { byCommittee: Map<string, PartCounts>; slipping: number; fallen: number } | null;
  period: Period;
  /** The period has not ended, so the figures will still move. */
  running: boolean;
  today: string;
  committees: { row: PackCommittee; standing: Standing }[];
  /** Active on the map, but with no members or records in the period. */
  silent: string[];
  months: PackMonth[];
  kinds: { label: string; logs: number; minutes: number; share: number }[];
  totals: PackCommittee;
  attendance: number | null;
  evidence: number | null;
  counts: { well: number; watch: number; quiet: number };
  awareness: PackAwareness[];
  headlines: string[];
}

const SUMS = ["members", "members_on_track", "minutes_claimed", "minutes_sent", "minutes_reviewed", "logs", "logs_with_evidence", "attendance_present", "attendance_expected", "meetings_held"] as const;

export function buildPack({ figures, awareness, period, today, parts }: { parts?: Map<string, PartCounts>; figures: PackFigures; awareness: PackAwareness[]; period: Period; today: string }): ReportPack {
  const running = period.to >= today;
  // A finished semester is judged as it stood on its last day, not by how long ago that was.
  const judgedOn = new Date(`${running ? today : period.to}T12:00:00Z`);
  const all = figures.committees.map((row) => ({ row, standing: standingOf(row, judgedOn) }));
  // With no meeting and no log anywhere, the period predates SCOS: calling everyone "quiet" would be wrong.
  const anything = figures.committees.some((c) => c.logs || c.meetings_held);
  const taking = (c: (typeof all)[number]) => anything && c.standing.key !== "not_started";
  const committees = all.filter(taking).sort(byNeed) as ReportPack["committees"];

  const totals = { committee_id: "", name: "All committees", slug: null, city: null, country: null, last_meeting_on: null, last_activity_on: null } as unknown as PackCommittee;
  for (const k of SUMS) totals[k] = committees.reduce((n, c) => n + Number(c.row[k]), 0);

  const count = (key: string) => committees.filter((c) => c.standing.key === key).length;
  const counts = { well: count("well"), watch: count("watch"), quiet: count("quiet") };
  const attendance = pct(totals.attendance_present, totals.attendance_expected);
  const evidence = pct(totals.logs_with_evidence, totals.logs);
  const kindMinutes = figures.kinds.reduce((n, k) => n + Number(k.minutes_claimed), 0);

  const headlines: string[] = [];
  if (committees.length) {
    headlines.push(`${plural(totals.members, "member")} in ${plural(committees.length, "committee")} claimed ${hours(totals.minutes_claimed)} hours of service${running ? " so far" : ""}, in ${plural(totals.logs, "log")}.`);
    if (totals.minutes_sent) {
      const waiting = totals.minutes_sent - totals.minutes_reviewed;
      headlines.push(`IOU has reviewed ${hours(totals.minutes_reviewed)} of those hours${waiting ? ` and has another ${hours(waiting)} to look at` : ""}.`);
    }
    if (attendance !== null) headlines.push(`Attendance was ${attendance}% over ${plural(totals.meetings_held, "meeting")}, against the 60% members need.`);
    const parts = [counts.well && `${counts.well} going well`, counts.watch && `${counts.watch} needing a word`, counts.quiet && `${counts.quiet} gone quiet`].filter(Boolean) as string[];
    headlines.push(`Of the ${plural(committees.length, "committee")}: ${parts.join(", ")}.`);
  }
  const of = (k: "slipping" | "fallen") => committees.reduce((n, c) => n + (parts?.get(c.row.committee_id)?.[k] ?? 0), 0);
  const falling = running && parts ? { byCommittee: parts, slipping: of("slipping"), fallen: of("fallen") } : null;
  if (falling && committees.length) headlines.push(`Members to look after today: ${fallingText(falling) ?? "nobody is falling away"}.`);
  for (const a of awareness) {
    const accepted = a.rows.filter((r) => r.stageKey === "accepted").length;
    const deciding = a.rows.filter((r) => r.stageKey === "submitted").length;
    if (a.rows.length) headlines.push(`${a.title}: ${accepted} of ${plural(a.rows.length, "report")} accepted${deciding ? `, ${deciding} waiting for a decision` : ""}.`);
  }

  return {
    falling,
    period,
    running,
    today,
    committees,
    silent: all.filter((c) => !taking(c)).map((c) => shortName(c.row.name)),
    months: figures.months.filter((m) => m.month <= today),
    kinds: figures.kinds.map((k) => ({ label: k.category?.trim() || "Not said", logs: Number(k.logs), minutes: Number(k.minutes_claimed), share: pct(Number(k.minutes_claimed), kindMinutes) ?? 0 })),
    totals,
    attendance,
    evidence,
    counts,
    awareness,
    headlines,
  };
}

/** How each figure is counted, printed in every copy so nobody has to ask. */
export const PACK_NOTES = [
  "Hours are the hours members claimed. SCOS records them; final approval is completed by IOU.",
  "\"Sent to IOU\" counts hours in logs already sent, including those reviewed. \"Reviewed\" counts hours in logs IOU has reviewed.",
  "Members are people who are active today, so someone who has left since is not in the member count. Their hours still are.",
  "\"Reached the minimum\" means at least 10 hours claimed and 60% attendance within the period.",
  "\"Slipping\" is missing the last 2 meetings, or coming to fewer than 60% once 3 have counted. \"Fallen away\" is missing the last 3, with no service for more than 45 days. Both are as they stood on the day the report was made.",
  "Attendance leaves out members who were excused. Only meetings that were held and closed count as meetings held.",
  "\"Evidence\" is the share of logs with a photo or document attached.",
  "Reach in Awareness Month is each committee's own estimate, and only from reports that have reached the officers.",
] as const;
