"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { cleanLink } from "@/lib/qr-image";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Who may save for the committee is decided in the database. */
export async function saveLink(f: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const title = z.string().trim().min(2).max(60).safeParse(f.get("title"));
  const url = cleanLink(String(f.get("url") ?? ""));
  if (!title.success || !url) return { ok: false, message: "Give the link a short name." };
  const { error } = await (await createClient())
    .from("saved_links")
    .insert({ committee_id: profile.committee_id, owner_id: f.get("whose") === "committee" ? null : profile.id, title: title.data, url });
  if (error) return { ok: false, message: guardMessage(error, "The link couldn't be saved. Try again.") };
  revalidatePath("/qr");
  return { ok: true, message: "Saved." };
}

export async function removeLink(f: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = z.uuid().safeParse(f.get("id"));
  if (!id.success) return { ok: false, message: "That link was not found." };
  const { data, error } = await (await createClient()).from("saved_links").delete().eq("id", id.data).select("id");
  if (error || !data?.length) return { ok: false, message: "The link couldn't be removed." };
  revalidatePath("/qr");
  return { ok: true, message: "Removed." };
}
