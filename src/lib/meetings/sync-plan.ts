import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyAll, type NotifyEvent } from "@/lib/notify";
import { agendaFor, nextSlots, type MeetingPlan, type Slot } from "./regular";
import { formatMeetingTime } from "./time";

/** Meetings go in the calendar, and invitations go out, this far ahead. */
export const HORIZON_DAYS = 35;

type Existing = { id: string; status: string; scheduled_at: string; plan_date: string; provider: string; location: string | null; join_url: string | null; agenda_items: unknown };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const timing = (p: MeetingPlan) => [p.every, p.by_date, p.nth, p.weekday, p.month_day, p.starts_on, p.start_time.slice(0, 5), p.duration_minutes, p.timezone];

/**
 * Bring the calendar in line with a committee's schedule. Safe to run as often as you like: each date is made
 * once, and a date the committee cancelled is not made again. `before` is the schedule as it was, when somebody
 * has just changed it: only then are meetings already in the calendar moved. Runs with the service key, so
 * whoever calls it has already been checked.
 */
export async function syncPlan(admin: SupabaseClient, plan: MeetingPlan, opts: { before?: MeetingPlan | null; actorId?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const horizon = now.getTime() + HORIZON_DAYS * 86_400_000;
  const upcoming = nextSlots(plan, 6, now);
  // Always the next one, however far off, then everything inside the window.
  const slots = upcoming.filter((s, i) => i === 0 || Date.parse(s.start) <= horizon);

  const [{ data: rows, error }, { data: people }] = await Promise.all([
    admin.from("meetings").select("id, status, scheduled_at, plan_date, provider, location, join_url, agenda_items").eq("committee_id", plan.committee_id).not("plan_date", "is", null).gte("plan_date", new Date(now.getTime() - 62 * 86_400_000).toISOString().slice(0, 10)),
    admin.from("profiles").select("id, platform_role").eq("committee_id", plan.committee_id).eq("membership_status", "active"),
  ]);
  if (error) throw new Error(error.message);
  const existing = (rows ?? []) as Existing[];
  const members = (people ?? []).filter((p) => p.platform_role !== "officer").map((p) => p.id as string);
  const memberSet = new Set(members);
  const events: NotifyEvent[] = [];
  const done = { made: 0, moved: 0, dropped: 0 };

  const place = {
    timezone: plan.timezone,
    provider: plan.provider,
    location: plan.provider === "in_person" ? plan.location : (plan.location ?? "Online"),
    join_url: plan.provider === "link" ? plan.join_url : null,
    chair_id: plan.chair_id && memberSet.has(plan.chair_id) ? plan.chair_id : null,
    secretary_id: plan.secretary_id && memberSet.has(plan.secretary_id) ? plan.secretary_id : null,
  };
  let left: Slot[] = slots;

  const open = existing.filter((m) => m.status === "scheduled" && Date.parse(m.scheduled_at) > now.getTime()).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  if (opts.before && !same(timing(opts.before), timing(plan))) {
    // A month that has had its meeting doesn't get a second one because the day changed.
    const had = new Set(existing.filter((m) => !open.includes(m) && m.status !== "cancelled").map((m) => m.plan_date.slice(0, 7)));
    const wanted = plan.every === "monthly" ? upcoming.filter((s) => !had.has(s.day.slice(0, 7))) : upcoming;
    const target = wanted.filter((s, i) => i === 0 || i < open.length || Date.parse(s.start) <= horizon).slice(0, Math.max(open.length, slots.length, 1));
    // Let go of every date first, so two meetings can swap places.
    if (open.length) await admin.from("meetings").update({ plan_date: null }).in("id", open.map((m) => m.id));
    // A date someone cancelled by hand, and has now chosen again, is free to use.
    const cancelled = existing.filter((m) => m.status === "cancelled" && target.some((s) => s.day === m.plan_date));
    if (cancelled.length) await admin.from("meetings").update({ plan_date: null }).in("id", cancelled.map((m) => m.id));

    for (const [i, m] of open.entries()) {
      const slot = target[i];
      if (!slot) {
        await admin.from("meetings").update({ status: "cancelled", cancelled_reason: "The regular meeting day changed." }).eq("id", m.id);
        done.dropped += 1;
        continue;
      }
      // An agenda somebody has worked on by hand is left as it is.
      const untouched = same(m.agenda_items, agendaFor(opts.before, m.plan_date));
      const changed = Date.parse(m.scheduled_at) !== Date.parse(slot.start) || m.provider !== place.provider || m.location !== place.location || m.join_url !== place.join_url;
      const { error: moveError } = await admin.from("meetings").update({ ...place, title: plan.title, scheduled_at: slot.start, ends_at: slot.end, plan_date: slot.day, ...(changed ? { reminder_sent_at: null } : {}), ...(untouched ? { agenda_items: agendaFor(plan, slot.day) } : {}) }).eq("id", m.id);
      if (moveError) throw new Error(moveError.message);
      if (!changed) continue;
      done.moved += 1;
      await admin.from("meeting_participants").update({ rsvp: "pending", responded_at: null }).eq("meeting_id", m.id).neq("profile_id", opts.actorId ?? plan.updated_by);
      const detail = `Now ${formatMeetingTime(slot.start, slot.end, plan.timezone)}, ${plan.provider === "link" ? "online" : `at ${plan.location}`}. Please answer again.`;
      for (const memberId of members) if (memberId !== opts.actorId) events.push({ kind: "meeting.changed", committeeId: plan.committee_id, memberId, meetingId: m.id, title: plan.title, change: "rescheduled", detail });
    }
    left = target.slice(open.length);
  } else {
    // Same days as before: a meeting keeps its own time, even one that was moved by hand. Only the details follow.
    if (opts.before) {
      for (const m of open) {
        const untouched = same(m.agenda_items, agendaFor(opts.before, m.plan_date));
        const { error: detailError } = await admin.from("meetings").update({ ...place, title: plan.title, ...(untouched ? { agenda_items: agendaFor(plan, m.plan_date) } : {}) }).eq("id", m.id);
        if (detailError) throw new Error(detailError.message);
        if (m.provider === place.provider && m.location === place.location && m.join_url === place.join_url) continue;
        const detail = plan.provider === "link" ? "It is online now: the link is on the meeting page. The time is the same." : `It is at ${plan.location} now. The time is the same.`;
        for (const memberId of members) if (memberId !== opts.actorId) events.push({ kind: "meeting.changed", committeeId: plan.committee_id, memberId, meetingId: m.id, title: plan.title, change: "rescheduled", detail });
      }
    }
    const have = new Set(existing.map((m) => m.plan_date));
    const heldOrPlanned = new Set(existing.filter((m) => m.status !== "cancelled").map((m) => m.plan_date.slice(0, 7)));
    left = slots.filter((s) => !have.has(s.day) && !(plan.every === "monthly" && heldOrPlanned.has(s.day.slice(0, 7))));
  }

  const created: { id: string; slot: Slot }[] = [];
  for (const slot of left) {
    const id = crypto.randomUUID();
    const { error: addError } = await admin.from("meetings").insert({
      ...place,
      id,
      committee_id: plan.committee_id,
      title: plan.title,
      category: "general",
      status: "scheduled",
      visibility: "committee",
      scheduled_at: slot.start,
      ends_at: slot.end,
      plan_date: slot.day,
      agenda_items: agendaFor(plan, slot.day),
      created_by: plan.updated_by,
    });
    // Another run got there first.
    if (addError?.code === "23505") continue;
    if (addError) throw new Error(addError.message);
    const roleOf = (p: string) => (p === place.chair_id ? "chair" : p === place.secretary_id ? "secretary" : "member");
    const { error: inviteError } = await admin.from("meeting_participants").insert(members.map((p) => ({ meeting_id: id, profile_id: p, role: roleOf(p), invited_by: plan.updated_by, rsvp: "pending" })));
    if (inviteError) console.error("[regular meetings] invitations failed", inviteError.message);
    created.push({ id, slot });
    done.made += 1;
  }
  const first = created[0];
  if (first) {
    const more = created.length - 1;
    const when = `${formatMeetingTime(first.slot.start, first.slot.end, plan.timezone)}${more ? `, and ${more} more` : ""}`;
    for (const memberId of members) if (memberId !== opts.actorId) events.push({ kind: "meeting.regular", committeeId: plan.committee_id, memberId, meetingId: first.id, title: plan.title, when });
  }
  await notifyAll(admin, events);
  return done;
}
