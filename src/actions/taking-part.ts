"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { dbFailure, guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Being away, and being called. The database decides who may do each one. */
const PATHS = ["/taking-part", "/admin/taking-part", "/admin", "/dashboard"];
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

function answer(error: { code?: string; message?: string } | null, done: string, failed: string): ActionResult {
  if (error) return error.code === "P0001" ? { ok: false, message: guardMessage(error, failed) } : dbFailure(error, failed);
  for (const p of PATHS) revalidatePath(p);
  return { ok: true, message: done };
}

export async function setAway(form: FormData): Promise<ActionResult> {
  const me = await requireProfile();
  const person = z.uuid().safeParse(form.get("personId") || me.id);
  const back = form.get("back") === "1";
  const until = z.iso.date().safeParse(form.get("until"));
  if (!person.success) return { ok: false, message: "Reload the page and try again." };
  if (!back && !until.success) return { ok: false, message: "Choose the day you expect to be back." };
  const { error } = await (await createClient()).rpc("set_away", { p_person: person.data, p_until: back ? null : until.data, p_reason: back ? null : text(form, "reason") });
  return answer(error, back ? "Welcome back. Meetings count again from today." : "Saved. Meetings until then won't count.", "That wasn't saved. Try again.");
}

export async function noteContact(form: FormData): Promise<ActionResult> {
  await requireProfile();
  const person = z.uuid().safeParse(form.get("personId"));
  if (!person.success) return { ok: false, message: "Reload the page and try again." };
  const { error } = await (await createClient()).rpc("note_contact", { p_person: person.data, p_note: text(form, "note") });
  return answer(error, "Noted. Nobody will be asked to call them again for two weeks.", "That wasn't saved. Try again.");
}
