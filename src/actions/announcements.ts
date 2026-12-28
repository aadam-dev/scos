"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deliverAfter } from "@/lib/notify";
import { dbFailure, guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Messages to a committee or to everyone. The database decides who may send, read, answer and remind. */
type DbError = { code?: string; message?: string } | null;
const BAD: ActionResult = { ok: false, message: "Something was missing. Reload the page and try again." };
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const id = z.uuid();

function refused(error: DbError, failed: string): ActionResult {
  return error?.code === "P0001" ? { ok: false, message: guardMessage(error, failed) } : error?.code === "42501" ? { ok: false, message: "You can't do that here." } : dbFailure(error, failed);
}
function refresh() {
  for (const p of ["/announcements", "/officer/messages"]) revalidatePath(p, "layout");
  revalidatePath("/dashboard");
}

const message = z
  .object({
    scope: z.enum(["global", "committee"]),
    audience: z.enum(["everyone", "leads", "committees"]),
    committee_ids: z.array(id).max(500),
    ask: z.enum(["none", "confirm", "coming", "answer"]),
    title: z.string().min(3, "Give it a headline.").max(160, "Keep the headline under 160 letters."),
    body: z.string().min(10, "Write a sentence or two.").max(6000, "Keep the message under 6,000 letters."),
    urgent: z.boolean(),
    date: z.union([z.literal(""), z.iso.date("Pick the day.")]),
    time: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/, "Pick the time.")]),
    link: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "The link has to start with https://" }).max(500)]),
    reply_by: z.union([z.literal(""), z.iso.date("Pick the day to reply by.")]),
  })
  .refine((m) => m.ask !== "coming" || (m.date && m.time), "Say which day and time it is, so people know if they can come.")
  .refine((m) => m.audience !== "committees" || m.committee_ids.length > 0, "Choose at least one committee.");

export async function sendAnnouncement(f: FormData): Promise<ActionResult> {
  await requireProfile();
  const input = message.safeParse({
    scope: str(f, "scope"),
    audience: str(f, "audience") || "everyone",
    committee_ids: f.getAll("committee").map(String),
    ask: str(f, "ask") || "none",
    title: str(f, "title"),
    body: str(f, "body"),
    urgent: f.get("urgent") === "on",
    date: str(f, "date"),
    time: str(f, "time"),
    link: str(f, "link"),
    reply_by: str(f, "reply_by"),
  });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const { date, time, ...rest } = input.data;
  const { data, error } = await (await createClient()).rpc("send_announcement", { p: { ...rest, happens_at: rest.ask === "coming" ? `${date}T${time}:00Z` : "" } });
  if (error) return error.code === "23514" ? { ok: false, message: "Check the link and the dates, then try again." } : refused(error, "The message couldn't be sent. Try again.");
  const sent = data as { id: string; emails: string[] };
  deliverAfter(sent.emails);
  refresh();
  redirect(`/announcements/${sent.id}?sent=1`);
}

/** Recorded when someone opens the message itself, not when it lands in their list. */
export async function openAnnouncement(messageId: string): Promise<void> {
  if (!id.safeParse(messageId).success) return;
  const { error } = await (await createClient()).rpc("open_announcement", { p_id: messageId });
  if (!error) refresh();
}

export async function replyToAnnouncement(f: FormData): Promise<ActionResult> {
  const input = z.object({ id, reply: z.enum(["yes", "maybe", "no", "read", "answered"], "Pick one of the answers."), note: z.string().max(1000, "Keep it under 1,000 letters.") }).safeParse({ id: f.get("id"), reply: f.get("reply"), note: str(f, "note") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  const { error } = await (await createClient()).rpc("reply_announcement", { p_id: input.data.id, p_reply: input.data.reply, p_note: input.data.note });
  if (error) return refused(error, "Your answer wasn't saved. Try again.");
  refresh();
  return { ok: true, message: { yes: "See you there.", maybe: "Noted. You can change it any time.", no: "Thanks for letting them know.", read: "Thanks. They can see you've read it.", answered: "Your answer has been sent." }[input.data.reply] };
}

export async function remindAnnouncement(f: FormData): Promise<ActionResult> {
  const input = z.object({ id, committee: z.union([z.literal(""), id]) }).safeParse({ id: f.get("id"), committee: str(f, "committee") });
  if (!input.success) return BAD;
  const { data, error } = await (await createClient()).rpc("remind_announcement", { p_id: input.data.id, p_committee: input.data.committee || null });
  if (error) return refused(error, "The reminder didn't go out. Try again.");
  const sent = data as { people: number; emails: string[] };
  deliverAfter(sent.emails);
  refresh();
  return { ok: true, message: `Reminded ${sent.people} ${sent.people === 1 ? "person" : "people"}.` };
}

export async function withdrawAnnouncement(f: FormData): Promise<ActionResult> {
  const input = id.safeParse(f.get("id"));
  if (!input.success) return BAD;
  const { error } = await (await createClient()).rpc("withdraw_announcement", { p_id: input.data });
  if (error) return refused(error, "It couldn't be withdrawn. Try again.");
  refresh();
  return { ok: true, message: "Withdrawn. Nobody else can open it." };
}
