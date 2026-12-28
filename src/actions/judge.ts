"use server";

import { z } from "zod";
import { resolveJudge } from "@/lib/awareness/judge-access";
import { guardMessage } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/types";

const GONE = { ok: false, message: "This link no longer works. Ask the SC officers for a new one." };

/** One score, saved as it is given. The database checks the judge, the report and the closing time again. */
export async function giveScore(key: string, reportId: string, criterion: string, value: number): Promise<ActionResult & { complete?: boolean }> {
  const input = z.object({ key: z.string().max(60), reportId: z.uuid(), criterion: z.string().max(40), value: z.number().int().min(0).max(5) }).safeParse({ key, reportId, criterion, value });
  if (!input.success) return { ok: false, message: "Give a score from 0 to 5." };
  const session = await resolveJudge(input.data.key);
  if (!session) return GONE;
  const { data, error } = await createAdminClient().rpc("judge_score", { p_judge: session.judge.id, p_report: reportId, p_key: criterion, p_value: value });
  if (error) return { ok: false, message: guardMessage(error, "That score wasn't saved. Try again.") };
  return { ok: true, message: "Saved", complete: Boolean(data) };
}

export async function giveComment(key: string, reportId: string, comment: string): Promise<ActionResult> {
  const input = z.object({ key: z.string().max(60), reportId: z.uuid(), comment: z.string().trim().max(1500, "Keep the comment under 1,500 letters.") }).safeParse({ key, reportId, comment });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? "Check the comment." };
  const session = await resolveJudge(input.data.key);
  if (!session) return GONE;
  const { error } = await createAdminClient().rpc("judge_comment", { p_judge: session.judge.id, p_report: reportId, p_comment: input.data.comment });
  if (error) return { ok: false, message: guardMessage(error, "The comment wasn't saved. Try again.") };
  return { ok: true, message: "Saved" };
}
