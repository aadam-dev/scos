"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { storeDocument } from "@/lib/documents";
import { typedNumber, usd } from "@/lib/money";
import { notify, type NotifyEvent } from "@/lib/notify";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage } from "@/lib/ops";
import { requireFinanceProfile } from "@/lib/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

/** Budgets, the officers' decisions, and the report afterwards. The database decides who may do each step. */
type DbError = { code?: string; message?: string } | null;
const BAD: ActionResult = { ok: false, message: "Something was missing. Reload the page and try again." };
const id = z.uuid();
/** The version of the budget that was on the page, as the database wrote it. */
const seenIn = (f: FormData) => {
  const v = String(f.get("seen") ?? "");
  return /^\d{4}-\d\d-\d\dT[\d:.+Z-]+$/.test(v) ? v : null;
};
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function answer(error: DbError, done: string, failed: string): ActionResult {
  if (error) return error.code === "P0001" ? { ok: false, message: guardMessage(error, failed) } : error.code === "42501" ? { ok: false, message: "You can't do that here." } : dbFailure(error, failed);
  for (const p of ["/funding", "/officer/funding", "/finance", "/dashboard"]) revalidatePath(p, p === "/dashboard" || p === "/finance" ? "page" : "layout");
  return { ok: true, message: done };
}
const isOfficer = async () => (await getOfficerProfile())?.platform_role === "officer";

async function about(requestId: string) {
  const { data } = await createAdminClient().from("funding_requests").select("title, committee_id, asked, approved, sent_by, committees(name)").eq("id", requestId).maybeSingle();
  return data as unknown as { title: string; committee_id: string; asked: number; approved: number | null; sent_by: string | null; committees: { name: string } | null } | null;
}
/** The database has accepted the step, so SCOS sends the news itself: a treasurer can't message officers directly. */
const tell = (event: NotifyEvent) => notify(createAdminClient(), event);

const line = z.object({ item: z.string().trim().min(2, "Name every line of the budget.").max(160), quantity: z.number("Every line needs a number.").positive("Every line needs a number.").max(1_000_000), unit_cost: z.number("Every line needs a price.").positive("Every line needs a price.").max(1_000_000_000) });
const budget = z.object({
  id: z.uuid().nullable(),
  seen: z.string().max(60).nullable(),
  title: z.string().trim().min(3, "Name the programme.").max(160),
  programme_on: z.iso.date("Pick the day of the programme."),
  place: z.string().trim().min(2, "Say where it is.").max(160),
  audience: z.string().trim().min(2, "Say who it is for.").max(300),
  goal: z.string().trim().min(10, "Say a little more about what it should achieve.").max(3000),
  needed_by: z.union([z.literal(""), z.iso.date()]),
  price_currency: z.string().regex(/^[A-Z]{3}$/),
  rate: z.number("Fill in the exchange rate.").positive("Fill in the exchange rate."),
  own_share: z.number().min(0, "What you pay yourselves can't be less than 0."),
  lines: z.array(line).min(1, "Add at least one line to the budget.").max(40, "Keep the budget to 40 lines."),
});
export type BudgetInput = z.input<typeof budget>;

/** Save a draft, or the changes an officer asked for. */
export async function saveBudget(input: BudgetInput): Promise<ActionResult & { id?: string }> {
  const parsed = budget.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BAD.message };
  await requireFinanceProfile();
  const { id: requestId, seen, lines, ...p } = parsed.data;
  const { data, error } = await (await createClient()).rpc("save_funding_request", { p_id: requestId, p, p_lines: lines, p_seen: seen });
  const result = answer(error, "Saved.", "The budget couldn't be saved. Try again.");
  return result.ok ? { ...result, id: data as string } : result;
}

export async function sendBudget(f: FormData): Promise<ActionResult> {
  const request = id.safeParse(f.get("requestId"));
  if (!request.success) return BAD;
  await requireFinanceProfile();
  const { error } = await (await createClient()).rpc("send_funding_request", { p_id: request.data, p_message: str(f, "message").slice(0, 4000) || null, p_seen: seenIn(f) });
  const result = answer(error, "Sent to the SC Officers. You'll be told when they decide.", "It couldn't be sent. Try again.");
  const r = result.ok ? await about(request.data) : null;
  if (r) await tell({ kind: "funding.sent", requestId: request.data, title: r.title, committeeName: r.committees?.name ?? "A committee", amount: usd(r.asked) });
  return result;
}

export async function withdrawBudget(f: FormData): Promise<ActionResult> {
  const request = id.safeParse(f.get("requestId"));
  if (!request.success) return BAD;
  await requireFinanceProfile();
  const { error } = await (await createClient()).rpc("withdraw_funding_request", { p_id: request.data });
  return answer(error, "Done.", "That didn't go through. Try again.");
}

export async function decideFunding(f: FormData): Promise<ActionResult> {
  const input = z.object({ request: id, to: z.enum(["approved", "question", "declined", "reopen"]), note: z.string().max(4000) }).safeParse({ request: f.get("requestId"), to: f.get("to"), note: str(f, "note") });
  if (!input.success) return BAD;
  if (!(await isOfficer())) return { ok: false, message: "Only SC Officers decide on funding." };
  const { request, to, note } = input.data;
  const lines: Record<string, number> = {};
  if (to === "approved")
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("line-")) continue;
      const n = v === "" ? 0 : typedNumber(v);
      if (!id.safeParse(k.slice(5)).success || !Number.isFinite(n) || n < 0) return { ok: false, message: "Check the approved amounts." };
      lines[k.slice(5)] = Math.round(n * 100) / 100;
    }
  const { data, error } = await (await createClient()).rpc("decide_funding", { p_id: request, p_to: to, p_lines: to === "approved" ? lines : null, p_note: note || null, p_seen: seenIn(f) });
  const done = { approved: `Approved: ${usd(Number(data ?? 0))}. The committee has been told.`, question: "Sent. The committee has been told.", declined: "Declined. The committee has been told why.", reopen: "The decision is open again. The committee has been told." }[to];
  const result = answer(error, done, "Your decision couldn't be saved. Try again.");
  const r = result.ok ? await about(request) : null;
  if (r) await tell({ kind: "funding.decided", committeeId: r.committee_id, requestId: request, title: r.title, outcome: to, reduced: to === "approved" && Number(r.approved) < Number(r.asked), amount: r.approved === null ? null : usd(r.approved), note: note || null });
  return result;
}

export async function confirmFunding(f: FormData): Promise<ActionResult> {
  const input = z.object({ request: id, on: z.iso.date("Pick the day it arrived."), amount: z.number("Write the amount as a number.").positive("Write how much arrived.") }).safeParse({ request: f.get("requestId"), on: str(f, "on"), amount: typedNumber(str(f, "amount")) });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  await requireFinanceProfile();
  const { error } = await (await createClient()).rpc("funding_received", { p_id: input.data.request, p_on: input.data.on, p_amount: input.data.amount, p_seen: seenIn(f) });
  return answer(error, "Added to your ledger.", "That couldn't be saved. Try again.");
}

export async function sendFundingReport(f: FormData): Promise<ActionResult> {
  const input = z
    .object({ request: id, report: z.string().min(10, "Say what happened.").max(4000), people: z.union([z.literal(""), z.coerce.number("Write the number of people as a number.").int().min(0).max(1_000_000)]) })
    .safeParse({ request: f.get("requestId"), report: str(f, "report"), people: str(f, "people") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  await requireFinanceProfile();
  const { request, report, people } = input.data;
  const { error } = await (await createClient()).rpc("report_funding", { p_id: request, p_report: report, p_people: people === "" ? null : people });
  const result = answer(error, "Report sent to the SC Officers.", "The report couldn't be sent. Try again.");
  const r = result.ok ? await about(request) : null;
  if (r) await tell({ kind: "funding.reported", requestId: request, title: r.title, committeeName: r.committees?.name ?? "A committee" });
  return result;
}

export async function reviewFundingReport(f: FormData): Promise<ActionResult> {
  const input = z
    .object({ request: id, accept: z.enum(["yes", "no"]), returned: z.number("Write the amount as a number.").min(0), note: z.string().max(4000) })
    .safeParse({ request: f.get("requestId"), accept: f.get("accept"), returned: str(f, "returned") ? typedNumber(str(f, "returned")) : 0, note: str(f, "note") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!(await isOfficer())) return { ok: false, message: "Only SC Officers check a report." };
  const { request, accept, returned, note } = input.data;
  const { error } = await (await createClient()).rpc("review_funding_report", { p_id: request, p_accept: accept === "yes", p_returned: returned, p_note: note || null });
  const result = answer(error, accept === "yes" ? "Finished. The committee has been told." : "Sent back. The committee has been told what is missing.", "That couldn't be saved. Try again.");
  const r = result.ok ? await about(request) : null;
  if (r) await tell({ kind: "funding.decided", committeeId: r.committee_id, requestId: request, title: r.title, outcome: accept === "yes" ? "closed" : "report_returned", reduced: false, amount: null, note: [note, accept === "yes" && returned > 0 ? `${usd(returned)} went back to IOU and is in your ledger.` : ""].filter(Boolean).join(" ") || null });
  return result;
}

export async function setFundingPot(f: FormData): Promise<ActionResult> {
  const input = z.object({ half: z.string().regex(/^\d{4}-S[12]$/), amount: z.number("Write the amount as a number.").min(0).max(1_000_000_000), note: z.string().max(500) }).safeParse({ half: f.get("half"), amount: typedNumber(str(f, "amount")), note: str(f, "note") });
  if (!input.success) return { ok: false, message: input.error.issues[0]?.message ?? BAD.message };
  if (!(await isOfficer())) return { ok: false, message: "Only SC Officers set the funds." };
  const { error } = await (await createClient()).rpc("set_funding_pot", { p_half: input.data.half, p_amount: input.data.amount, p_note: input.data.note || null });
  return answer(error, "Saved.", "The funds couldn't be saved. Try again.");
}

/** A quote before the decision, or a photo from the day for the report. */
export async function addFundingFile(f: FormData): Promise<ActionResult> {
  const profile = await requireFinanceProfile();
  const request = id.safeParse(f.get("requestId"));
  const file = f.get("file");
  if (!request.success || !(file instanceof File) || !file.size) return { ok: false, message: "Choose a photo or PDF first." };
  const supabase = await createClient();
  const { data } = await supabase.from("funding_requests").select("id").eq("id", request.data).eq("committee_id", profile.committee_id).in("status", ["draft", "sent", "question", "approved", "received"]).maybeSingle();
  if (!data) return { ok: false, message: "Files can't be added to this request now." };
  const stored = await storeDocument({ supabase, ownerId: profile.id, committeeId: profile.committee_id, entityType: "funding_request", entityId: request.data, file, uploadKind: "evidence", docKind: "document" });
  if (!stored.ok) return stored;
  revalidatePath("/funding", "layout");
  return { ok: true, message: "File added." };
}
