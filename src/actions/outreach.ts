"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { kindOf } from "@/content/hours-guide";
import { notify } from "@/lib/notify";
import { dbFailure, guardMessage } from "@/lib/ops";
import { OPEN_STATUSES, PERSON_KINDS, PERSON_STATUS, VISIT_KINDS, type PersonKind, type PersonStatus, type VisitKind } from "@/lib/outreach";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];
const day = z.iso.date();
const optional = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const field = (f: FormData, name: string) => String(f.get(name) ?? "");

const visitSchema = z.object({
  title: z.string().trim().min(3, "Give the visit a name.").max(120, "Keep the name under 120 letters."),
  kind: z.enum(keys<VisitKind>(VISIT_KINDS)),
  place: optional(160),
  visited_on: day,
  notes: optional(2000),
});

/** What it counts as, how long, and who was there. No kind means no service hours. */
const servedSchema = z.object({ kind: z.string().trim().max(80), hours: z.coerce.number().min(0).max(24, "One visit gives up to 24 hours."), people: z.array(z.uuid()).max(200) })
  .refine((v) => !v.kind || kindOf(v.kind), "Choose what it counts as from the list.")
  .refine((v) => !v.kind || v.hours > 0, "Say how many hours each person gets.")
  .refine((v) => v.people.length > 0, "Tick who from the committee was there. Include yourself if you went.");
const readServed = (f: FormData) => servedSchema.safeParse({ kind: field(f, "serviceKind"), hours: f.get("serviceHours") || 0, people: [...new Set(f.getAll("people").map(String))] });
const servedColumns = (v: z.infer<typeof servedSchema>) => ({ service_kind: v.kind || null, minutes: v.kind ? Math.round(v.hours * 60) : null });

/** Correct who was there, or the hours. Each person's logbook follows. */
export async function changeWhoWasThere(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = z.uuid().safeParse(formData.get("visitId"));
  const served = readServed(formData);
  if (!id.success) return { ok: false, message: "That visit wasn't found." };
  if (!served.success) return { ok: false, message: served.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_visits").update(servedColumns(served.data)).eq("id", id.data).select("id");
  if (error || !data?.length) return { ok: false, message: guardMessage(error, "Only whoever recorded this visit, or an outreach lead, can change it.") };
  const { error: people } = await supabase.rpc("set_who_was_there", { p_type: "visit", p_source: id.data, p_people: served.data.people });
  if (people) return { ok: false, message: guardMessage(people, "The names didn't save. Try again.") };
  revalidatePath("/visits", "layout");
  revalidatePath("/activities");
  redirect(`/visits/${id.data}?saved=1`);
}

export async function recordVisit(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const parsed = visitSchema.safeParse({ title: field(formData, "title"), kind: field(formData, "kind"), place: field(formData, "place"), visited_on: field(formData, "visitedOn"), notes: field(formData, "notes") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const served = readServed(formData);
  if (!served.success) return { ok: false, message: served.error.issues[0]?.message ?? "Check the form." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_visits").insert({ ...parsed.data, ...servedColumns(served.data), committee_id: profile.committee_id, created_by: profile.id }).select("id").single();
  if (error || !data) return error?.code === "P0001" ? { ok: false, message: guardMessage(error, "") } : dbFailure(error, "The visit couldn't be saved. Try again.");
  const { error: people } = await supabase.rpc("set_who_was_there", { p_type: "visit", p_source: data.id, p_people: served.data.people });
  if (people) console.error("[visits] who was there:", people.message);
  revalidatePath("/visits");
  revalidatePath("/activities");
  redirect(`/visits/${data.id}${people ? "?names=missing" : ""}`);
}

export async function removeVisit(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = z.uuid().safeParse(formData.get("visitId"));
  if (!id.success) return { ok: false, message: "That visit wasn't found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_visits").delete().eq("id", id.data).select("id");
  if (error?.code === "23503") return { ok: false, message: "People are recorded under this visit. Remove them first." };
  if (error || !data?.length) return { ok: false, message: "Only whoever recorded a visit, or an outreach lead, can remove it." };
  revalidatePath("/visits");
  redirect("/visits");
}

const rowSchema = z.object({
  name: z.string().trim().min(2, "needs a name").max(120, "has a name that is too long"),
  phone: z.string().trim().max(40, "has a phone number that is too long").regex(/^[+\d\s()./-]*$/, "has a phone number with letters in it"),
  email: z.union([z.literal(""), z.email("has an email that doesn't look right").max(200)]),
  interest: z.string().trim().max(300, "has too much text under interest"),
}).refine((r) => r.phone || r.email, "needs a phone number or an email");

/** Save the sheet: every filled row, or none, so nobody has to work out which ones went in. */
export async function addPeople(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const visit = z.uuid().safeParse(formData.get("visitId"));
  const kind = z.enum(keys<PersonKind>(PERSON_KINDS)).safeParse(formData.get("kind"));
  let raw: unknown;
  try {
    raw = JSON.parse(field(formData, "rows").slice(0, 100_000));
  } catch {
    raw = null;
  }
  if (!visit.success || !kind.success || !Array.isArray(raw)) return { ok: false, message: "Check the sheet and try again." };
  if (!raw.length) return { ok: false, message: "Fill in at least one person." };
  const nextOn = z.union([z.literal("").transform(() => null), day]).safeParse(field(formData, "nextOn"));
  if (!nextOn.success) return { ok: false, message: "Check the follow-up date." };
  if (raw.length > 50) return { ok: false, message: "Save up to 50 people at a time." };
  if (formData.get("agreed") !== "on") return { ok: false, message: "Only record people who agreed to be contacted. Tick the box to confirm." };
  const under18 = formData.get("under18") === "on";
  if (under18 && formData.get("guardian") !== "on") return { ok: false, message: "For anyone under 18, a parent, guardian or their school must agree too." };

  const rows: z.infer<typeof rowSchema>[] = [];
  for (const [i, r] of raw.entries()) {
    if (r && typeof r === "object" && Object.values(r).every((v) => typeof v === "string" && !v.trim())) continue;
    const parsed = rowSchema.safeParse(r);
    if (!parsed.success) return { ok: false, message: `Row ${i + 1} ${parsed.error.issues[0]?.message ?? "isn't right"}.` };
    rows.push(parsed.data);
  }

  if (!rows.length) return { ok: false, message: "Fill in at least one person." };

  const supabase = await createClient();
  const { error } = await supabase.from("outreach_contacts").insert(
    rows.map((r) => ({
      committee_id: profile.committee_id, visit_id: visit.data, collected_by: profile.id, assigned_to: profile.id,
      full_name: r.name, phone: r.phone || null, email: r.email || null, interest: r.interest || null,
      next_on: nextOn.data, kind: kind.data, agreed: true, under_18: under18, guardian_agreed: under18,
    })),
  );
  if (error) return dbFailure(error, "The people couldn't be saved. Nothing was added, so it is safe to try again.");
  revalidatePath("/visits", "layout");
  return { ok: true, message: `${rows.length === 1 ? "1 person" : `${rows.length} people`} saved. You are down to follow up.` };
}

const followSchema = z.object({ id: z.uuid(), status: z.enum(keys<PersonStatus>(PERSON_STATUS)), note: optional(1000), next_on: z.union([z.literal("").transform(() => null), day]) });

export async function followUp(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const parsed = followSchema.safeParse({ id: formData.get("personId"), status: formData.get("status"), note: field(formData, "note"), next_on: field(formData, "nextOn") });
  if (!parsed.success) return { ok: false, message: "Choose how it went, and check the date." };
  const { id, ...rest } = parsed.data;
  const open = OPEN_STATUSES.includes(rest.status);
  const supabase = await createClient();
  const { error } = await supabase.from("outreach_follow_ups").insert({ ...rest, next_on: open ? rest.next_on : null, contact_id: id, created_by: profile.id });
  if (error) return dbFailure(error, "The follow-up couldn't be saved. Try again.");
  revalidatePath("/visits", "layout");
  revalidatePath("/dashboard");
  return { ok: true, message: "Follow-up saved." };
}

const editSchema = z.object({ full_name: z.string().trim().min(2, "Add a name.").max(120), phone: z.string().trim().max(40).regex(/^[+\d\s()./-]*$/, "Use only digits in the phone number.").transform((v) => v || null), email: z.union([z.literal("").transform(() => null), z.email("Check the email address.").max(200)]), interest: optional(300), notes: optional(1000), kind: z.enum(keys<PersonKind>(PERSON_KINDS)) });

export async function editPerson(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = z.uuid().safeParse(formData.get("personId"));
  const parsed = editSchema.safeParse({ full_name: field(formData, "name"), phone: field(formData, "phone"), email: field(formData, "email"), interest: field(formData, "interest"), notes: field(formData, "notes"), kind: formData.get("kind") });
  if (!id.success || !parsed.success) return { ok: false, message: parsed.error?.issues[0]?.message ?? "Check the details." };
  if (!parsed.data.phone && !parsed.data.email) return { ok: false, message: "Keep a phone number or an email, or there is no way to follow up." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_contacts").update(parsed.data).eq("id", id.data).select("id");
  if (error || !data?.length) return { ok: false, message: guardMessage(error, "The details couldn't be saved.") };
  revalidatePath("/visits", "layout");
  return { ok: true, message: "Details saved." };
}

export async function assignPerson(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const parsed = z.object({ id: z.uuid(), to: z.uuid() }).safeParse({ id: formData.get("personId"), to: formData.get("assignedTo") });
  if (!parsed.success) return { ok: false, message: "Choose who will follow up." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_contacts").update({ assigned_to: parsed.data.to }).eq("id", parsed.data.id).select("id");
  if (error || !data?.length) return { ok: false, message: guardMessage(error, "That couldn't be changed. Try again.") };
  // The notice carries no name: it may go out by email.
  if (parsed.data.to !== profile.id) await notify(supabase, { kind: "outreach.assigned", committeeId: profile.committee_id, memberId: parsed.data.to, personId: parsed.data.id });
  revalidatePath("/visits", "layout");
  return { ok: true, message: "Saved. They have been told." };
}

/** Someone asks to be forgotten, or was added by mistake. Their details and follow-ups go for good. */
export async function removePerson(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = z.uuid().safeParse(formData.get("personId"));
  if (!id.success) return { ok: false, message: "That person wasn't found." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("outreach_contacts").delete().eq("id", id.data).select("visit_id");
  if (error || !data?.length) return { ok: false, message: "Only whoever met them, or an outreach lead, can remove someone." };
  revalidatePath("/visits", "layout");
  redirect(`/visits/${data[0]!.visit_id}`);
}
