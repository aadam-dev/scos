import { NextResponse } from "next/server";
import { deliverAfter, notify, notifyAll } from "@/lib/notify";
import { OPEN_STATUSES } from "@/lib/outreach";
import { dueLabel, dueReminder, localDate } from "@/lib/planning/due";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";

/** Committees don't store a time zone yet; reminders follow this day. */
const TIME_ZONE = process.env.SCOS_DEFAULT_TIMEZONE || "Africa/Accra";
const OPEN = ["planned", "scheduled", "active"];

type Task = {
  id: string;
  committee_id: string;
  title: string;
  target_date: string;
  owner_id: string | null;
  due_reminded_on: string | null;
  planning_item_members: { member_id: string }[] | null;
};

/**
 * Daily task reminders (07:30 UTC). Each person gets one message listing their
 * tasks due in two days, due today, or overdue (first day, then weekly). Chairs
 * and secretaries get one summary of the committee's overdue tasks. Only active
 * members are reminded; tasks without a date or not yet planned are skipped.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.SCOS_CRON_SECRET) {
    return NextResponse.json({ message: "Set CRON_SECRET to run reminders." }, { status: 503 });
  }
  if (!cronAuthorized(request)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });

  const supabase = createAdminClient();
  const today = localDate(new Date(), TIME_ZONE);
  const horizon = new Date(Date.parse(`${today}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);

  const { data, error } = await supabase
    .from("planning_items")
    .select("id, committee_id, title, target_date, owner_id, due_reminded_on, planning_item_members(member_id)")
    .in("status", OPEN)
    .not("target_date", "is", null)
    .lte("target_date", horizon);
  if (error) return NextResponse.json({ message: "Tasks unavailable." }, { status: 500 });
  const { data: practice } = await supabase.from("committees").select("id").eq("is_sandbox", true);
  const practiceIds = new Set((practice ?? []).map((c) => c.id));
  const tasks = ((data ?? []) as Task[]).filter((task) => !practiceIds.has(task.committee_id));

  // Who is still an active member: suspended and former members get nothing.
  const people = [...new Set(tasks.flatMap((t) => [t.owner_id, ...(t.planning_item_members ?? []).map((m) => m.member_id)]).filter(Boolean))] as string[];
  const { data: active } = people.length
    ? await supabase.from("profiles").select("id").in("id", people).eq("membership_status", "active")
    : { data: [] as { id: string }[] };
  const isActive = new Set((active ?? []).map((p) => p.id));

  const byPerson = new Map<string, { committeeId: string; tasks: { title: string; due: string }[]; overdue: number }>();
  const overdueByCommittee = new Map<string, string[]>();
  let claimed = 0;

  for (const t of tasks) {
    const late = t.target_date < today;
    if (late) overdueByCommittee.set(t.committee_id, [...(overdueByCommittee.get(t.committee_id) ?? []), t.title]);
    const stage = dueReminder(t.target_date, today, t.due_reminded_on);
    if (!stage) continue;
    // Claim it for today first, so a retried run can't remind twice.
    const { data: won } = await supabase
      .from("planning_items")
      .update({ due_reminded_on: today })
      .eq("id", t.id)
      .or(`due_reminded_on.is.null,due_reminded_on.neq.${today}`)
      .select("id");
    if (!won?.length) continue;
    claimed += 1;
    const assignees = new Set([t.owner_id, ...(t.planning_item_members ?? []).map((m) => m.member_id)].filter((id): id is string => Boolean(id) && isActive.has(id as string)));
    for (const id of assignees) {
      const entry = byPerson.get(id) ?? { committeeId: t.committee_id, tasks: [], overdue: 0 };
      entry.tasks.push({ title: t.title, due: dueLabel(t.target_date, today) });
      if (stage === "overdue") entry.overdue += 1;
      byPerson.set(id, entry);
    }
  }

  let sent = 0;
  for (const [memberId, entry] of byPerson) {
    entry.tasks.sort((a, b) => Number(b.due.includes("overdue")) - Number(a.due.includes("overdue")));
    const result = await notify(supabase, { kind: "task.due", committeeId: entry.committeeId, memberId, tasks: entry.tasks, overdue: entry.overdue });
    if (result.ok) sent += 1;
  }

  // People met on visits: a reminder on the day, then each Monday while it is late.
  const isMondayToday = new Date(`${today}T12:00:00Z`).getUTCDay() === 1;
  const { data: due } = await supabase
    .from("outreach_contacts")
    .select("assigned_to, committee_id, next_on, profiles!outreach_contacts_assigned_to_fkey!inner(membership_status)")
    .in("status", OPEN_STATUSES)
    .eq("profiles.membership_status", "active")
    .lte("next_on", today);
  const waiting = new Map<string, { committeeId: string; count: number; today: boolean }>();
  for (const p of (due ?? []) as unknown as { assigned_to: string; committee_id: string; next_on: string }[]) {
    const w = waiting.get(p.assigned_to) ?? { committeeId: p.committee_id, count: 0, today: false };
    waiting.set(p.assigned_to, { ...w, count: w.count + 1, today: w.today || p.next_on === today });
  }
  let followUps = 0;
  for (const [memberId, w] of waiting) {
    if (!w.today && !isMondayToday) continue;
    if ((await notify(supabase, { kind: "outreach.due", committeeId: w.committeeId, memberId, count: w.count })).ok) followUps += 1;
  }

  // The committee summary goes out on Mondays only, so it doesn't repeat daily.
  let digests = 0;
  if (isMondayToday) {
    for (const [committeeId, titles] of overdueByCommittee) {
      const result = await notify(supabase, { kind: "task.overdue_digest", committeeId, count: titles.length, examples: titles.slice(0, 3) });
      if (result.ok) digests += 1;
    }
  }

  // Messages that asked for a reply: one reminder, to those who haven't given it.
  const { data: chased, error: chaseError } = await supabase.rpc("remind_due_announcements");
  if (chaseError) console.error("[tasks] message reminders failed:", chaseError.message);
  const messages = (chased ?? { people: 0, emails: [] }) as { people: number; emails: string[] };
  deliverAfter(messages.emails);

  // Hours SCOS wrote from registers since yesterday: one note each.
  const { data: added, error: addedError } = await supabase.rpc("claim_added_hours");
  if (addedError) console.error("[tasks] added hours failed:", addedError.message);
  const byMember = new Map<string, { committeeId: string; logs: { title: string; minutes: number }[]; photos: number }>();
  for (const l of (added ?? []) as { member_id: string; committee_id: string; title: string; minutes: number; needs_photo: boolean }[]) {
    const m = byMember.get(l.member_id) ?? { committeeId: l.committee_id, logs: [], photos: 0 };
    m.logs.push({ title: l.title, minutes: l.minutes });
    m.photos += Number(l.needs_photo);
    byMember.set(l.member_id, m);
  }
  await notifyAll(supabase, [...byMember].map(([memberId, m]) => ({ kind: "hours.added" as const, memberId, ...m })));

  const { data: unmarked, error: unmarkedError } = await supabase.rpc("claim_unmarked_events");
  if (unmarkedError) console.error("[tasks] unmarked events failed:", unmarkedError.message);
  const events = (unmarked ?? []) as { event_id: string; committee_id: string; title: string }[];
  await notifyAll(supabase, events.map((e) => ({ kind: "event.unmarked" as const, committeeId: e.committee_id, eventId: e.event_id, title: e.title })));

  const { data: chasing, error: chasingError } = await supabase.rpc("claim_form_reminders");
  if (chasingError) console.error("[tasks] form reminders failed:", chasingError.message);
  const forms = ((chasing ?? []) as { form_id: string; member_id: string; committee_id: string | null; step: "signed" | "uploaded" }[]).filter((f) => f.committee_id);
  await notifyAll(supabase, forms.map((f) => ({ kind: "form.remind" as const, committeeId: f.committee_id!, memberId: f.member_id, formId: f.form_id, step: f.step })));

  return NextResponse.json({ ok: true, today, forms: forms.length, hoursAdded: byMember.size, unmarkedEvents: events.length, messages: messages.people, tasks: tasks.length, claimed, sent, followUps, digests });
}
