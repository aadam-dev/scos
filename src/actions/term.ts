"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile } from "@/lib/profile";
import { guardMessage } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const rolloverSchema = z.object({
  termLabel: z.string().trim().min(3).max(80),
  newChairId: z.string().uuid().optional().or(z.literal("")),
  newSecretaryId: z.string().uuid().optional().or(z.literal("")),
});

/** Passes the committee to its next chair and secretary. History stays as it is. */
export async function runTermRollover(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  if (!admin.committee_id) {
    return { ok: false, message: "Your account is not attached to a committee." };
  }

  const parsed = rolloverSchema.safeParse({
    termLabel: formData.get("termLabel"),
    newChairId: formData.get("newChairId") || "",
    newSecretaryId: formData.get("newSecretaryId") || "",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  // All of it or none of it: the database appoints, steps the others down and writes the record together.
  const { error } = await (await createClient()).rpc("hand_over", { p_term: parsed.data.termLabel, p_chair: parsed.data.newChairId || null, p_secretary: parsed.data.newSecretaryId || null });
  if (error) return { ok: false, message: guardMessage(error, "The handover didn't go through, so nothing has changed. Try again.") };

  revalidatePath("/admin/handover");
  revalidatePath("/admin/members");
  revalidatePath("/officer");
  return {
    ok: true,
    message: `Handed over for ${parsed.data.termLabel}. The new team can start now.`,
  };
}
