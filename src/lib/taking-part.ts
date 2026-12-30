import { daysTo, plural, shortDate } from "@/lib/dates";

/**
 * Who is taking part, slipping or has fallen away. The database decides which
 * (member_standing in 20270110090000_taking_part.sql); this says it in words.
 * There is no score: the reasons are the whole story.
 */
export type PartKey = "taking_part" | "slipping" | "fallen" | "away" | "new" | "unknown";

export interface PartRow {
  status: PartKey;
  missed_in_a_row: number;
  meetings_counted: number;
  meetings_came: number;
  last_came_on: string | null;
  last_service_on: string | null;
  away_until: string | null;
  away_reason?: string | null;
}
export interface PersonPart extends PartRow {
  profile_id: string;
  full_name: string;
  contacted_at: string | null;
  contacted_by: string | null;
  contact_note: string | null;
}
export interface PartCounts {
  committee_id: string;
  taking_part: number;
  slipping: number;
  fallen: number;
  away: number;
  not_judged: number;
}

export const PARTS: Record<PartKey, { label: string; tone: "pos" | "warn" | "neg" | "neutral" | "brand" }> = {
  taking_part: { label: "Taking part", tone: "pos" },
  slipping: { label: "Slipping", tone: "warn" },
  fallen: { label: "Fallen away", tone: "neg" },
  away: { label: "Away", tone: "neutral" },
  new: { label: "New", tone: "brand" },
  unknown: { label: "Too early to say", tone: "neutral" },
};

export const PART_RULES = [
  { label: "Slipping", text: "Missed the last 2 meetings, or came to fewer than 60% this semester once 3 have counted." },
  { label: "Fallen away", text: "Missed the last 3 meetings, and no service for more than 45 days." },
  { label: "Never counted", text: "Absences that were excused, meetings missed while away, and anyone's first 30 days." },
] as const;

/** A call is remembered for two weeks. After that, someone still missing is worth another. */
export const CALL_LASTS_DAYS = 14;

export const isFalling = (p: { status: PartKey }) => p.status === "slipping" || p.status === "fallen";
export const recentlyCalled = (p: { contacted_at: string | null }, now = new Date()) => Boolean(p.contacted_at && now.getTime() - new Date(p.contacted_at).getTime() < CALL_LASTS_DAYS * 86_400_000);
export const needsCall = (p: { status: PartKey; contacted_at: string | null }, now = new Date()) => isFalling(p) && !recentlyCalled(p, now);

/** Why, in words anyone can check against the register. */
export function partReasons(p: PartRow, now = new Date()): string[] {
  if (p.status === "away") return [`Away until ${shortDate(p.away_until!)}`];
  if (p.status === "new") return ["Joined in the last 30 days"];
  if (p.status === "unknown") return ["No meetings or recent service to go on yet"];
  const out: string[] = [];
  if (p.missed_in_a_row >= 2) out.push(`Missed the last ${p.missed_in_a_row} meetings`);
  if (p.meetings_counted >= 3 && p.meetings_came * 100 < p.meetings_counted * 60) out.push(`Came to ${p.meetings_came} of ${p.meetings_counted} this semester`);
  if (p.status === "fallen") out.push(p.last_service_on ? `No service for ${-daysTo(p.last_service_on, now)} days` : "No service logged");
  if (!out.length) out.push(p.last_came_on ? `Last came on ${shortDate(p.last_came_on)}` : `Last service on ${shortDate(p.last_service_on!)}`);
  return out;
}

const ORDER: Record<PartKey, number> = { fallen: 0, slipping: 1, away: 2, unknown: 3, new: 4, taking_part: 5 };
/** Those furthest gone first, and among them those nobody has called. */
export const byDistance = (a: PersonPart, b: PersonPart) =>
  Number(needsCall(b)) - Number(needsCall(a)) || ORDER[a.status] - ORDER[b.status] || b.missed_in_a_row - a.missed_in_a_row || a.full_name.localeCompare(b.full_name);

/** "2 slipping, 1 fallen away". Null when nobody is. */
export function fallingText(c: Pick<PartCounts, "slipping" | "fallen"> | undefined): string | null {
  if (!c) return null;
  return [c.fallen && `${c.fallen} fallen away`, c.slipping && `${c.slipping} slipping`].filter(Boolean).join(", ") || null;
}

/** What the member themselves reads. Kind, and never a telling off. */
export function kindWords(p: PartRow): { title: string; text: string } {
  if (p.status === "away") return { title: `You're away until ${shortDate(p.away_until!)}`, text: "Meetings you miss until then don't count against you." };
  if (p.status === "new") return { title: "Welcome", text: "Nothing is counted in your first 30 days. Come along and get to know everyone." };
  if (p.status === "unknown") return { title: "Nothing to show yet", text: "This fills in after your first meeting or your first logged activity." };
  if (p.status === "taking_part") return { title: "You're taking part", text: "Thank you. The committee works because people turn up." };
  if (p.missed_in_a_row >= 2) return { title: "We've missed you", text: `You weren't at the last ${plural(p.missed_in_a_row, "meeting")}. If something is in the way, say you're away or ask for help below.` };
  return { title: "We'd love to see you more", text: "You've been to fewer than 60% of this semester's meetings. The next one is a good place to start." };
}
