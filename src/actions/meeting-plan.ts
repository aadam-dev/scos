"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PLAN_COLUMNS, type MeetingPlan } from "@/lib/meetings/regular";
import { syncPlan } from "@/lib/meetings/sync-plan";
import { formatMeetingTime, localInputToUtc } from "@/lib/meetings/time";
import { notifyAll } from "@/lib/notify";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { parseAgendaLines } from "@/lib/meeting-minutes";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const zone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
const person = z.union([z.literal("").transform(() => null), z.string().uuid()]);

const planSchema = z
  .object({
    every: z.enum(["monthly", "fortnightly", "weekly"]),
    by_date: z.boolean(),
    nth: z.coerce.number().int().refine((n) => [1, 2, 3, 4, -1].includes(n)),
    weekday: z.coerce.number().int().min(0).max(6),
    month_day: z.coerce.number().int().min(1).max(31),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date it starts from."),
    start_time: z.string().regex(/^\d{2}:\d{2}$/, "Choose the time."),
    duration_minutes: z.coerce.number().int().min(15, "Make it at least 15 minutes.").max(480),
    timezone: z.string().max(64).refine(zone, "Choose a time zone from the list."),
    title: z.string().trim().min(3, "Give the meeting a name.").max(160),
    provider: z.enum(["in_person", "link"]),
    location: z.string().trim().max(200),
    join_url: z.string().trim().max(500),
    chair_id: person,
    secretary_id: person,
    agenda: z.string().max(4000),
  })
  .superRefine((v, ctx) => {
    if (v.provider === "in_person" && !v.location) ctx.addIssue({ code: "custom", message: "Say where you meet." });
    if (v.provider === "link" && !/^https:\/\/\S+$/i.test(v.join_url)) ctx.addIssue({ code: "custom", message: "Paste the meeting link, starting with https://" });
  });

/** Set or change when the committee meets, then bring the calendar in line. */
export async function saveMeetingPlan(formData: FormData): Promise<ActionResult> {
  const profile = await requireAdminProfile();
  const text = (k: string) => String(formData.get(k) ?? "");
  const parsed = planSchema.safeParse({
    every: text("every"),
    by_date: text("every") === "monthly" && text("by") === "date",
    nth: text("nth") || 1,
    weekday: text("weekday") || 6,
    month_day: text("month_day") || 1,
    starts_on: text("starts_on"),
    start_time: text("start_time"),
    duration_minutes: text("duration_minutes"),
    timezone: text("timezone"),
    title: text("title"),
    provider: text("provider"),
    location: text("location"),
    join_url: text("join_url"),
    chair_id: text("chair_id"),
    secretary_id: text("secretary_id"),
    agenda: text("agenda"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const topics: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    const month = /^topic-(\d{4}-\d{2})$/.exec(key)?.[1];
    if (month && typeof value === "string" && value.trim()) topics[month] = value.trim().slice(0, 200);
  }

  const supabase = await createClient();
  const { data: before } = await supabase.from("committee_meeting_plans").select(PLAN_COLUMNS).eq("committee_id", profile.committee_id).maybeSingle();
  const row = {
    ...v,
    committee_id: profile.committee_id,
    location: v.location || null,
    join_url: v.provider === "link" ? v.join_url : null,
    agenda: v.agenda.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 30),
    topics,
    updated_by: profile.id,
  };
  const { data: saved, error } = before
    ? await supabase.from("committee_meeting_plans").update(row).eq("committee_id", profile.committee_id).select(PLAN_COLUMNS).single()
    : await supabase.from("committee_meeting_plans").insert(row).select(PLAN_COLUMNS).single();
  if (error || !saved) return { ok: false, message: /own committee/.test(error?.message ?? "") ? "Choose people from your own committee." : "The schedule didn't save. Try again." };

  let done;
  try {
    done = await syncPlan(createAdminClient(), saved as unknown as MeetingPlan, { before: before as unknown as MeetingPlan | null, actorId: profile.id });
  } catch (e) {
    console.error("[regular meetings]", e instanceof Error ? e.message : e);
    return { ok: false, message: "The schedule is saved, but the meetings couldn't be put in the calendar. Save it again to retry." };
  }
  revalidatePath("/meetings", "layout");
  revalidatePath("/dashboard");
  const said = [done.made && `${done.made} added to the calendar and everyone invited`, done.moved && `${done.moved} moved and everyone told`, done.dropped && `${done.dropped} taken off`].filter(Boolean).join(", ");
  return { ok: true, message: `Saved. ${said ? `${said.charAt(0).toUpperCase()}${said.slice(1)}.` : "The meetings already in the calendar stay as they are."}` };
}

async function managed(formData: FormData) {
  const profile = await requireProfile();
  const id = String(formData.get("meetingId") ?? "");
  const supabase = await createClient();
  if (!z.string().uuid().safeParse(id).success) return { profile, supabase, meeting: null };
  const [{ data: meeting }, { data: can }] = await Promise.all([
    supabase.from("meetings").select("id, committee_id, title, status, scheduled_at, ends_at, timezone, category, visibility, provider, location, join_url, chair_id, secretary_id, agenda_items").eq("id", id).maybeSingle(),
    supabase.rpc("can_manage_meeting", { p_meeting: id }),
  ]);
  return { profile, supabase, meeting: can ? meeting : null };
}

/** "Yes, it took place": for a meeting nobody opened check-in for, or forgot to end. */
export async function meetingHappened(formData: FormData): Promise<ActionResult> {
  const { supabase, meeting } = await managed(formData);
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can say so." };
  if (!["scheduled", "open", "live"].includes(meeting.status)) return { ok: false, message: "This meeting is already settled." };
  if (Date.parse(meeting.scheduled_at) > Date.now()) return { ok: false, message: "This meeting hasn't started yet." };
  const end = Date.parse(meeting.ends_at ?? meeting.scheduled_at);
  const { error } = await supabase
    .from("meetings")
    .update({ closed_at: new Date(Math.min(end, Date.now())).toISOString(), ...(meeting.status === "scheduled" ? { opened_at: meeting.scheduled_at } : {}) })
    .eq("id", meeting.id);
  if (error) return { ok: false, message: "That didn't save. Try again." };
  revalidatePath("/meetings", "layout");
  revalidatePath("/dashboard");
  redirect(`/admin/meetings/${meeting.id}/minutes?message=${encodeURIComponent("Recorded as held. Now mark who came and write the minutes.")}`);
}

/** "No, it didn't": the reason is kept, the reminders stop, and it can be given a new date. */
export async function meetingDidNotHappen(formData: FormData): Promise<ActionResult> {
  const { profile, supabase, meeting } = await managed(formData);
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can say so." };
  if (!["scheduled", "open"].includes(meeting.status)) return { ok: false, message: "This meeting is already settled." };
  if (Date.parse(meeting.scheduled_at) > Date.now()) return { ok: false, message: "This meeting hasn't started yet. You can cancel it instead." };
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (reason.length < 3) return { ok: false, message: "Say why it didn't happen. It goes on the record." };
  const typed = String(formData.get("newStart") ?? "");
  const start = typed ? localInputToUtc(typed, meeting.timezone) : null;
  if (typed && (!start || Date.parse(start) <= Date.now())) return { ok: false, message: "The new date has to be in the future." };
  const { count } = await supabase.from("attendance").select("id", { count: "exact", head: true }).eq("meeting_id", meeting.id).eq("status", "present");
  if (count) return { ok: false, message: `${count === 1 ? "Someone" : `${count} people`} checked in to this meeting, so it has to be recorded as held.` };

  const { error } = await supabase.from("meetings").update({ status: "cancelled", did_not_happen: true, cancelled_reason: reason }).eq("id", meeting.id);
  if (error) return { ok: false, message: "That didn't save. Try again." };

  let message = "Recorded, with your reason. You won't be asked about it again.";
  if (start) {
    const { data: invited } = await supabase.from("meeting_participants").select("profile_id, role").eq("meeting_id", meeting.id);
    const id = crypto.randomUUID();
    const end = meeting.ends_at ? new Date(Date.parse(start) + Date.parse(meeting.ends_at) - Date.parse(meeting.scheduled_at)).toISOString() : null;
    // Only the chair and secretary may add a meeting; a one-off organiser can still give the reason.
    const { error: addError } = await supabase.from("meetings").insert({
      id, committee_id: meeting.committee_id, title: meeting.title, category: meeting.category, visibility: meeting.visibility, provider: meeting.provider, location: meeting.location,
      join_url: meeting.join_url, chair_id: meeting.chair_id, secretary_id: meeting.secretary_id, agenda_items: meeting.agenda_items, timezone: meeting.timezone, status: "scheduled", scheduled_at: start, ends_at: end, created_by: profile.id,
    });
    if (addError) message = "Recorded, with your reason. The new date couldn't be added: ask your chair or secretary to schedule it.";
    else {
      const people = (invited ?? []).filter((p) => p.profile_id);
      await supabase.from("meeting_participants").insert(people.map((p) => ({ meeting_id: id, profile_id: p.profile_id, role: p.role, invited_by: profile.id, rsvp: p.profile_id === profile.id ? "accepted" : "pending" })));
      const when = formatMeetingTime(start, end, meeting.timezone);
      await notifyAll(supabase, people.filter((p) => p.profile_id !== profile.id).map((p) => ({ kind: "meeting.changed", committeeId: meeting.committee_id, memberId: p.profile_id, meetingId: id, title: meeting.title, change: "rescheduled", detail: `It didn't take place: ${reason} The new date is ${when}. Please answer again.` })));
      message = `Recorded. The new date is ${when}, and everyone has been invited.`;
    }
  }
  revalidatePath("/meetings", "layout");
  revalidatePath("/dashboard");
  return { ok: true, message };
}

/** Change what will be discussed, any time before the minutes are begun. */
export async function saveAgenda(formData: FormData): Promise<ActionResult> {
  const { supabase, meeting } = await managed(formData);
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can change the agenda." };
  if (meeting.status === "cancelled") return { ok: false, message: "This meeting is off." };
  const { data: minutes } = await supabase.from("meeting_minutes").select("id").eq("meeting_id", meeting.id).maybeSingle();
  if (minutes) return { ok: false, message: "The minutes have been started, and they follow this agenda." };
  const items = parseAgendaLines(String(formData.get("agenda") ?? "").slice(0, 4000)).slice(0, 30);
  if (!items.length) return { ok: false, message: "Write at least one item." };
  const { error } = await supabase.from("meetings").update({ agenda_items: items }).eq("id", meeting.id);
  if (error) return { ok: false, message: "The agenda didn't save. Try again." };
  revalidatePath(`/meetings/${meeting.id}`);
  return { ok: true, message: "Agenda saved." };
}
