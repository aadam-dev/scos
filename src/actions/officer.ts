"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email."),
});

/** Name another officer. They become one when they sign in with that address, or at once if they are waiting. */
export async function inviteOfficer(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer) return { ok: false, message: "Only officers can name another officer." };
  const parsed = inviteSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter a valid email." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("name_officer", { p_email: parsed.data.email });
  if (error) return { ok: false, message: guardMessage(error, "That didn't save. Try again.") };
  revalidatePath("/officer");
  return {
    ok: true,
    message: data === "joined"
      ? `${parsed.data.email} is an SC Officer now.`
      : `${parsed.data.email} becomes an SC Officer the first time they sign in with Google. Let them know yourself.`,
  };
}

export async function withdrawOfficerInvite(formData: FormData): Promise<ActionResult> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success || !(await getOfficerProfile())) return { ok: false, message: "That didn't work. Refresh the page and try again." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("officer_invites").delete().eq("id", id.data).is("accepted_at", null).select("id");
  if (error) return dbFailure(error, "That didn't work. Try again.");
  if (!data?.length) return { ok: false, message: "They have already joined, or are no longer on the list." };
  revalidatePath("/officer");
  return { ok: true, message: "Taken off the list." };
}
