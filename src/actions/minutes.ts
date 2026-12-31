"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  buildMinutesActionItems,
  buildMinutesDecisions,
  buildMinutesSummary,
  agendaForMinutes,
  parseMarks,
  parseStructuredMinutesFromForm,
  type AgendaItem,
  type StructuredMinutes,
} from "@/lib/meeting-minutes";
import { STANDARD_AGENDA } from "@/lib/meetings/regular";
import { parseResolutions, signOffCandidates } from "@/lib/meetings/resolutions";
import { shortDate } from "@/lib/dates";
import { notify, notifyAll } from "@/lib/notify";
import { extractPlanningActionCandidates } from "@/lib/planning-sync";
import { requireProfile } from "@/lib/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/**
 * Minutes move draft -> submitted -> published, or back to "returned" with a note.
 * The database (guard_minutes_workflow) decides who may do each step: the person
 * who wrote the minutes can never sign them off. These actions only gather the
 * form, ask the database, and tell the right people.
 */

const meetingIdSchema = z.string().uuid();
type Supabase = Awaited<ReturnType<typeof createClient>>;

const CONFLICT: ActionResult = { ok: false, message: "Someone else saved these minutes while you were writing, so yours were not saved over theirs. Open this page in a new tab to see their version, then add your words there." };
const editorPath = (id: string) => `/admin/meetings/${id}/minutes`;
const back = (id: string, message: string) => redirect(`${editorPath(id)}?message=${encodeURIComponent(message)}`);

function friendly(message: string | undefined, fallback: string) {
  if (!message) return fallback;
  // Messages raised by our own guards are written for people; others are not.
  if (/minutes|sign|organisers|reason|chair|changing/i.test(message) && !/violates|relation|column/i.test(message)) return message;
  return fallback;
}

async function loadMeeting(supabase: Supabase, meetingId: string) {
  const { data } = await supabase
    .from("meetings")
    .select("id, title, committee_id, chair_id, secretary_id, agenda_items")
    .eq("id", meetingId)
    .maybeSingle();
  return data;
}

/** Attendance is kept in one place, the register. Marking it on the minutes fills it in, or corrects it with a reason. */
async function saveRegister(supabase: Supabase, meetingId: string, formData: FormData) {
  const { marks, blank } = parseMarks(formData);
  const { data } = await supabase.from("attendance").select("id, member_id, status").eq("meeting_id", meetingId);
  const have = new Map((data ?? []).map((r) => [r.member_id as string, r]));
  const fresh = [...marks].filter(([id]) => !have.has(id)).map(([id, status]) => ({ meeting_id: meetingId, member_id: id, status, marked_via: "button" }));
  const reason = `Corrected while writing the minutes, ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
  const results = [
    ...(fresh.length ? [await supabase.from("attendance").insert(fresh)] : []),
    ...(await Promise.all([...marks].flatMap(([id, status]) => (have.has(id) && have.get(id)!.status !== status ? [supabase.from("attendance").update({ status, correction_reason: reason }).eq("id", have.get(id)!.id)] : [])))),
  ];
  return { present: [...marks].filter(([, s]) => s === "present").map(([id]) => id), blank, error: results.find((r) => r.error)?.error ?? null };
}

async function saveContent(supabase: Supabase, meetingId: string, formData: FormData, ownAgenda: unknown, actorId: string) {
  const { data: existing } = await supabase.from("meeting_minutes").select("id, structured_minutes, updated_at").eq("meeting_id", meetingId).maybeSingle();
  if (String(formData.get("seen") ?? "") !== (existing?.updated_at ?? "")) return { conflict: true as const };
  const agenda = agendaForMinutes(ownAgenda as AgendaItem[] | null, existing?.structured_minutes as StructuredMinutes | null, STANDARD_AGENDA);
  const register = await saveRegister(supabase, meetingId, formData);
  const structured = parseStructuredMinutesFromForm(formData, agenda);
  const row = {
    meeting_id: meetingId,
    summary: buildMinutesSummary(structured),
    decisions: buildMinutesDecisions(structured),
    action_items: buildMinutesActionItems(structured),
    structured_minutes: structured,
    attendees_present: register.present,
  };
  const { data: written, error } = existing
    ? await supabase.from("meeting_minutes").update(row).eq("meeting_id", meetingId).eq("updated_at", existing.updated_at).select("id")
    : await supabase.from("meeting_minutes").insert({ ...row, created_by: actorId }).select("id");
  // Someone saved in the moment between reading and writing.
  if (error?.code === "23505" || (!error && !written?.length)) return { conflict: true as const };
  return { conflict: false as const, structured, blank: register.blank, present: register.present.length, error: error ?? register.error };
}

async function guardManager(supabase: Supabase, meetingId: string) {
  const { data } = await supabase.rpc("can_manage_meeting", { p_meeting: meetingId });
  return Boolean(data);
}

export async function saveMeetingMinutesDraft(formData: FormData) {
  const parsed = meetingIdSchema.safeParse(String(formData.get("meetingId") || ""));
  if (!parsed.success) return redirect("/meetings?message=Invalid meeting.");
  const id = parsed.data;
  const profile = await requireProfile();
  const supabase = await createClient();
  const meeting = await loadMeeting(supabase, id);
  if (!meeting || !(await guardManager(supabase, id))) return redirect(`/meetings/${id}?message=Only the meeting's organisers can write its minutes.`);

  const saved = await saveContent(supabase, id, formData, meeting.agenda_items, profile.id);
  if (saved.conflict) return CONFLICT;
  const { error } = saved;
  if (error) return { ok: false, message: friendly(error.message, "The draft didn't save. Try again.") };
  revalidatePath(editorPath(id));
  return back(id, "Draft saved.");
}

export async function submitMinutesForSignOff(formData: FormData) {
  const parsed = meetingIdSchema.safeParse(String(formData.get("meetingId") || ""));
  if (!parsed.success) return redirect("/meetings?message=Invalid meeting.");
  const id = parsed.data;
  const profile = await requireProfile();
  const supabase = await createClient();
  const meeting = await loadMeeting(supabase, id);
  if (!meeting || !(await guardManager(supabase, id))) return redirect(`/meetings/${id}?message=Only the meeting's organisers can write its minutes.`);

  const saved = await saveContent(supabase, id, formData, meeting.agenda_items, profile.id);
  if (saved.conflict) return CONFLICT;
  const { structured, blank, present, error } = saved;
  if (error) return { ok: false, message: friendly(error.message, "The minutes didn't save. Try again.") };
  if (blank || !present) return back(id, blank ? `Draft saved. Say who came first: ${blank} ${blank === 1 ? "person is" : "people are"} not marked yet.` : "Draft saved. Nobody is marked as present. If the meeting didn't take place, say so on its page.");
  const hasContent = structured.agenda_items.some((item) => item.discussion?.trim() || item.decisions?.trim());
  if (!hasContent && !structured.closing_notes?.trim()) return back(id, "Draft saved. Add discussion or decisions before sending for sign-off.");

  const { error: moveError } = await supabase.from("meeting_minutes").update({ status: "submitted" }).eq("meeting_id", id);
  if (moveError) return back(id, friendly(moveError.message, "The minutes couldn't be sent for sign-off."));

  const { data: dir } = await supabase.rpc("committee_directory");
  const people = (dir ?? []) as { id: string; role: string | null; position: string | null }[];
  const reviewers = signOffCandidates({ preparerId: profile.id, meetingChairId: meeting.chair_id, people });
  for (const memberId of reviewers) {
    await notify(supabase, { kind: "minutes.submitted", committeeId: meeting.committee_id, memberId, meetingId: id, title: meeting.title, byName: profile.full_name });
  }

  revalidatePath(editorPath(id));
  revalidatePath(`/meetings/${id}`);
  revalidatePath("/meetings");
  return back(
    id,
    reviewers.length
      ? "Sent for sign-off. The chair has been told."
      : "Sent for sign-off. No one else in the committee can sign off yet: name a vice chair, or ask an IOU officer.",
  );
}

const returnSchema = z.object({ meetingId: z.string().uuid(), note: z.string().trim().min(3, "Say what needs changing.").max(1000) });

export async function returnMinutes(formData: FormData) {
  const parsed = returnSchema.safeParse({ meetingId: formData.get("meetingId"), note: formData.get("note") });
  const id = String(formData.get("meetingId") || "");
  if (!parsed.success) return meetingIdSchema.safeParse(id).success ? back(id, parsed.error.issues[0]?.message ?? "Check the note.") : redirect("/meetings");
  const profile = await requireProfile();
  const supabase = await createClient();
  const meeting = await loadMeeting(supabase, id);
  const { data: before } = await supabase.from("meeting_minutes").select("prepared_by").eq("meeting_id", id).maybeSingle();
  if (!meeting || !before) return redirect("/meetings?message=Minutes not found.");

  const { error } = await supabase.from("meeting_minutes").update({ status: "returned", return_note: parsed.data.note }).eq("meeting_id", id);
  if (error) return back(id, friendly(error.message, "The minutes couldn't be sent back."));

  if (before.prepared_by) {
    await notify(supabase, {
      kind: "minutes.returned",
      committeeId: meeting.committee_id,
      memberId: before.prepared_by,
      meetingId: id,
      title: meeting.title,
      note: parsed.data.note,
      byName: profile.full_name,
    });
  }
  revalidatePath(editorPath(id));
  revalidatePath(`/meetings/${id}`);
  return back(id, "Sent back with your note.");
}

export async function signOffMinutes(formData: FormData) {
  const parsed = meetingIdSchema.safeParse(String(formData.get("meetingId") || ""));
  if (!parsed.success) return redirect("/meetings?message=Invalid meeting.");
  const id = parsed.data;
  const profile = await requireProfile();
  const supabase = await createClient();
  const meeting = await loadMeeting(supabase, id);
  if (!meeting) return redirect("/meetings?message=Meeting not found.");

  // The database refuses this unless the caller may sign off (and didn't write them).
  const { data: signed, error } = await supabase
    .from("meeting_minutes")
    .update({ status: "published" })
    .eq("meeting_id", id)
    .select("structured_minutes, version")
    .maybeSingle();
  if (error || !signed) return back(id, friendly(error?.message, "The minutes couldn't be signed off."));

  // Sign-off is allowed and recorded; now file what follows from it.
  const recorded = await recordDecisions({
    meetingId: id,
    committeeId: meeting.committee_id,
    title: meeting.title,
    structured: signed.structured_minutes as StructuredMinutes,
    version: signed.version,
    ownerId: meeting.secretary_id ?? profile.id,
    actorId: profile.id,
  });

  await notify(supabase, { kind: "minutes.published", committeeId: meeting.committee_id, meetingId: id, title: meeting.title });
  revalidatePath("/meetings");
  revalidatePath("/meetings/resolutions");
  revalidatePath("/planning");
  revalidatePath(`/meetings/${id}`);
  return redirect(
    `/meetings/${id}?message=${encodeURIComponent(
      `Minutes signed off and published. ${recorded.resolutions} decision${recorded.resolutions === 1 ? "" : "s"} recorded, ${recorded.tasks} task${recorded.tasks === 1 ? "" : "s"} added to Planning.`,
    )}`,
  );
}

/**
 * Resolutions and follow-up tasks for signed-off minutes. Runs with the service
 * role only after the database accepted the sign-off, so a vice chair or officer
 * signing off doesn't need write access to Planning. Safe to run twice.
 */
async function recordDecisions(input: {
  meetingId: string;
  committeeId: string;
  title: string;
  structured: StructuredMinutes;
  version: number;
  ownerId: string;
  actorId: string;
}) {
  const admin = createAdminClient();
  const drafts = parseResolutions(input.structured);
  if (drafts.length) {
    await admin.from("meeting_resolutions").upsert(
      drafts.map((d) => ({ ...d, meeting_id: input.meetingId, committee_id: input.committeeId, minutes_version: input.version })),
      { onConflict: "meeting_id,agenda_order,seq", ignoreDuplicates: true },
    );
  }
  const { data: resolutions } = await admin
    .from("meeting_resolutions")
    .select("id, agenda_order, seq")
    .eq("meeting_id", input.meetingId);
  const firstByOrder = new Map<number, string>();
  for (const r of (resolutions ?? []).sort((a, b) => a.seq - b.seq)) if (!firstByOrder.has(r.agenda_order)) firstByOrder.set(r.agenda_order, r.id);

  const candidates = extractPlanningActionCandidates(input.structured, input.title);
  const { data: existing } = await admin.from("planning_items").select("source_agenda_order").eq("source_meeting_id", input.meetingId);
  const have = new Set((existing ?? []).map((row) => row.source_agenda_order));
  const toCreate = candidates.filter((c) => !have.has(c.sourceAgendaOrder));
  const { data: current } = await admin.from("profiles").select("id").eq("committee_id", input.committeeId).eq("membership_status", "active");
  const members = new Set((current ?? []).map((p) => p.id as string));
  if (toCreate.length) {
    const ownerOf = (c: (typeof toCreate)[number]) => (c.ownerId && members.has(c.ownerId) ? c.ownerId : input.ownerId);
    const { error: notMade } = await admin.from("planning_items").insert(
      toCreate.map((c) => ({
        committee_id: input.committeeId,
        title: c.title,
        category: c.category,
        description: c.description,
        status: "planned",
        owner_id: ownerOf(c),
        target_date: c.due,
        created_by: input.actorId,
        source_meeting_id: input.meetingId,
        source_agenda_order: c.sourceAgendaOrder,
        resolution_id: firstByOrder.get(c.sourceAgendaOrder) ?? null,
        synced_from_minutes_at: new Date().toISOString(),
      })),
    );
    // Each person hears what is theirs once, however many actions the meeting gave them.
    const theirs = new Map<string, typeof toCreate>();
    for (const c of toCreate) theirs.set(ownerOf(c), [...(theirs.get(ownerOf(c)) ?? []), c]);
    if (!notMade)
      await notifyAll(admin, [...theirs].filter(([id]) => id !== input.actorId && members.has(id)).map(([memberId, items]) => ({
        kind: "task.assigned" as const, committeeId: input.committeeId, memberId, titles: items.map((c) => c.title), due: items.length === 1 && items[0]!.due ? shortDate(items[0]!.due) : null,
      })));
  }
  await admin.from("meeting_minutes").update({ actions_synced_at: new Date().toISOString() }).eq("meeting_id", input.meetingId);
  return { resolutions: drafts.length, tasks: toCreate.length };
}

/** Re-run the Planning sync for published minutes (for minutes published before sign-off existed). */
export async function syncMinuteActionsToPlanning(formData: FormData) {
  const parsed = meetingIdSchema.safeParse(String(formData.get("meetingId") || ""));
  if (!parsed.success) return redirect("/meetings?message=Invalid meeting.");
  const id = parsed.data;
  const profile = await requireProfile();
  const supabase = await createClient();
  const meeting = await loadMeeting(supabase, id);
  if (!meeting || !(await guardManager(supabase, id))) return redirect(`/meetings/${id}?message=Only the meeting's organisers can do that.`);
  const { data: minutes } = await supabase.from("meeting_minutes").select("status, structured_minutes, version").eq("meeting_id", id).maybeSingle();
  if (minutes?.status !== "published") return back(id, "Minutes must be signed off before their actions go to Planning.");

  const recorded = await recordDecisions({
    meetingId: id,
    committeeId: meeting.committee_id,
    title: meeting.title,
    structured: minutes.structured_minutes as StructuredMinutes,
    version: minutes.version,
    ownerId: meeting.secretary_id ?? profile.id,
    actorId: profile.id,
  });
  revalidatePath("/planning");
  revalidatePath(editorPath(id));
  return back(id, recorded.tasks ? `${recorded.tasks} action item(s) added to Planning.` : "Everything is already in Planning.");
}

/** Both buttons under the minutes: keep them as a draft, or send them for sign-off. */
export async function writeMinutes(formData: FormData) {
  return formData.get("then") === "send" ? submitMinutesForSignOff(formData) : saveMeetingMinutesDraft(formData);
}
