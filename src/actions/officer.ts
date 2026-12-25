"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email."),
});

/** Record who is to become an officer (RLS: platform officers only). The programme then grants the role. */
export async function inviteOfficer(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer) return { ok: false, message: "Only officers can invite other officers." };

  const parsed = inviteSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter a valid email." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("officer_invites")
      .insert({ email: parsed.data.email.toLowerCase(), invited_by: officer.id });
    if (error) {
      if (error.code === "23505") return { ok: false, message: "That email already has an open invite." };
      return dbFailure(error, "Could not record the invite. Only platform officers can do this.");
    }
  } catch {
    return { ok: false, message: "Could not record the invite right now." };
  }

  revalidatePath("/officer");
  return {
    ok: true,
    message: `${parsed.data.email} is on the list. Tell them yourself: SCOS does not email this invitation.`,
  };
}
