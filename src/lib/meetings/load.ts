import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgendaItem } from "@/lib/meeting-minutes";
import { asCategory, type MeetingCategory } from "./categories";
import { asStatus, type MeetingStatus, type Rsvp } from "./lifecycle";

export type MeetingRow = {
  id: string;
  committee_id: string;
  title: string;
  description: string | null;
  category: MeetingCategory;
  status: MeetingStatus;
  scheduled_at: string;
  ends_at: string | null;
  timezone: string;
  provider: "in_person" | "link" | "livekit" | "zoom";
  location: string | null;
  join_url: string | null;
  visibility: "committee" | "participants";
  chair_id: string | null;
  secretary_id: string | null;
  series_id: string | null;
  cancelled_reason: string | null;
  opened_at: string | null;
  closed_at: string | null;
  agenda_items: AgendaItem[];
  attendance_mode: "button" | "code";
  session_expires_at: string | null;
  plan_date: string | null;
  did_not_happen: boolean;
};

export const MEETING_COLUMNS =
  "id, committee_id, title, description, category, status, scheduled_at, ends_at, timezone, provider, location, join_url, visibility, chair_id, secretary_id, series_id, cancelled_reason, opened_at, closed_at, agenda_items, attendance_mode, session_expires_at, plan_date, did_not_happen";

export function toMeeting(row: Record<string, unknown>): MeetingRow {
  return {
    ...(row as unknown as MeetingRow),
    category: asCategory(row.category),
    status: asStatus(row.status),
    timezone: (row.timezone as string) || "Africa/Accra",
    agenda_items: Array.isArray(row.agenda_items) ? (row.agenda_items as AgendaItem[]) : [],
  };
}

export type ParticipantRow = { meeting_id: string; profile_id: string; role: string; rsvp: Rsvp; rsvp_note: string | null; responded_at: string | null };

/** Meetings in a window, plus the viewer's own invitations. */
export async function loadMeetings(supabase: SupabaseClient, opts: { from?: string; to?: string; limit?: number; order?: "asc" | "desc" } = {}) {
  let q = supabase.from("meetings").select(MEETING_COLUMNS).order("scheduled_at", { ascending: opts.order !== "desc" });
  if (opts.from) q = q.gte("scheduled_at", opts.from);
  if (opts.to) q = q.lt("scheduled_at", opts.to);
  const { data } = await q.limit(opts.limit ?? 200);
  return (data ?? []).map((r) => toMeeting(r as Record<string, unknown>));
}

export async function myInvitations(supabase: SupabaseClient, profileId: string, meetingIds: string[]) {
  if (!meetingIds.length) return new Map<string, ParticipantRow>();
  const { data } = await supabase
    .from("meeting_participants")
    .select("meeting_id, profile_id, role, rsvp, rsvp_note, responded_at")
    .eq("profile_id", profileId)
    .in("meeting_id", meetingIds);
  return new Map((data ?? []).map((p) => [p.meeting_id as string, p as ParticipantRow]));
}
