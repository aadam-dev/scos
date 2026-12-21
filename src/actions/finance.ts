"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireFinanceProfile } from "@/lib/profile";
import { dbFailure } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const financeSchema = z.object({
  entryType: z.enum(["in", "out"]),
  amount: z.coerce.number().positive("Amount must be greater than zero."),
  currency: z.string().trim().length(3, "Use a 3-letter currency code.").transform((v) => v.toUpperCase()),
  campaign: z.string().trim().min(2, "Name the campaign or purpose."),
  note: z.string().trim().optional(),
});

/**
 * Add a ledger entry for the caller's committee.
 * Allowed: chair, secretary, or position=treasurer. Officers remain read-only via RLS.
 */
export async function addFinanceEntry(formData: FormData): Promise<ActionResult> {
  const profile = await requireFinanceProfile();
  const parsed = financeSchema.safeParse({
    entryType: formData.get("entryType"),
    amount: formData.get("amount"),
    currency: formData.get("currency") || "GHS",
    campaign: formData.get("campaign"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the entry fields." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.from("finance_entries").insert({
      committee_id: profile.committee_id,
      campaign: parsed.data.campaign,
      entry_type: parsed.data.entryType,
      amount: parsed.data.amount,
      currency: parsed.data.currency,
      note: parsed.data.note ?? null,
      created_by: profile.id,
    });
    if (error) return dbFailure(error, "Could not add the entry.");
    await notify(supabase, {
      kind: "finance.posted",
      committeeId: profile.committee_id,
      label: parsed.data.campaign,
      amount: `${parsed.data.entryType === "in" ? "+" : "−"}${parsed.data.currency} ${parsed.data.amount.toFixed(2)}`,
    });
  } catch {
    return { ok: false, message: "Could not add the entry right now." };
  }

  revalidatePath("/finance");
  return { ok: true, message: "Entry added to the ledger." };
}
