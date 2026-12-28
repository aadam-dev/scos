"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { optionText, prizesSchema } from "@/lib/awareness/prizes";
import { notify } from "@/lib/notify";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Awareness Month prizes. Who may do what, and when, is enforced by the database functions. */
type DbError = { code?: string; message?: string } | null;
const BAD: ActionResult = { ok: false, message: "Something was missing. Reload the page and try again." };
const NOT_OFFICER: ActionResult = { ok: false, message: "Only SC Officers can do this." };
const id = z.uuid();

function answer(error: DbError, done: string, failed: string): ActionResult {
  if (error) return error.code === "P0001" ? { ok: false, message: guardMessage(error, failed) } : dbFailure(error, failed);
  revalidatePath("/officer/awareness/judging");
  revalidatePath("/awareness/results");
  return { ok: true, message: done };
}

interface AwardRow { committee_id: string; profile_id: string | null; place: number; options: string[]; choice: string | null; awareness_judging: { cycle_id: string } | null }
const readAward = async (db: Awaited<ReturnType<typeof createClient>>, award: string) =>
  (await db.from("prize_awards").select("committee_id, profile_id, place, options, choice, awareness_judging(cycle_id)").eq("id", award).maybeSingle()).data as unknown as AwardRow | null;

export async function savePrizes(judgingId: string, prizes: unknown): Promise<ActionResult> {
  const judging = id.safeParse(judgingId);
  const input = prizesSchema.safeParse(prizes);
  if (!judging.success) return BAD;
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Check the prizes." };
  if ((await getOfficerProfile())?.platform_role !== "officer") return NOT_OFFICER;
  const db = await createClient();
  const { error } = await db.rpc("save_prizes", { p_judging: judging.data, p_prizes: input.data });
  return answer(error, "Prizes saved.", "The prizes couldn't be saved. Try again.");
}

export async function namePrizeMember(f: FormData): Promise<ActionResult> {
  const input = z.object({ award: id, person: z.union([z.literal(""), id]) }).safeParse({ award: f.get("awardId"), person: f.get("profileId") ?? "" });
  if (!input.success) return BAD;
  await requireProfile();
  const db = await createClient();
  const { error } = await db.rpc("name_prize_member", { p_award: input.data.award, p_profile: input.data.person || null });
  const result = answer(error, input.data.person ? "Named. They have been told." : "Name removed.", "That couldn't be saved. Try again.");
  if (result.ok && input.data.person) {
    const a = await readAward(db, input.data.award);
    if (a?.awareness_judging) await notify(db, { kind: "prize.named", committeeId: a.committee_id, memberId: input.data.person, cycleId: a.awareness_judging.cycle_id, place: a.place, choose: a.options.length > 1 });
  }
  return result;
}

export async function choosePrize(f: FormData): Promise<ActionResult> {
  const input = z.object({ award: id, choice: z.string().min(1).max(40) }).safeParse({ award: f.get("awardId"), choice: f.get("choice") });
  if (!input.success) return { ok: false, message: "Pick one of the prizes." };
  await requireProfile();
  const { error } = await (await createClient()).rpc("choose_prize", { p_award: input.data.award, p_choice: input.data.choice });
  return answer(error, "Saved. An SC Officer confirms it next.", "Your choice couldn't be saved. Try again.");
}

export async function movePrize(f: FormData): Promise<ActionResult> {
  const input = z.object({ award: id, to: z.enum(["named", "confirmed", "sent", "given"]) }).safeParse({ award: f.get("awardId"), to: f.get("to") });
  if (!input.success) return BAD;
  if ((await getOfficerProfile())?.platform_role !== "officer") return NOT_OFFICER;
  const db = await createClient();
  const { to, award } = input.data;
  const { error } = await db.rpc("move_prize", { p_award: award, p_to: to });
  const result = answer(error, { named: "Opened again, so it can be changed.", confirmed: "Confirmed.", sent: "Marked as sent to IOU.", given: "Marked as given." }[to], "That didn't go through. Try again.");
  if (result.ok && to !== "named") {
    const a = await readAward(db, award);
    if (a?.profile_id && a.choice && a.awareness_judging) await notify(db, { kind: "prize.moved", committeeId: a.committee_id, memberId: a.profile_id, cycleId: a.awareness_judging.cycle_id, prize: optionText(a.choice), to });
  }
  return result;
}
