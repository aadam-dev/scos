"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Certificate } from "@/lib/certificate";
import { notify } from "@/lib/notify";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const input = z.object({
  id: z.string().uuid(),
  withdraw: z.enum(["yes", "no"]),
  reason: z.string().trim().max(500).optional(),
});

/** Withdraw or restore a certificate. The database decides who may; the member is told either way. */
export async function setCertificateWithdrawn(formData: FormData): Promise<ActionResult> {
  const parsed = input.safeParse({ id: formData.get("id"), withdraw: formData.get("withdraw"), reason: formData.get("reason") ?? undefined });
  if (!parsed.success) return { ok: false, message: "Keep the reason under 500 letters and try again." };
  const { id, reason } = parsed.data;
  const withdraw = parsed.data.withdraw === "yes";
  if (withdraw && (reason ?? "").length < 3) return { ok: false, message: "Say why it is being withdrawn." };

  const me = await requireProfile();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_certificate_withdrawn", { p_id: id, p_withdrawn: withdraw, p_reason: withdraw ? reason : null });
  if (error || !data) {
    if (error?.code !== "42501") console.error("[certificate] could not be changed", error?.message);
    return { ok: false, message: error?.code === "42501" ? "You can't change this certificate." : "That didn't save. Try again." };
  }
  const cert = data as Certificate;
  if (cert.member_id && cert.committee_id && cert.member_id !== me.id) {
    await notify(supabase, { kind: "certificate.changed", committeeId: cert.committee_id, memberId: cert.member_id, withdrawn: withdraw, reason: withdraw ? (reason ?? null) : null });
  }
  revalidatePath("/admin/certificates");
  revalidatePath("/officer/certificates");
  return { ok: true, message: withdraw ? "Withdrawn. The check page now says so." : "Restored. The check page shows it as genuine again." };
}
