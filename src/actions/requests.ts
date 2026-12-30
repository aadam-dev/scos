"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { notify, type NotifyEvent } from "@/lib/notify";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { REQUEST_KINDS, type RequestKind } from "@/lib/requests";
import { rewardTitle } from "@/lib/rewards";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Requests to the SC Officers, All Rep meetings and member rewards. The database decides who may do each one. */
type DbError = { code?: string; message?: string } | null;
const BAD: ActionResult = { ok: false, message: "Something was missing. Reload the page and try again." };
const NOT_OFFICER: ActionResult = { ok: false, message: "Only SC Officers can do this." };
const id = z.uuid();
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function answer(error: DbError, paths: string[], done: string, failed: string): ActionResult {
  if (error) return error.code === "P0001" || error.code === "42501" ? { ok: false, message: error.code === "P0001" ? guardMessage(error, failed) : "You can't do that here." } : dbFailure(error, failed);
  for (const p of paths) revalidatePath(p);
  return { ok: true, message: done };
}
const isOfficer = async () => (await getOfficerProfile())?.platform_role === "officer";

/** A member can't message officers directly, so once the database has accepted the record, SCOS tells them itself. */
async function tellOfficers(event: NotifyEvent) {
  await notify(createAdminClient(), event);
}

const requestSchema = z.object({
  kind: z.enum(["speaker", "issue", "idea"], "Pick what this is about."),
  title: z.string().min(3, "Give it a short title.").max(160, "Keep the title under 160 letters."),
  details: z.string().min(10, "Say a little more, so an officer can answer.").max(4000, "Keep it under 4,000 letters."),
  neededBy: z.union([z.literal(""), z.iso.date()]),
});
const REQUESTS = ["/requests", "/officer/requests", "/dashboard"];

export async function sendRequest(f: FormData): Promise<ActionResult> {
  const input = requestSchema.safeParse({ kind: f.get("kind"), title: str(f, "title"), details: str(f, "details"), neededBy: str(f, "neededBy") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const profile = await requireProfile();
  const r = input.data;
  const urgent = r.kind === "issue" && f.get("urgent") === "on";
  const db = await createClient();
  const { data: requestId, error } = await db.rpc("send_request", { p_kind: r.kind, p_title: r.title, p_details: r.details, p_needed_by: r.neededBy || null, p_urgent: urgent });
  const result = answer(error, REQUESTS, "Sent to the SC Officers. You'll be told when they answer.", "Your request couldn't be sent. Try again.");
  if (result.ok) {
    const { data: committee } = await db.from("committees").select("name").eq("id", profile.committee_id).maybeSingle();
    const committeeName = committee?.name ?? "A committee";
    await tellOfficers(r.kind === "issue" ? { kind: "issue.to_officers", requestId: requestId as string, committeeName, urgent } : { kind: "request.sent", what: REQUEST_KINDS[r.kind as RequestKind].label, committeeName });
  }
  return result;
}

/** An officer takes an issue, or gives it to a colleague. */
export async function takeIssue(f: FormData): Promise<ActionResult> {
  const input = z.object({ request: id, owner: z.union([z.literal(""), id]) }).safeParse({ request: f.get("requestId"), owner: str(f, "owner") });
  if (!input.success) return BAD;
  const me = await getOfficerProfile();
  if (me?.platform_role !== "officer") return NOT_OFFICER;
  const { request, owner } = input.data;
  const { error } = await (await createClient()).rpc("take_issue", { p_request: request, p_owner: owner || null });
  const result = answer(error, [...REQUESTS, `/officer/requests/${request}`], owner && owner !== me.id ? "Given to them. They have been told." : "It's yours.", "That didn't go through. Try again.");
  if (result.ok && owner && owner !== me.id) {
    const about = await issueFacts(request);
    if (about) await tellOfficers({ kind: "issue.to_owner", memberId: owner, requestId: request, committeeName: about.committee, urgent: about.urgent, handed: true });
  }
  return result;
}

async function issueFacts(request: string) {
  const { data } = await createAdminClient().from("officer_requests").select("author_id, owner_id, urgent, committee_id, committees(name)").eq("id", request).maybeSingle();
  const r = data as unknown as { author_id: string | null; owner_id: string | null; urgent: boolean; committee_id: string; committees: { name: string } | null } | null;
  return r && { ...r, committee: r.committees?.name ?? "A committee" };
}

/** A message on an issue, from either side. The other side is told; who said it decides what happens next. */
export async function replyIssue(f: FormData): Promise<ActionResult> {
  const input = z.object({ request: id, body: z.string().max(4000, "Keep it under 4,000 letters."), to: z.enum(["", "looking", "waiting", "solved"]) }).safeParse({ request: f.get("requestId"), body: str(f, "body"), to: str(f, "to") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const profile = await requireProfile();
  const { request, body, to } = input.data;
  const { data: stage, error } = await (await createClient()).rpc("reply_issue", { p_request: request, p_body: body || null, p_to: to || null });
  const result = answer(error, [...REQUESTS, `/requests/${request}`, `/officer/requests/${request}`], stage === "solved" ? "Marked as solved." : "Sent.", "Your message couldn't be sent. Try again.");
  const about = result.ok ? await issueFacts(request) : null;
  if (about) {
    const asOfficer = (await isOfficer()) && about.author_id !== profile.id;
    if (asOfficer && about.author_id) await tellOfficers({ kind: "issue.reply", committeeId: about.committee_id, memberId: about.author_id, requestId: request, to: stage as "looking" | "waiting" | "solved" });
    else if (!asOfficer && stage !== "solved") {
      if (about.owner_id) await tellOfficers({ kind: "issue.to_owner", memberId: about.owner_id, requestId: request, committeeName: about.committee, urgent: about.urgent, handed: false });
      else await tellOfficers({ kind: "issue.to_officers", requestId: request, committeeName: about.committee, urgent: about.urgent });
    }
  }
  return result;
}

export async function withdrawRequest(f: FormData): Promise<ActionResult> {
  const request = id.safeParse(f.get("requestId"));
  if (!request.success) return BAD;
  await requireProfile();
  const { error } = await (await createClient()).rpc("withdraw_request", { p_request: request.data });
  return answer(error, REQUESTS, "Taken back.", "That didn't go through. Try again.");
}

export async function answerRequest(f: FormData): Promise<ActionResult> {
  const input = z.object({ request: id, status: z.enum(["approved", "declined", "answered"]), reply: z.string().max(2000, "Keep the reply under 2,000 letters.") }).safeParse({ request: f.get("requestId"), status: f.get("status"), reply: str(f, "reply") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!(await isOfficer())) return NOT_OFFICER;
  const db = await createClient();
  const { error } = await db.rpc("answer_request", { p_request: input.data.request, p_status: input.data.status, p_reply: input.data.reply });
  const result = answer(error, REQUESTS, "Answered. They have been told.", "Your answer couldn't be saved. Try again.");
  if (result.ok) {
    const { data: r } = await db.from("officer_requests").select("title, author_id, committee_id").eq("id", input.data.request).maybeSingle();
    if (r?.author_id) await notify(db, { kind: "request.answered", committeeId: r.committee_id, memberId: r.author_id, title: r.title, outcome: input.data.status });
  }
  return result;
}

/* ── All Rep meetings ───────────────────────────────────────────────────── */
const REP = ["/officer/all-rep", "/meetings/all-rep", "/rewards"];

const repMeeting = z.object({ title: z.string().min(3, "Give the meeting a name.").max(160), date: z.iso.date("Pick the day."), time: z.string().regex(/^\d{2}:\d{2}$/, "Pick the time."), link: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The link has to start with https://" }).max(500)]), agenda: z.string().max(4000) });
const readRepMeeting = (f: FormData) => repMeeting.safeParse({ title: str(f, "title"), date: str(f, "date"), time: str(f, "time"), link: str(f, "link"), agenda: str(f, "agenda") });

export async function planRepMeeting(f: FormData): Promise<ActionResult> {
  const input = readRepMeeting(f);
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!(await isOfficer())) return NOT_OFFICER;
  const db = await createClient();
  const starts = `${input.data.date}T${input.data.time}:00Z`;
  const { error } = await db.rpc("plan_rep_meeting", { p_title: input.data.title, p_starts: starts, p_link: input.data.link, p_agenda: input.data.agenda });
  const result = answer(error, REP, "Planned. Every member has been told.", "The meeting couldn't be saved. Try again.");
  if (result.ok) await notify(db, { kind: "rep_meeting.planned", title: input.data.title, startsAt: starts });
  return result;
}

export async function changeRepMeeting(f: FormData): Promise<ActionResult> {
  const input = readRepMeeting(f);
  const meeting = id.safeParse(f.get("meetingId"));
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!meeting.success) return BAD;
  if (!(await isOfficer())) return NOT_OFFICER;
  const db = await createClient();
  const starts = `${input.data.date}T${input.data.time}:00Z`;
  const { data: moved, error } = await db.rpc("change_rep_meeting", { p_meeting: meeting.data, p_title: input.data.title, p_starts: starts, p_link: input.data.link, p_agenda: input.data.agenda, p_was: f.get("was") });
  const result = answer(error, REP, moved ? "Saved. Every member has been told the new time." : "Saved.", "The meeting couldn't be saved. Try again.");
  if (result.ok && moved) await notify(db, { kind: "rep_meeting.moved", title: input.data.title, startsAt: starts });
  return result;
}

export async function moveRepMeeting(f: FormData): Promise<ActionResult> {
  const input = z.object({ meeting: id, to: z.enum(["open", "close", "cancel"]) }).safeParse({ meeting: f.get("meetingId"), to: f.get("to") });
  if (!input.success) return BAD;
  if (!(await isOfficer())) return NOT_OFFICER;
  const db = await createClient();
  const { data: m } = await db.from("rep_meetings").select("title, starts_at").eq("id", input.data.meeting).maybeSingle();
  const { error } = await db.rpc("move_rep_meeting", { p_meeting: input.data.meeting, p_to: input.data.to });
  const result = answer(error, REP, { open: "Check-in is open. Show the code on the screen.", close: "Check-in is closed. Everyone who checked in has the hours in their logbook.", cancel: "Meeting removed. Every member has been told." }[input.data.to], "That didn't go through. Try again.");
  if (result.ok && input.data.to === "cancel" && m) await notify(db, { kind: "rep_meeting.removed", title: m.title, startsAt: m.starts_at });
  return result;
}

export async function checkInRepMeeting(f: FormData): Promise<ActionResult> {
  const input = z.object({ meeting: id, code: z.string().min(1, "Type the code from the screen.").max(20) }).safeParse({ meeting: f.get("meetingId"), code: str(f, "code") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  await requireProfile();
  const { error } = await (await createClient()).rpc("check_in_rep_meeting", { p_meeting: input.data.meeting, p_code: input.data.code });
  return answer(error, REP, "You're checked in.", "Check-in didn't go through. Try again.");
}

/* ── Rewards ────────────────────────────────────────────────────────────── */
const REWARD_PATHS = ["/rewards", "/admin/rewards", "/officer/rewards"];

export async function confirmRewardItem(f: FormData): Promise<ActionResult> {
  const input = z.object({ person: id, stage: z.coerce.number().int().min(1).max(2), item: z.enum(["awareness", "role", "active"]), yes: z.enum(["yes", "no"]) }).safeParse({ person: f.get("profileId"), stage: f.get("stage"), item: f.get("item"), yes: f.get("yes") });
  if (!input.success) return BAD;
  await requireProfile();
  const { error } = await (await createClient()).rpc("confirm_reward_item", { p_profile: input.data.person, p_stage: input.data.stage, p_item: input.data.item, p_yes: input.data.yes === "yes" });
  return answer(error, REWARD_PATHS, input.data.yes === "yes" ? "Confirmed." : "Taken back.", "That couldn't be saved. Try again.");
}

export async function claimReward(f: FormData): Promise<ActionResult> {
  const reward = z.string().max(40).safeParse(f.get("reward"));
  if (!reward.success) return BAD;
  const profile = await requireProfile();
  const { error } = await (await createClient()).rpc("claim_reward", { p_reward: reward.data });
  const result = answer(error, REWARD_PATHS, "Sent to the SC Officers. You'll be told when they answer.", "That didn't go through. Try again.");
  if (result.ok) await tellOfficers({ kind: "reward.claimed", memberName: profile.full_name, reward: rewardTitle(reward.data) });
  return result;
}

export async function moveReward(f: FormData): Promise<ActionResult> {
  const input = z.object({ claim: id, to: z.enum(["confirmed", "declined", "sent", "given"]), note: z.string().max(500, "Keep it under 500 letters.") }).safeParse({ claim: f.get("claimId"), to: f.get("to"), note: str(f, "note") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!(await isOfficer())) return NOT_OFFICER;
  const db = await createClient();
  const { to } = input.data;
  const { error } = await db.rpc("move_reward", { p_claim: input.data.claim, p_to: to, p_note: input.data.note });
  const result = answer(error, REWARD_PATHS, { confirmed: "Confirmed. They have been told.", declined: "Declined. They have been told why.", sent: "Marked as sent to IOU.", given: "Marked as given." }[to], "That didn't go through. Try again.");
  if (result.ok) {
    const { data: c } = await db.from("reward_claims").select("profile_id, committee_id, reward").eq("id", input.data.claim).maybeSingle();
    if (c?.profile_id && c.committee_id) await notify(db, { kind: "reward.moved", committeeId: c.committee_id, memberId: c.profile_id, reward: rewardTitle(c.reward), to, note: input.data.note || null });
  }
  return result;
}
