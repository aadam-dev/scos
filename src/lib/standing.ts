import { daysTo, plural } from "@/lib/dates";

/**
 * How a committee is doing, from rules anybody can check. No hidden score: each
 * rule that is missed is said in words, and the status is only how many were.
 */
export interface StandingRow {
  committee_id: string;
  name: string;
  slug: string | null;
  city: string | null;
  country: string | null;
  members: number;
  members_on_track: number;
  minutes_claimed: number;
  logs: number;
  logs_with_evidence: number;
  attendance_present: number;
  attendance_expected: number;
  meetings_held: number;
  last_meeting_on: string | null;
  last_activity_on: string | null;
}

export type StandingKey = "well" | "watch" | "quiet" | "not_started";
export interface Standing {
  key: StandingKey;
  label: string;
  tone: "pos" | "warn" | "neg" | "neutral";
  reasons: string[];
}

export const STANDING_RULES = [
  "A meeting in the last 35 days",
  "Service logged in the last 30 days",
  "Attendance of 60% or more",
  "Evidence on at least 80% of logs",
  "At least half of members on course for 10 hours",
] as const;

export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

export function standingOf(row: StandingRow, now = new Date()): Standing {
  if (!row.members && !row.logs && !row.meetings_held) return { key: "not_started", label: "Not started", tone: "neutral", reasons: ["No members or records yet"] };

  const reasons: string[] = [];
  const meetingAge = row.last_meeting_on ? -daysTo(row.last_meeting_on, now) : null;
  const activityAge = row.last_activity_on ? -daysTo(row.last_activity_on, now) : null;
  const attendance = pct(row.attendance_present, row.attendance_expected);
  const evidence = pct(row.logs_with_evidence, row.logs);
  const onTrack = pct(row.members_on_track, row.members);

  if (meetingAge === null) reasons.push("No meeting this semester");
  else if (meetingAge > 35) reasons.push(`No meeting for ${meetingAge} days`);
  if (activityAge === null) reasons.push("No service logged this semester");
  else if (activityAge > 30) reasons.push(`No service logged for ${activityAge} days`);
  if (attendance !== null && attendance < 60) reasons.push(`Attendance ${attendance}%`);
  if (evidence !== null && evidence < 80) reasons.push(`Evidence on ${evidence}% of logs`);
  if (onTrack !== null && onTrack < 50) reasons.push(`${row.members_on_track} of ${plural(row.members, "member")} on course`);

  const silent = (meetingAge === null || meetingAge > 45) && (activityAge === null || activityAge > 45);
  if (silent) return { key: "quiet", label: "Gone quiet", tone: "neg", reasons };
  if (reasons.length >= 2) return { key: "watch", label: "Needs a word", tone: "warn", reasons };
  return { key: "well", label: "Going well", tone: "pos", reasons };
}

const ORDER: Record<StandingKey, number> = { quiet: 0, watch: 1, well: 2, not_started: 3 };
/** Those who need help first, then the busiest. */
export function byNeed(a: { standing: Standing; row: StandingRow }, b: { standing: Standing; row: StandingRow }) {
  return ORDER[a.standing.key] - ORDER[b.standing.key] || b.row.minutes_claimed - a.row.minutes_claimed || a.row.name.localeCompare(b.row.name);
}
