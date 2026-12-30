"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addActivityToAwareness } from "@/lib/awareness/from-activity";
import { recordAudit } from "@/lib/audit";
import { shortDate } from "@/lib/dates";
import { storeDocument } from "@/lib/documents";
import { COMMITTEE_WORK, COMMITTEE_WORK_LIMIT, longestLog, passedSendPoint, SEND_AT_HOURS } from "@/content/hours-guide";
import { evidencedLogs } from "@/lib/home";
import { notify, notifyAll, type NotifyEvent } from "@/lib/notify";
import { guardMessage } from "@/lib/ops";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const activitySchema = z
  .object({
  title: z.string().trim().min(3, "Give it a name of at least three letters.").max(200),
  date: z.iso.date("Choose the day it happened."),
  category: z.string().trim().min(2, "Choose what kind of activity it was.").max(80),
  description: z.string().trim().min(10, "Say a little more about what happened.").max(5000),
  durationMinutes: z.coerce.number().int().min(1, "Say how long it took.").max(2160, "One log covers a single day, so up to 24 hours."),
  location: z.string().trim().min(2, "Say where it was.").max(300),
  participationType: z.enum(["on_ground", "virtual"]),
})
  .refine((l) => l.durationMinutes <= longestLog(l.category) * 60, "One log covers a single day, so up to 24 hours.");

/** `where` sends the reader on once it worked; `same` asks before writing the same day twice. */
export type LogResult = ActionResult & { where?: string; same?: string };

/** Who is in the photo, and whether they agreed. Null when that is settled. */
function consentProblem(formData: FormData): string | null {
  return formData.get("showsPeople") === "on" && formData.get("consent") !== "on" ? "Ask the people in the photo first, then tick that they agreed." : null;
}

export async function createActivity(formData: FormData): Promise<LogResult> {
  const profile = await requireProfile();
  const hoursPart = Number(formData.get("hours") || 0);
  const minutesPart = Number(formData.get("minutes") || 0);
  const parsed = activitySchema.safeParse({
    title: formData.get("title"),
    date: formData.get("date"),
    category: formData.get("category"),
    description: formData.get("description"),
    durationMinutes: hoursPart * 60 + minutesPart,
    location: formData.get("location"),
    participationType: formData.get("participationType"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the details and try again." };
  const log = parsed.data;

  // Everyone who came is on the log, so nobody has to write it again from memory.
  const who = formData.get("who");
  const people = who === "others" ? z.array(z.uuid()).max(200).safeParse([...new Set(formData.getAll("people").map(String))]) : null;
  if (who !== "me" && who !== "others") return { ok: false, message: "Say who was there: just you, or other members too." };
  if (people && (!people.success || !people.data.length)) return { ok: false, message: "Tick the members who took part, or choose “Just me”." };

  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (hasFile) {
    const problem = consentProblem(formData);
    if (problem) return { ok: false, message: problem };
  }

  const supabase = await createClient();
  if (formData.get("sameIsFine") !== "yes") {
    const { data: twin } = await supabase.from("activities").select("title").eq("created_by", profile.id).eq("date", log.date).eq("category", log.category).limit(1).maybeSingle();
    if (twin) return { ok: false, same: twin.title, message: `You already logged “${twin.title}” on ${shortDate(log.date)}. If this is something else, save it too.` };
  }

  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      committee_id: profile.committee_id,
      title: log.title,
      date: log.date,
      category: log.category,
      description: log.description,
      duration_minutes: log.durationMinutes,
      location: log.location,
      participation_type: log.participationType,
      created_by: profile.id,
      status: "pending",
      lifecycle_status: "logged",
      expected_minutes: log.durationMinutes,
    })
    .select("id")
    .single();
  if (error || !activity) {
    console.error("createActivity insert failed", error?.code, error?.message);
    return { ok: false, message: guardMessage(error, "Your log could not be saved. Nothing is lost: try again.") };
  }

  const { error: participantError } = await supabase.from("activity_participants").insert({
    activity_id: activity.id,
    member_id: profile.id,
    submitted_minutes: log.durationMinutes,
    claimed_minutes: log.durationMinutes,
    approved_minutes: 0,
  });
  if (participantError) {
    // Without this row the log carries no hours, so it is taken back.
    console.error("createActivity participant insert failed", participantError.code, participantError.message);
    await supabase.from("activities").delete().eq("id", activity.id);
    return { ok: false, message: "Your hours could not be saved. Nothing is lost: try again." };
  }

  const evidenceProblem = hasFile ? await storeEvidence(activity.id, formData) : null;

  let teamNote: string | null = null;
  if (people?.data) {
    const { error: peopleError } = await supabase.rpc("set_who_was_there", { p_type: "activity", p_source: activity.id, p_people: people.data });
    teamNote = peopleError ? `Your hours are saved, but the others weren't added: ${guardMessage(peopleError, "try again from your logbook.")}` : `It's in ${people.data.length === 1 ? "1 other logbook" : `${people.data.length} other logbooks`} too.`;
  }

  // "Use this for Awareness Month too": the same record becomes a draft piece of evidence.
  let awarenessNote: string | null = null;
  if (formData.get("countForAwareness") === "on") {
    const kind = formData.get("awarenessKind") === "individual_outreach" ? "individual_outreach" : "team_activity";
    awarenessNote =
      (await addActivityToAwareness({ supabase, profile, activity: { id: activity.id, ...log }, kind, photo: hasFile ? (file as File) : null })) ??
      "It's also in your Awareness evidence as a draft: check the caption, then mark it ready.";
    revalidatePath("/awareness", "layout");
  }

  await notify(supabase, { kind: "log.recorded", committeeId: profile.committee_id, memberName: profile.full_name, title: log.title, activityId: activity.id, hasEvidence: hasFile && !evidenceProblem });
  const totals = await myTotals(supabase, profile.id, profile.committee_id);
  if (passedSendPoint(totals.all - log.durationMinutes, totals.all)) {
    await notify(supabase, { kind: "log.send_point", committeeId: profile.committee_id, memberId: profile.id, hours: Math.floor(totals.all / 60) });
    awarenessNote = [awarenessNote, `You have now logged ${Math.floor(totals.all / 60)} hours. IOU asks for your record every ${SEND_AT_HOURS}, so let your chair know.`].filter(Boolean).join(" ");
  }
  if (log.category === COMMITTEE_WORK && totals.committeeWork > COMMITTEE_WORK_LIMIT * 60) awarenessNote = [awarenessNote, `That is more than ${COMMITTEE_WORK_LIMIT} hours of committee work this semester, and IOU gives up to ${COMMITTEE_WORK_LIMIT}.`].filter(Boolean).join(" ");
  refreshLogs();
  const message = [evidenceProblem ? `Saved, but the evidence wasn't attached: ${evidenceProblem}` : hasFile ? "Saved to your logbook." : "Saved to your logbook. Add a photo or file when you have one: IOU asks for it.", teamNote, awarenessNote].filter(Boolean).join(" ");
  return { ok: true, message, where: `/activities?message=${encodeURIComponent(message)}` };
}

/** Minutes logged altogether, and on committee work this semester. */
async function myTotals(supabase: Awaited<ReturnType<typeof createClient>>, me: string, committee: string) {
  const [{ data: rows }, { data: term }] = await Promise.all([
    supabase.from("activity_participants").select("claimed_minutes, activities!inner(category, date)").eq("member_id", me),
    supabase.from("committees").select("semester_start, semester_end").eq("id", committee).maybeSingle(),
  ]);
  const logs = (rows ?? []) as unknown as { claimed_minutes: number; activities: { category: string; date: string } }[];
  const sum = (list: typeof logs) => list.reduce((n, l) => n + l.claimed_minutes, 0);
  return { all: sum(logs), committeeWork: term ? sum(logs.filter((l) => l.activities.category === COMMITTEE_WORK && l.activities.date >= term.semester_start && l.activities.date <= term.semester_end)) : 0 };
}

function refreshLogs() {
  revalidatePath("/activities");
  revalidatePath("/admin/activities");
  revalidatePath("/documents");
  revalidatePath("/dashboard");
}

/** Returns null when it worked, or a message the member can act on. */
async function storeEvidence(activityId: string, formData: FormData): Promise<string | null> {
  const problem = consentProblem(formData);
  if (problem) return problem;
  const [supabase, profile] = await Promise.all([createClient(), requireProfile()]);
  const { data: activity } = await supabase.from("activities").select("id, title, committee_id").eq("id", activityId).maybeSingle();
  if (!activity || activity.committee_id !== profile.committee_id) return "That log isn't in your committee.";
  const stored = await storeDocument({
    supabase,
    ownerId: profile.id,
    committeeId: profile.committee_id,
    entityType: "activity",
    entityId: activityId,
    file: formData.get("file") as File,
    uploadKind: "evidence",
    docKind: "evidence",
    caption: activity.title,
    showsPeople: formData.get("showsPeople") === "on",
    consentConfirmed: formData.get("consent") === "on",
    access: "participants",
  });
  return stored.ok ? null : stored.message;
}

/** Add evidence to a log that was saved without it. */
export async function uploadActivityMedia(formData: FormData): Promise<ActionResult> {
  const activityId = z.uuid().safeParse(formData.get("activityId"));
  const file = formData.get("file");
  if (!activityId.success || !(file instanceof File) || !file.size) return { ok: false, message: "Choose a photo or PDF first." };
  const problem = await storeEvidence(activityId.data, formData);
  refreshLogs();
  return problem ? { ok: false, message: problem } : { ok: true, message: "Evidence added." };
}

/** A member takes back a log of their own that has not gone to IOU. The audit trail keeps what it said. */
export async function removeLog(formData: FormData): Promise<ActionResult> {
  const id = z.uuid().safeParse(formData.get("activityId"));
  if (!id.success) return { ok: false, message: "That log was not found." };
  const [supabase, profile] = await Promise.all([createClient(), requireProfile()]);
  const { data, error } = await supabase.from("activities").delete().eq("id", id.data).eq("created_by", profile.id).select("id");
  if (error || !data?.length) return { ok: false, message: guardMessage(error, "Only a log that hasn't gone to IOU can be removed.") };
  refreshLogs();
  return { ok: true, message: "Log removed." };
}

const MOVES = {
  sent: { to: "submitted_to_iou", from: ["logged", "exported"], done: "marked as sent to IOU", none: "Those logs were already sent." },
  reviewed: { to: "iou_reviewed", from: ["submitted_to_iou"], done: "marked as reviewed by IOU", none: "Those logs are not waiting for IOU." },
  unsent: { to: "logged", from: ["submitted_to_iou"], done: "taken back from IOU", none: "Those logs have moved on, so they were left as they are." },
  unreviewed: { to: "submitted_to_iou", from: ["iou_reviewed"], done: "put back to waiting for IOU", none: "Those logs have moved on, so they were left as they are." },
} as const;
export type Move = keyof typeof MOVES;
/** `ids` are the logs that moved, so the step can be undone. */
export type MoveResult = ActionResult & { move?: Move; ids?: string[] };

const idsIn = (formData: FormData) => z.array(z.uuid()).min(1).max(200).safeParse([...new Set(formData.getAll("activityId").map(String))]);

/**
 * Record where logs have got to with IOU. SCOS doesn't decide on the hours: this
 * writes down what was sent and what came back. The database holds the order and
 * asks for evidence, or a reason, before anything is sent.
 */
export async function moveLogs(formData: FormData): Promise<MoveResult> {
  const admin = await requireAdminProfile();
  const move = z.enum(Object.keys(MOVES) as [Move, ...Move[]]).safeParse(formData.get("move"));
  const ids = idsIn(formData);
  if (!move.success || !ids.success) return { ok: false, message: "Choose at least one log first." };
  const step = MOVES[move.data];
  const supabase = await createClient();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);

  if (move.data === "sent") {
    const has = await evidencedLogs(ids.data);
    const bare = ids.data.filter((id) => !has.has(id)).length;
    if (bare && reason.length < 5) return { ok: false, message: `${bare === 1 ? "One of these has" : `${bare} of these have`} no evidence. Ask for it, or say why there is none.` };
  }
  const { data: moved, error } = await supabase
    .from("activities")
    .update({ lifecycle_status: step.to, ...(move.data === "sent" ? { sent_without_evidence_reason: reason || null } : {}) })
    .in("id", ids.data)
    .eq("committee_id", admin.committee_id)
    .in("lifecycle_status", [...step.from])
    .select("id, title, activity_participants(member_id)");
  if (error) return { ok: false, message: guardMessage(error, "Those logs could not be marked. Try again.") };
  if (!moved?.length) return { ok: false, message: step.none };

  await notifyAll(
    supabase,
    moved.flatMap((a) =>
      (a.activity_participants ?? []).map((p): NotifyEvent => ({ kind: "log.stage", committeeId: admin.committee_id, memberId: p.member_id, title: a.title, activityId: a.id, stage: step.to })),
    ),
  );
  refreshLogs();
  return { ok: true, message: `${moved.length} ${moved.length === 1 ? "log" : "logs"} ${step.done}. ${moved.length === 1 ? "The member has" : "Members have"} been told.`, move: move.data, ids: moved.map((a) => a.id) };
}

/** Ask the people on logs without evidence to add some. Nobody is asked twice for one log in a day. */
export async function askForEvidence(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const ids = idsIn(formData);
  if (!ids.success) return { ok: false, message: "Choose at least one log first." };
  const supabase = await createClient();
  const [{ data: logs }, has] = await Promise.all([
    supabase.from("activities").select("id, title, created_by").in("id", ids.data).eq("committee_id", admin.committee_id).in("lifecycle_status", ["draft", "logged", "exported"]),
    evidencedLogs(ids.data),
  ]);
  const bare = (logs ?? []).filter((l) => !has.has(l.id) && l.created_by !== admin.id);
  if (!bare.length) return { ok: false, message: "Those logs already have evidence, or they are your own." };
  const { data: asked } = await supabase
    .from("audit_log")
    .select("entity_id")
    .eq("action", "evidence.request")
    .in("entity_id", bare.map((l) => l.id))
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  const already = new Set((asked ?? []).map((a) => a.entity_id));
  const fresh = bare.filter((l) => !already.has(l.id));
  if (!fresh.length) return { ok: false, message: "They were asked in the last day. Give them a little time." };

  await notifyAll(supabase, fresh.map((l): NotifyEvent => ({ kind: "evidence.requested", committeeId: admin.committee_id, memberId: l.created_by, title: l.title, activityId: l.id })));
  await Promise.all(fresh.map((l) => recordAudit({ actorId: admin.id, action: "evidence.request", entityType: "activities", entityId: l.id, committeeId: admin.committee_id, subjectId: l.created_by, meta: { title: l.title } })));
  return { ok: true, message: `Asked for evidence on ${fresh.length} ${fresh.length === 1 ? "log" : "logs"}.` };
}
