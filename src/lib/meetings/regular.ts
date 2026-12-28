import type { AgendaItem } from "@/lib/meeting-minutes";
import { localInputToUtc } from "./time";

/** A committee's regular meeting: which days it falls on, and what is on the agenda. */
export type Every = "monthly" | "fortnightly" | "weekly";
export interface MeetingPattern {
  every: Every;
  by_date: boolean;
  /** 1 to 4, or -1 for the last. */
  nth: number | null;
  /** 0 is Sunday. */
  weekday: number | null;
  month_day: number | null;
  starts_on: string;
}
export interface MeetingPlan extends MeetingPattern {
  committee_id: string;
  start_time: string;
  duration_minutes: number;
  timezone: string;
  title: string;
  provider: "in_person" | "link";
  location: string | null;
  join_url: string | null;
  chair_id: string | null;
  secretary_id: string | null;
  agenda: string[];
  topics: Record<string, string>;
  updated_by: string;
}
export const PLAN_COLUMNS =
  "committee_id, every, by_date, nth, weekday, month_day, starts_on, start_time, duration_minutes, timezone, title, provider, location, join_url, chair_id, secretary_id, agenda, topics, updated_by";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const NTH = [
  { value: 1, label: "First" },
  { value: 2, label: "Second" },
  { value: 3, label: "Third" },
  { value: 4, label: "Fourth" },
  { value: -1, label: "Last" },
] as const;

/** The usual order of business, used when a meeting has no agenda of its own. */
export const STANDARD_AGENDA = [
  "Opening and attendance",
  "Last meeting's minutes, and what was done since",
  "Reports from each role",
  "Outreach, events and Awareness Month",
  "Finance",
  "Students' issues",
  "Any other business",
  "Next meeting",
];

const DAY = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function monthlyDay(p: MeetingPattern, y: number, m: number): string {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  if (p.by_date) return dayOf(Date.UTC(y, m, Math.min(p.month_day ?? 1, last)));
  const want = p.weekday ?? 6;
  if (p.nth === -1) {
    const back = (new Date(Date.UTC(y, m, last)).getUTCDay() - want + 7) % 7;
    return dayOf(Date.UTC(y, m, last - back));
  }
  const ahead = (want - new Date(Date.UTC(y, m, 1)).getUTCDay() + 7) % 7;
  return dayOf(Date.UTC(y, m, 1 + ahead + 7 * ((p.nth ?? 1) - 1)));
}

/** The next `count` days the pattern falls on, from `from` onwards (and never before it starts). */
export function nextDays(p: MeetingPattern, from: string, count: number): string[] {
  const start = from > p.starts_on ? from : p.starts_on;
  const out: string[] = [];
  if (p.every === "monthly") {
    const first = new Date(utc(start));
    for (let i = 0; out.length < count; i++) {
      const day = monthlyDay(p, first.getUTCFullYear(), first.getUTCMonth() + i);
      if (day >= start) out.push(day);
    }
    return out;
  }
  const step = p.every === "weekly" ? 7 : 14;
  // Counted from the first such weekday on or after the start, so "every two weeks" never drifts.
  const anchor = utc(p.starts_on) + (((p.weekday ?? 6) - new Date(utc(p.starts_on)).getUTCDay() + 7) % 7) * DAY;
  const skipped = Math.max(0, Math.ceil((utc(start) - anchor) / DAY / step));
  for (let i = 0; i < count; i++) out.push(dayOf(anchor + (skipped + i) * step * DAY));
  return out;
}

export interface Slot {
  day: string;
  start: string;
  end: string;
}
/** The next meetings as exact times, leaving out any that have already begun. */
export function nextSlots(p: MeetingPlan, count: number, now = new Date()): Slot[] {
  const from = dayOf(now.getTime() - DAY);
  return nextDays(p, from, count + 3)
    .map((day) => {
      const start = localInputToUtc(`${day}T${p.start_time.slice(0, 5)}`, p.timezone)!;
      return { day, start, end: new Date(Date.parse(start) + p.duration_minutes * 60_000).toISOString() };
    })
    .filter((s) => Date.parse(s.start) > now.getTime())
    .slice(0, count);
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
/** "The second Saturday of every month at 18:30" */
export function patternText(p: MeetingPattern & { start_time: string }): string {
  const day = WEEKDAYS[p.weekday ?? 6];
  const when =
    p.every === "weekly" ? `Every ${day}` : p.every === "fortnightly" ? `Every second week on ${day}` : p.by_date ? `The ${ordinal(p.month_day ?? 1)} of every month` : `The ${NTH.find((n) => n.value === p.nth)?.label.toLowerCase()} ${day} of every month`;
  return `${when} at ${p.start_time.slice(0, 5)}`;
}

/** The agenda for one date: the usual items, with that month's subject before "Any other business". */
export function agendaFor(p: Pick<MeetingPlan, "agenda" | "topics">, day: string): AgendaItem[] {
  const items = p.agenda.length ? [...p.agenda] : [...STANDARD_AGENDA];
  const topic = p.topics?.[day.slice(0, 7)]?.trim();
  if (topic) {
    const at = items.findIndex((i) => /any other business|^aob$/i.test(i));
    items.splice(at < 0 ? items.length : at, 0, topic);
  }
  return items.map((t, i) => ({ order: i + 1, topic: t }));
}
