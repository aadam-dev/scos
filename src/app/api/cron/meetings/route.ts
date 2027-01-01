import { NextResponse } from "next/server";
import { notify } from "@/lib/notify";
import { formatMeetingTime } from "@/lib/meetings/time";
import { PLAN_COLUMNS, type MeetingPlan } from "@/lib/meetings/regular";
import { syncPlan } from "@/lib/meetings/sync-plan";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily (06:00 UTC). Puts each committee's regular meetings in the calendar, then
 * sends reminders for meetings and events. Every scheduled meeting that starts in the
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

  // Regular meetings first, so one made today can still be announced today.
  const { data: plans } = await supabase.from("committee_meeting_plans").select(`${PLAN_COLUMNS}, committees!inner(is_active)`).eq("committees.is_active", true);
  let made = 0;
  let failed = 0;
  for (const plan of (plans ?? []) as unknown as MeetingPlan[]) {
    try {
      made += (await syncPlan(supabase, plan)).made;
    } catch (e) {
      failed += 1;
      console.error("[regular meetings]", plan.committee_id, e instanceof Error ? e.message : e);
    }
  }

  const { data: meetings, error } = await supabase
    .from("meetings")
    .select("id, committee_id, title, scheduled_at, ends_at, timezone, provider, location")
    .eq("status", "scheduled")
    .is("reminder_sent_at", null)
    .gte("scheduled_at", new Date(now).toISOString())
    .lt("scheduled_at", new Date(now + 36 * 3_600_000).toISOString());
  if (error) return NextResponse.json({ message: "Meetings unavailable." }, { status: 500 });

  let sent = 0;
  const { data: practice } = await supabase.from("committees").select("id").eq("is_sandbox", true);
  const practiceIds = new Set((practice ?? []).map((c) => c.id));
  for (const m of (meetings ?? []).filter((meeting) => !practiceIds.has(meeting.committee_id))) {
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

  // Events: the same reminder, to everyone who said they are going.
  const { data: events } = await supabase
    .from("events")
    .select("id, committee_id, title, starts_at, ends_at, timezone, location, join_url")
    .eq("published", true)
    .eq("status", "scheduled")
    .is("reminder_sent_at", null)
    .gte("starts_at", new Date(now).toISOString())
    .lt("starts_at", new Date(now + 36 * 3_600_000).toISOString());
  let going = 0;
  for (const e of events ?? []) {
    const { data: claimed } = await supabase.from("events").update({ reminder_sent_at: new Date().toISOString() }).eq("id", e.id).is("reminder_sent_at", null).select("id");
    if (!claimed?.length) continue;
    const { data: people } = await supabase.from("event_rsvps").select("profile_id").eq("event_id", e.id).eq("status", "going");
    const when = formatMeetingTime(e.starts_at, e.ends_at, e.timezone);
    const where = e.join_url ? "Online: the link is on the event page." : e.location ? `At ${e.location}.` : "";
    for (const p of people ?? []) if (p.profile_id && (await notify(supabase, { kind: "event.reminder", committeeId: e.committee_id, memberId: p.profile_id, title: e.title, when, where })).ok) going += 1;
  }
  return NextResponse.json({ ok: failed === 0, made, failed, meetings: meetings?.length ?? 0, sent, events: events?.length ?? 0, going }, { status: failed ? 500 : 200 });
}
