import { NextResponse } from "next/server";
import { notify } from "@/lib/notify";
import { formatMeetingTime } from "@/lib/meetings/time";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily meeting reminders (06:00 UTC). Every scheduled meeting that starts in the
 * next 36 hours is announced once to everyone invited who hasn't said no.
 * Drafts, cancelled and already-open meetings are skipped.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.SCOS_CRON_SECRET) {
    return NextResponse.json({ message: "Set CRON_SECRET to run reminders." }, { status: 503 });
  }
  if (!cronAuthorized(request)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });

  const supabase = createAdminClient();
  const now = Date.now();
  const { data: meetings, error } = await supabase
    .from("meetings")
    .select("id, committee_id, title, scheduled_at, ends_at, timezone, provider, location")
    .eq("status", "scheduled")
    .is("reminder_sent_at", null)
    .gte("scheduled_at", new Date(now).toISOString())
    .lt("scheduled_at", new Date(now + 36 * 3_600_000).toISOString());
  if (error) return NextResponse.json({ message: "Meetings unavailable." }, { status: 500 });

  let sent = 0;
  for (const m of meetings ?? []) {
    // Claim the meeting first so a retried run can't remind twice.
    const { data: claimed } = await supabase
      .from("meetings")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("id", m.id)
      .is("reminder_sent_at", null)
      .select("id");
    if (!claimed?.length) continue;
    const { data: people } = await supabase
      .from("meeting_participants")
      .select("profile_id")
      .eq("meeting_id", m.id)
      .neq("rsvp", "declined");
    const when = formatMeetingTime(m.scheduled_at, m.ends_at, m.timezone);
    const where = m.provider === "link" ? "Online: the link is on the meeting page." : m.location ? `At ${m.location}.` : "";
    for (const p of people ?? []) {
      if (!p.profile_id) continue;
      const result = await notify(supabase, {
        kind: "meeting.reminder",
        committeeId: m.committee_id,
        memberId: p.profile_id,
        meetingId: m.id,
        title: m.title,
        when,
        where,
      });
      if (result.ok) sent += 1;
    }
  }
  return NextResponse.json({ ok: true, meetings: meetings?.length ?? 0, sent });
}
