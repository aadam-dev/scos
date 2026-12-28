"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criteriaSchema, DEFAULT_CRITERIA } from "@/lib/awareness/judging";
import { hashLink, newLinkKey } from "@/lib/awareness/judge-link";
import { notify } from "@/lib/notify";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage } from "@/lib/ops";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/**
 * Running the judging. Every rule (who, when, what needs a reason) is enforced by the
 * database functions; these check the form and put the answer into words.
 */
export type LinkResult = ActionResult & { link?: string; name?: string };
type DbError = { code?: string; message?: string } | null;

const NOT_OFFICER = { ok: false, message: "Only SC officers can run the judging." };
const BAD = { ok: false, message: "Something was missing. Reload the page and try again." };
const id = z.uuid();
const text = (f: FormData, name: string) => String(f.get(name) ?? "").trim();

async function officerClient() {
  const officer = await getOfficerProfile();
  return officer?.platform_role === "officer" ? createClient() : null;
}

function answer(error: DbError, done: string, failed: string): ActionResult {
  if (error) return error.code === "P0001" ? { ok: false, message: guardMessage(error, failed) } : dbFailure(error, failed);
  revalidatePath("/officer/awareness/judging");
  return { ok: true, message: done };
}

export async function startJudging(f: FormData): Promise<ActionResult> {
  const cycle = id.safeParse(f.get("cycleId"));
  if (!cycle.success) return BAD;
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("start_judging", { p_cycle: cycle.data, p_criteria: DEFAULT_CRITERIA });
  return answer(error, "Judging is set up.", "Judging couldn't be set up. Try again.");
}

export async function saveJudgingSetup(f: FormData): Promise<ActionResult> {
  const input = z
    .object({ judging: id, winners: z.coerce.number().int().min(1, "Pick at least one place.").max(50, "Pick 50 places at most."), closes: z.iso.date("Pick the last day to score.") })
    .safeParse({ judging: f.get("judgingId"), winners: f.get("winners"), closes: f.get("closesOn") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("save_judging_setup", { p_judging: input.data.judging, p_winners: input.data.winners, p_closes_at: `${input.data.closes}T23:59:59Z` });
  return answer(error, "Saved.", "That couldn't be saved. Try again.");
}

export async function saveCriteria(judgingId: string, criteria: unknown): Promise<ActionResult> {
  const judging = id.safeParse(judgingId);
  const input = criteriaSchema.safeParse(criteria);
  if (!judging.success) return BAD;
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Check the criteria." };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("save_judging_criteria", { p_judging: judging.data, p_criteria: input.data });
  return answer(error, "Criteria saved.", "The criteria couldn't be saved. Try again.");
}

/** The link is made here and shown once. SCOS keeps only its hash, so it can be replaced but never looked up. */
export async function addJudge(_: LinkResult | null, f: FormData): Promise<LinkResult> {
  const input = z
    .object({ judging: id, name: z.string().trim().min(2, "Write the judge's name.").max(80, "Keep the name under 80 letters."), committee: z.union([z.literal(""), id]) })
    .safeParse({ judging: f.get("judgingId"), name: text(f, "name"), committee: text(f, "committeeId") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const key = newLinkKey();
  const { error } = await db.rpc("add_judge", { p_judging: input.data.judging, p_name: input.data.name, p_profile: null, p_committee: input.data.committee || null, p_link_hash: hashLink(key) });
  const result = answer(error, `${input.data.name} is on the panel.`, "The judge couldn't be added. Try again.");
  return result.ok ? { ...result, link: siteUrl(`/judge/${key}`), name: input.data.name } : result;
}

export async function addOfficerJudge(f: FormData): Promise<ActionResult> {
  const input = z.object({ judging: id, profile: id }).safeParse({ judging: f.get("judgingId"), profile: f.get("profileId") });
  if (!input.success) return { ok: false, message: "Pick an officer." };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("add_judge", { p_judging: input.data.judging, p_name: "", p_profile: input.data.profile, p_committee: null, p_link_hash: null });
  return answer(error, "Added. They score with their own account.", "The officer couldn't be added. Try again.");
}

export async function renewLink(_: LinkResult | null, f: FormData): Promise<LinkResult> {
  const judge = id.safeParse(f.get("judgeId"));
  if (!judge.success) return BAD;
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const key = newLinkKey();
  const { error } = await db.rpc("renew_judge_link", { p_judge: judge.data, p_link_hash: hashLink(key) });
  const result = answer(error, "New link made. The old one no longer works.", "A new link couldn't be made. Try again.");
  return result.ok ? { ...result, link: siteUrl(`/judge/${key}`), name: text(f, "name") } : result;
}

export async function removeJudge(f: FormData): Promise<ActionResult> {
  const judge = id.safeParse(f.get("judgeId"));
  if (!judge.success) return BAD;
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("remove_judge", { p_judge: judge.data, p_reason: text(f, "reason") });
  return answer(error, "Removed.", "The judge couldn't be removed. Try again.");
}

export async function moveJudging(f: FormData): Promise<ActionResult> {
  const input = z.object({ judging: id, to: z.enum(["open", "review", "published"]) }).safeParse({ judging: f.get("judgingId"), to: f.get("to") });
  if (!input.success) return BAD;
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("move_judging", { p_judging: input.data.judging, p_to: input.data.to, p_reason: text(f, "reason") || null });
  const done = { open: "Judging is open.", review: "Done. The ranking is below.", published: "The results are published." }[input.data.to];
  const result = answer(error, done, "That didn't go through. Try again.");
  if (result.ok && input.data.to === "published") {
    const { data } = await db.from("awareness_judging").select("cycle_id, awareness_cycles(title)").eq("id", input.data.judging).maybeSingle();
    const title = (data?.awareness_cycles as unknown as { title: string } | null)?.title;
    if (data && title) await notify(db, { kind: "awareness.results", cycleId: data.cycle_id, title });
  }
  if (result.ok) revalidatePath("/awareness/results");
  return result;
}

export async function changeScore(f: FormData): Promise<ActionResult> {
  const input = z
    .object({ judge: id, report: id, key: z.string().min(1, "Pick what to change.").max(40), value: z.string().regex(/^[0-5]$/, "Pick the new score.").transform(Number), reason: z.string().trim().min(5, "Say why the score is changing.").max(300, "Keep the reason under 300 letters.") })
    .safeParse({ judge: f.get("judgeId"), report: f.get("reportId"), key: f.get("criterion"), value: f.get("value"), reason: f.get("reason") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const v = input.data;
  const { error } = await db.rpc("change_judge_score", { p_judge: v.judge, p_report: v.report, p_key: v.key, p_value: v.value, p_reason: v.reason });
  return answer(error, "Score changed. The reason is kept with it.", "The score couldn't be changed. Try again.");
}

export async function settleTie(f: FormData): Promise<ActionResult> {
  const input = z.object({ judging: id, report: id }).safeParse({ judging: f.get("judgingId"), report: f.get("reportId") });
  if (!input.success) return BAD;
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("settle_tie", { p_judging: input.data.judging, p_report: input.data.report });
  return answer(error, "Placed first of those level.", "The order couldn't be saved. Try again.");
}

export async function setHonour(f: FormData): Promise<ActionResult> {
  const input = z.object({ judging: id, report: id, citation: z.string().trim().max(200, "Keep it under 200 letters.") }).safeParse({ judging: f.get("judgingId"), report: f.get("reportId"), citation: text(f, "citation") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const removing = f.get("remove") === "1";
  if (!removing && input.data.citation.length < 3) return { ok: false, message: "Say what the mention is for." };
  const db = await officerClient();
  if (!db) return NOT_OFFICER;
  const { error } = await db.rpc("set_honour", { p_judging: input.data.judging, p_report: input.data.report, p_citation: removing ? "" : input.data.citation });
  return answer(error, removing ? "Mention removed." : "Mention saved.", "The mention couldn't be saved. Try again.");
}
