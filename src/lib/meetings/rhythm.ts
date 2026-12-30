import { daysTo, plural, shortDate } from "@/lib/dates";

export interface RhythmRow {
  committee_id: string;
  name: string;
  slug: string | null;
  country: string | null;
  members: number;
  has_plan: boolean;
  last_held_at: string | null;
  next_at: string | null;
  held_this_month: number;
  not_held: number;
  to_confirm: number;
  minutes_owed: number;
  owed_since: string | null;
}
export type RhythmKey = "behind" | "waiting" | "on_track";

/** Is a committee meeting every month and writing it down? In words, from what is on record. */
export function rhythmOf(r: RhythmRow, now = new Date()): { key: RhythmKey; label: string; tone: "neg" | "warn" | "pos"; reasons: string[] } {
  const reasons: string[] = [];
  const age = r.last_held_at ? -daysTo(r.last_held_at, now) : null;
  const owed = r.owed_since ? -daysTo(r.owed_since, now) : 0;
  const missed = age === null || age > 35;
  if (!r.has_plan) reasons.push("No regular day set");
  if (age === null) reasons.push("No meeting held yet");
  else if (missed) reasons.push(`Last met ${shortDate(r.last_held_at!)}`);
  if (Number(r.to_confirm)) reasons.push(`${plural(Number(r.to_confirm), "meeting")} not confirmed`);
  if (Number(r.minutes_owed)) reasons.push(`${plural(Number(r.minutes_owed), "meeting")} without signed-off minutes`);
  if ((missed && !r.next_at) || owed > 14) return { key: "behind", label: "Meetings behind", tone: "neg", reasons };
  return reasons.length ? { key: "waiting", label: "Something waiting", tone: "warn", reasons } : { key: "on_track", label: "On track", tone: "pos", reasons };
}
