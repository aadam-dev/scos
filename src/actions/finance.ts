"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireFinanceProfile } from "@/lib/profile";
import { storeDocument } from "@/lib/documents";
import { dbFailure, guardMessage } from "@/lib/ops";
import { checkUpload, looksLike, WRONG_CONTENT } from "@/lib/security/uploads";
import { CURRENCY } from "@/lib/money";
import { localFrom, moneyFrom, rememberRate } from "@/lib/rates";
import type { ActionResult } from "@/lib/types";

const financeSchema = z.object({
  entryType: z.enum(["in", "out"]),
  amount: z.number("Write the amount.").positive("The amount has to come to at least one cent in dollars."),
  campaign: z.string().trim().min(2, "Name the campaign or purpose."),
  note: z.string().trim().optional(),
  fundingLine: z.uuid().optional(),
});

/**
 * Add a ledger entry for the caller's committee.
 * Allowed: chair, secretary, or position=treasurer. Officers remain read-only via RLS.
 */
export async function addFinanceEntry(formData: FormData): Promise<ActionResult> {
  const profile = await requireFinanceProfile();
  const local = localFrom(formData);
  if (local === false) return { ok: false, message: "Fill in the exchange rate." };
  const money = moneyFrom(formData, "amount", local);
  const parsed = financeSchema.safeParse({
    entryType: formData.get("entryType"),
    amount: money?.usd,
    campaign: formData.get("campaign"),
    note: formData.get("note") || undefined,
    fundingLine: (formData.get("entryType") === "out" && formData.get("fundingLine")) || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the entry fields." };
  }

  const receipt = formData.get("receipt");
  const hasReceipt = receipt instanceof File && receipt.size > 0;
  if (hasReceipt) {
    // Check before posting, so a wrong file never leaves a half-finished entry.
    const checked = checkUpload(receipt, "evidence");
    if (!checked.ok) return { ok: false, message: checked.message };
    if (!looksLike(new Uint8Array(await receipt.arrayBuffer()), checked.mime)) return { ok: false, message: WRONG_CONTENT };
  }

  let receiptProblem: string | null = null;
  try {
    const supabase = await createClient();
    let fundingId: string | null = null;
    if (parsed.data.fundingLine) {
      const { data: line } = await supabase.from("funding_lines").select("request_id").eq("id", parsed.data.fundingLine).maybeSingle();
      if (!line) return { ok: false, message: "That budget line isn't open any more. Reload the page." };
      fundingId = line.request_id;
    }
    const { data: entry, error } = await supabase.from("finance_entries").insert({
      committee_id: profile.committee_id,
      campaign: parsed.data.campaign,
      entry_type: parsed.data.entryType,
      amount: parsed.data.amount,
      currency: CURRENCY,
      local_currency: local?.currency ?? null,
      local_amount: money?.local ?? null,
      rate: local?.rate ?? null,
      funding_id: fundingId,
      funding_line_id: parsed.data.fundingLine ?? null,
      note: parsed.data.note ?? null,
      created_by: profile.id,
    }).select("id").single();
    if (error?.code === "P0001") return { ok: false, message: guardMessage(error, "Could not add the entry.") };
    if (error || !entry) return dbFailure(error, "Could not add the entry.");
    await rememberRate(supabase, local);
    if (hasReceipt) {
      const stored = await storeDocument({ supabase, ownerId: profile.id, committeeId: profile.committee_id, entityType: "finance_entry", entityId: entry.id, file: receipt, uploadKind: "evidence", docKind: "evidence" });
      if (!stored.ok) receiptProblem = stored.message;
    }
    await notify(supabase, {
      kind: "finance.posted",
      committeeId: profile.committee_id,
      label: parsed.data.campaign,
      amount: `${parsed.data.entryType === "in" ? "+" : "−"}${CURRENCY} ${parsed.data.amount.toFixed(2)}`,
    });
  } catch {
    return { ok: false, message: "Could not add the entry right now." };
  }

  revalidatePath("/finance");
  revalidatePath("/funding", "layout");
  revalidatePath("/dashboard");
  return { ok: true, message: receiptProblem ? `Entry added, but not its receipt: ${receiptProblem}` : "Entry added to the ledger." };
}

/** Attach a receipt to an entry already in the ledger. */
export async function addReceipt(formData: FormData): Promise<ActionResult> {
  const profile = await requireFinanceProfile();
  const entryId = String(formData.get("entryId") || "");
  const file = formData.get("file");
  if (!z.uuid().safeParse(entryId).success || !(file instanceof File) || !file.size) return { ok: false, message: "Choose a photo or PDF of the receipt first." };

  const supabase = await createClient();
  const { data: entry } = await supabase.from("finance_entries").select("id").eq("id", entryId).eq("committee_id", profile.committee_id).maybeSingle();
  if (!entry) return { ok: false, message: "That entry isn't in your committee's ledger." };

  const stored = await storeDocument({ supabase, ownerId: profile.id, committeeId: profile.committee_id, entityType: "finance_entry", entityId: entry.id, file, uploadKind: "evidence", docKind: "evidence" });
  if (!stored.ok) return stored;
  revalidatePath("/finance");
  revalidatePath("/dashboard");
  return { ok: true, message: "Receipt added." };
}
