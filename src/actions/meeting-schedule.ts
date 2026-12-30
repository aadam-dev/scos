"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { parseAgendaLines } from "@/lib/meeting-minutes";
import { asCategory, MEETING_CATEGORIES } from "@/lib/meetings/categories";
import { asStatus, canMove } from "@/lib/meetings/lifecycle";
import { expandRepeat, type Repeat } from "@/lib/meetings/recurrence";
import { DEFAULT_TIMEZONE, formatMeetingTime, localInputToUtc } from "@/lib/meetings/time";
import { notify, notifyAll } from "@/lib/notify";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { hashMeetingCode } from "@/lib/security/compare";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const uuid = z.string().uuid();

const scheduleSchema = z
  .object({
    title: z.string().trim().min(3, "Give the meeting a title.").max(160),
    description: z.string().trim().max(2000).optional(),
    category: z.enum(Object.keys(MEETING_CATEGORIES) as [string, ...string[]]),
    startsAt: z.string().min(1, "Choose when it starts."),
    endsAt: z.string().optional(),
    timezone: z.string().min(1).max(64),
    provider: z.enum(["in_person", "link"]),
    location: z.string().trim().max(200).optional(),
    joinUrl: z.string().trim().max(500).optional(),
    agenda: z.string().max(4000).optional(),
    chairId: z.string().optional(),
    secretaryId: z.string().optional(),
    audience: z.enum(["committee", "chosen"]),
    invitees: z.array(uuid).max(200),
    repeat: z.enum(["none", "weekly", "fortnightly", "monthly"]),
    repeatCount: z.coerce.number().int().min(1).max(12),
    asDraft: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.provider === "in_person" && !v.location) ctx.addIssue({ code: "custom", message: "Say where it is." });
    if (v.provider === "link" && !/^https:\/\/\S+$/i.test(v.joinUrl ?? "")) {
      ctx.addIssue({ code: "custom", message: "Paste the meeting link, starting with https://" });
    }
    if (v.audience === "chosen" && !v.invitees.length) ctx.addIssue({ code: "custom", message: "Choose who to invite." });
  });

function validZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

async function directory(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.rpc("committee_directory");
  return (data ?? []) as { id: string; full_name: string }[];
}

/** Refused, with the form left as it was. */
const no = (message: string): ActionResult => ({ ok: false, message });

/** Schedule a meeting (or a repeating series) and invite people. */
export async function scheduleMeeting(formData: FormData) {
  const profile = await requireAdminProfile();
  const supabase = await createClient();

  const parsed = scheduleSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    category: formData.get("category"),
    startsAt: formData.get("startsAt"),
    endsAt: formData.get("endsAt") || undefined,
    timezone: formData.get("timezone") || DEFAULT_TIMEZONE,
    provider: formData.get("provider"),
    location: formData.get("location") || undefined,
    joinUrl: formData.get("joinUrl") || undefined,
    agenda: formData.get("agenda") || undefined,
    chairId: formData.get("chairId") || undefined,
    secretaryId: formData.get("secretaryId") || undefined,
    audience: formData.get("audience"),
    invitees: formData.getAll("invitees").map(String),
    repeat: formData.get("repeat") || "none",
    repeatCount: formData.get("repeatCount") || 1,
    asDraft: formData.get("intent") === "draft",
  });
  if (!parsed.success) return no(parsed.error.issues[0]?.message ?? "Check the meeting details.");
  const v = parsed.data;
  if (!validZone(v.timezone)) return no("That time zone isn't recognised.");

  const start = localInputToUtc(v.startsAt, v.timezone);
  const end = v.endsAt ? localInputToUtc(v.endsAt, v.timezone) : null;
  if (!start) return no("Choose when it starts.");
  if (end && new Date(end) <= new Date(start)) return no("It has to end after it starts.");

  const people = await directory(supabase);
  const memberIds = new Set(people.map((p) => p.id));
  const pick = (id?: string) => (id && memberIds.has(id) ? id : null);
  const chairId = pick(v.chairId);
  const secretaryId = pick(v.secretaryId);
  const invited = v.audience === "committee" ? people.map((p) => p.id) : v.invitees.filter((id) => memberIds.has(id));
  if (!invited.length) return no("No one in your committee to invite yet.");

  const occurrences = expandRepeat(start, end, v.repeat as Repeat, v.repeatCount);
  const seriesId = occurrences.length > 1 ? crypto.randomUUID() : null;
  const agendaItems = parseAgendaLines(v.agenda ?? "");

  const rows = occurrences.map((o) => ({
    id: crypto.randomUUID(),
    committee_id: profile.committee_id,
    title: v.title,
    description: v.description ?? null,
    category: asCategory(v.category),
    status: v.asDraft ? "draft" : "scheduled",
    scheduled_at: o.start,
    ends_at: o.end,
    timezone: v.timezone,
    provider: v.provider,
    location: v.provider === "in_person" ? v.location : (v.location ?? "Online"),
    join_url: v.provider === "link" ? v.joinUrl : null,
    visibility: v.audience === "committee" ? "committee" : "participants",
    chair_id: chairId,
    secretary_id: secretaryId,
    agenda_items: agendaItems,
    series_id: seriesId,
    created_by: profile.id,
  }));

  const { error } = await supabase.from("meetings").insert(rows);
  if (error) {
    console.error("scheduleMeeting insert failed", error.code, error.message);
    return no("The meeting couldn't be saved. Try again.");
  }

  const roleOf = (id: string) => (id === chairId ? "chair" : id === secretaryId ? "secretary" : "member");
  const participants = rows.flatMap((m) =>
    [...new Set([...invited, ...(chairId ? [chairId] : []), ...(secretaryId ? [secretaryId] : [])])].map((pid) => ({
      meeting_id: m.id,
      profile_id: pid,
      role: roleOf(pid),
      invited_by: profile.id,
      // The person scheduling it is coming.
      rsvp: pid === profile.id ? "accepted" : "pending",
      responded_at: pid === profile.id ? new Date().toISOString() : null,
    })),
  );
  const { error: inviteError } = await supabase.from("meeting_participants").insert(participants);
  if (inviteError) console.error("scheduleMeeting invitations failed", inviteError.code, inviteError.message);

  if (!v.asDraft) {
    const first = rows[0];
    const when =
      formatMeetingTime(first.scheduled_at, first.ends_at, v.timezone) +
      (rows.length > 1 ? `, then ${v.repeat} (${rows.length} meetings)` : "");
    await notifyAll(
      supabase,
      invited
        .filter((pid) => pid !== profile.id)
        .map((memberId) => ({ kind: "meeting.invited", committeeId: profile.committee_id, memberId, meetingId: first.id, title: v.title, when, byName: profile.full_name })),
    );
  }

  revalidatePath("/meetings", "layout");
  redirect(`/meetings/${rows[0].id}?message=${encodeURIComponent(v.asDraft ? "Saved as a draft. Only organisers can see it." : rows.length > 1 ? `${rows.length} meetings scheduled and invitations sent.` : "Meeting scheduled and invitations sent.")}`);
}

async function loadManaged(meetingId: string) {
  const profile = await requireProfile();
  const supabase = await createClient();
  if (!uuid.safeParse(meetingId).success) return { profile, supabase, meeting: null };
  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, committee_id, title, status, scheduled_at, ends_at, timezone, chair_id, secretary_id")
    .eq("id", meetingId)
    .maybeSingle();
  const { data: can } = await supabase.rpc("can_manage_meeting", { p_meeting: meetingId });
  return { profile, supabase, meeting: can ? meeting : null };
}

async function tellParticipants(
  supabase: Awaited<ReturnType<typeof createClient>>,
  meeting: { id: string; committee_id: string; title: string },
  except: string,
  change: "rescheduled" | "cancelled",
  detail: string,
) {
  const { data } = await supabase
    .from("meeting_participants")
    .select("profile_id, rsvp")
    .eq("meeting_id", meeting.id)
    .neq("rsvp", "declined");
  await notifyAll(
    supabase,
    (data ?? [])
      .filter((p) => p.profile_id !== except)
      .map((p) => ({ kind: "meeting.changed", committeeId: meeting.committee_id, memberId: p.profile_id, meetingId: meeting.id, title: meeting.title, change, detail })),
  );
}

/** Move a meeting. Everyone still coming is told, and answers are reset to "not yet". */
export async function rescheduleMeeting(formData: FormData): Promise<ActionResult> {
  const { profile, supabase, meeting } = await loadManaged(String(formData.get("meetingId") ?? ""));
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can move it." };
  const status = asStatus(meeting.status);
  if (status !== "draft" && status !== "scheduled") return { ok: false, message: "Only a meeting that hasn't started can be moved." };

  const start = localInputToUtc(String(formData.get("startsAt") ?? ""), meeting.timezone);
  const endRaw = String(formData.get("endsAt") ?? "");
  const end = endRaw ? localInputToUtc(endRaw, meeting.timezone) : null;
  if (!start) return { ok: false, message: "Choose the new start time." };
  if (end && new Date(end) <= new Date(start)) return { ok: false, message: "It has to end after it starts." };
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);

  const { error } = await supabase.from("meetings").update({ scheduled_at: start, ends_at: end }).eq("id", meeting.id);
  if (error) return { ok: false, message: "The meeting couldn't be moved. Try again." };

  if (status === "scheduled") {
    await supabase.from("meeting_participants").update({ rsvp: "pending", responded_at: null }).eq("meeting_id", meeting.id).neq("profile_id", profile.id);
    const when = formatMeetingTime(start, end, meeting.timezone);
    await tellParticipants(supabase, meeting, profile.id, "rescheduled", `Now ${when}.${note ? ` ${note}` : ""} Please answer again.`);
  }
  await recordAudit({ actorId: profile.id, action: "meeting.rescheduled", entityType: "meeting", entityId: meeting.id, committeeId: meeting.committee_id, meta: { from: meeting.scheduled_at, to: start } });
  revalidatePath("/meetings", "layout");
  return { ok: true, message: "Moved. Everyone invited has been told." };
}

export async function cancelMeeting(formData: FormData): Promise<ActionResult> {
  const { profile, supabase, meeting } = await loadManaged(String(formData.get("meetingId") ?? ""));
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can cancel it." };
  if (!canMove(asStatus(meeting.status), "cancelled")) return { ok: false, message: "This meeting can no longer be cancelled." };
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (reason.length < 3) return { ok: false, message: "Say why, so members know." };

  const { error } = await supabase.from("meetings").update({ status: "cancelled", cancelled_reason: reason }).eq("id", meeting.id);
  if (error) return { ok: false, message: "The meeting couldn't be cancelled. Try again." };
  if (meeting.status !== "draft") await tellParticipants(supabase, meeting, profile.id, "cancelled", reason);
  revalidatePath("/meetings", "layout");
  return { ok: true, message: "Cancelled. Everyone invited has been told." };
}

/** Publish a draft: it becomes visible and invitations go out. */
export async function publishDraftMeeting(formData: FormData): Promise<ActionResult> {
  const { profile, supabase, meeting } = await loadManaged(String(formData.get("meetingId") ?? ""));
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can publish it." };
  if (meeting.status !== "draft") return { ok: false, message: "It's already published." };
  const { error } = await supabase.from("meetings").update({ status: "scheduled" }).eq("id", meeting.id);
  if (error) return { ok: false, message: "It couldn't be published. Try again." };
  const { data } = await supabase.from("meeting_participants").select("profile_id").eq("meeting_id", meeting.id);
  const when = formatMeetingTime(meeting.scheduled_at, meeting.ends_at, meeting.timezone);
  await notifyAll(
    supabase,
    (data ?? [])
      .filter((p) => p.profile_id !== profile.id)
      .map((p) => ({ kind: "meeting.invited", committeeId: meeting.committee_id, memberId: p.profile_id, meetingId: meeting.id, title: meeting.title, when, byName: profile.full_name })),
  );
  revalidatePath("/meetings", "layout");
  return { ok: true, message: "Published and invitations sent." };
}

export async function inviteToMeeting(formData: FormData): Promise<ActionResult> {
  const { profile, supabase, meeting } = await loadManaged(String(formData.get("meetingId") ?? ""));
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can invite people." };
  if (asStatus(meeting.status) === "completed" || meeting.status === "cancelled") return { ok: false, message: "This meeting is over." };
  const members = new Set((await directory(supabase)).map((p) => p.id));
  const ids = formData.getAll("invitees").map(String).filter((id) => members.has(id));
  if (!ids.length) return { ok: false, message: "Choose who to invite." };
  const { data: existing } = await supabase.from("meeting_participants").select("profile_id").eq("meeting_id", meeting.id);
  const have = new Set((existing ?? []).map((e) => e.profile_id));
  const fresh = ids.filter((id) => !have.has(id));
  if (!fresh.length) return { ok: true, message: "They're already invited." };
  const presenters = new Set(formData.getAll("presenters").map(String));
  const { error } = await supabase.from("meeting_participants").insert(
    fresh.map((id) => ({ meeting_id: meeting.id, profile_id: id, role: presenters.has(id) ? "presenter" : "member", invited_by: profile.id })),
  );
  if (error) return { ok: false, message: "The invitations couldn't be saved. Try again." };
  if (meeting.status !== "draft") {
    const when = formatMeetingTime(meeting.scheduled_at, meeting.ends_at, meeting.timezone);
    await notifyAll(
      supabase,
      fresh.map((memberId) => ({ kind: "meeting.invited", committeeId: meeting.committee_id, memberId, meetingId: meeting.id, title: meeting.title, when, byName: profile.full_name })),
    );
  }
  revalidatePath(`/meetings/${meeting.id}`);
  return { ok: true, message: `${fresh.length} invited.` };
}

/** A member answers their own invitation. RSVP is never attendance. */
export async function respondToMeeting(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const supabase = await createClient();
  const meetingId = String(formData.get("meetingId") ?? "");
  const answer = String(formData.get("answer") ?? "");
  if (!uuid.safeParse(meetingId).success || !["accepted", "declined", "tentative"].includes(answer)) {
    return { ok: false, message: "Choose an answer." };
  }
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  const { data, error } = await supabase
    .from("meeting_participants")
    .update({ rsvp: answer, rsvp_note: note })
    .eq("meeting_id", meetingId)
    .eq("profile_id", profile.id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message.includes("no longer takes answers") ? "This meeting is over." : "Your answer couldn't be saved." };
  if (!data) return { ok: false, message: "You're not on the invitation list for this meeting." };

  if (answer === "declined") {
    const { data: m } = await supabase.from("meetings").select("committee_id, title").eq("id", meetingId).maybeSingle();
    if (m) await notify(supabase, { kind: "meeting.rsvp_declined", committeeId: m.committee_id, meetingId, title: m.title, memberName: profile.full_name, note });
  }
  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/meetings");
  return { ok: true, message: answer === "accepted" ? "Thanks, you're down as coming." : answer === "declined" ? "Thanks for letting them know." : "Marked as maybe." };
}

const checkInSchema = z.object({
  meetingId: uuid,
  attendanceMode: z.enum(["button", "code"]),
  sessionMinutes: z.coerce.number().min(5).max(240),
});

/** Open check-in on a meeting that was scheduled ahead. */
export async function openScheduledCheckIn(formData: FormData): Promise<ActionResult> {
  const parsed = checkInSchema.safeParse({
    meetingId: formData.get("meetingId"),
    attendanceMode: formData.get("attendanceMode") || "button",
    sessionMinutes: formData.get("sessionMinutes") || 30,
  });
  if (!parsed.success) return { ok: false, message: "Check the check-in settings." };
  const { supabase, meeting } = await loadManaged(parsed.data.meetingId);
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can open check-in." };
  if (meeting.status !== "scheduled") return { ok: false, message: "Check-in opens on a scheduled meeting." };
  const code = String(formData.get("sessionCode") ?? "").trim();
  if (parsed.data.attendanceMode === "code" && code.length < 4) return { ok: false, message: "Use a code of at least 4 characters." };

  const { error } = await supabase
    .from("meetings")
    .update({
      attendance_mode: parsed.data.attendanceMode,
      session_code_hash: parsed.data.attendanceMode === "code" ? hashMeetingCode(meeting.id, code) : null,
      opened_at: new Date().toISOString(),
      session_expires_at: new Date(Date.now() + parsed.data.sessionMinutes * 60_000).toISOString(),
    })
    .eq("id", meeting.id);
  if (error) return { ok: false, message: "Check-in couldn't be opened. Try again." };
  await notify(supabase, { kind: "meeting.checkin_open", committeeId: meeting.committee_id, meetingId: meeting.id, title: meeting.title });
  revalidatePath("/meetings", "layout");
  return { ok: true, message: "Check-in is open." };
}

/** End the meeting: check-in closes and the meeting is held, ready for its minutes and register. */
export async function endMeeting(formData: FormData): Promise<ActionResult> {
  const { supabase, meeting } = await loadManaged(String(formData.get("meetingId") ?? ""));
  if (!meeting) return { ok: false, message: "Only the meeting's organisers can end it." };
  if (meeting.status !== "open" && meeting.status !== "live") return { ok: false, message: "Only a meeting in progress can be ended." };
  const { error } = await supabase.from("meetings").update({ closed_at: new Date().toISOString() }).eq("id", meeting.id);
  if (error) return { ok: false, message: "The meeting couldn't be ended. Try again." };
  revalidatePath(`/meetings/${meeting.id}`);
  revalidatePath("/meetings");
  return { ok: true, message: "Meeting ended. Everyone marked present has the hours in their logbook. Next: check the register and write the minutes." };
}
