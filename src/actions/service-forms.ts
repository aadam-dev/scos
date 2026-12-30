"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Resend } from "resend";
import { z } from "zod";
import { hashLink, isLinkKey, newLinkKey } from "@/lib/awareness/judge-link";

import { notify } from "@/lib/notify";
import { guardMessage } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { allowRequest, clientIp } from "@/lib/security/rate-limit";
import { exactHours, GRADES } from "@/lib/service-form";
import { signatureFrom } from "@/lib/signature";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const text = (f: FormData, name: string) => String(f.get(name) ?? "").trim();
const fail = (message: string): ActionResult => ({ ok: false, message });
const grade = z.enum(Object.keys(GRADES) as [keyof typeof GRADES, ...(keyof typeof GRADES)[]]);
const grades = z.object({ relation: grade, learning: grade, quality: grade });
const readGrades = (f: FormData) => grades.safeParse({ relation: f.get("grade_relation"), learning: f.get("grade_learning"), quality: f.get("grade_quality") });
const id = z.uuid();

function refresh() {
  for (const path of ["/service-forms", "/officer/forms", "/admin/service-forms"]) revalidatePath(path, "layout");
  revalidatePath("/activities");
  revalidatePath("/dashboard");
}

const common = {
  student_number: z.string().min(2, "Add your IOU student ID number.").max(40),
  country: z.string().min(2, "Add the country.").max(80),
  city: z.string().min(2, "Add the city.").max(80),
  job_description: z.string().min(20, "Say a little more about the work you did.").max(1200, "Keep the job description under 1,200 letters."),
};
const committeeForm = z.object(common);
const outsideForm = z.object({
  ...common,
  organisation: z.string().min(2, "Add the organisation's name.").max(200),
  work_type: z.enum(["online", "ground", "both"], "Say whether it was online or on the ground."),
  starts_on: z.iso.date("Choose the day it started."),
  ends_on: z.iso.date("Choose the day it ended."),
  hours: z.coerce.number().min(0.25, "Say how many hours you worked.").max(1000),
  supervisor_name: z.string().min(2, "Add your supervisor's name.").max(120),
  supervisor_email: z.email("Check your supervisor's email address.").max(254),
}).refine((v) => v.starts_on <= v.ends_on, "It has to end on or after the day it started.");

/** The link goes to the supervisor and to nobody else, so a student can't sign their own form. */
async function emailLink(to: string, supervisor: string, student: string, organisation: string, key: string) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return false;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.RESEND_FROM_EMAIL,
    to,
    subject: `Community service form to sign for ${student}`,
    text: `Assalaamu alaikum ${supervisor},\n\n${student}, a student at International Open University, says you supervised their volunteer work at ${organisation}. Their university asks the supervisor to grade the work and sign a short form.\n\nRead and sign it here. It takes about two minutes, and you don't need an account:\n${site}/sign/${key}\n\nThe link is for you only and works for 30 days. Please don't forward it, not even to the student.\n\nIf you don't know this student or didn't supervise them, open the link and send the form back, or ignore this email.\n\nSCOS, for IOU Student Committees`,
  });
  if (error) console.error("[service-forms] link not emailed:", error.message);
  return !error;
}

export async function sendServiceForm(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const kind = formData.get("kind") === "outside" ? "outside" : "committee";
  const old = text(formData, "formId");
  if (old && !id.safeParse(old).success) return fail("That form was not found.");
  const supabase = await createClient();
  const base = { student_number: text(formData, "student_number"), country: text(formData, "country"), city: text(formData, "city"), job_description: text(formData, "job_description") };
  let formId: string;

  if (kind === "committee") {
    const parsed = committeeForm.safeParse(base);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
    const logs = z.array(id).min(1, "Choose at least one log for the form.").max(200).safeParse([...new Set(formData.getAll("log").map(String))]);
    if (!logs.success) return fail(logs.error.issues[0]?.message ?? "Choose at least one log.");
    const { data, error } = await supabase.rpc("send_service_form", { p_form: old || null, p_kind: kind, p_details: parsed.data, p_logs: logs.data });
    if (error || !data) return fail(guardMessage(error, "The form wasn't sent. Nothing is lost: try again."));
    formId = data as string;
    const { data: sent } = await supabase.from("service_forms").select("minutes").eq("id", formId).single();
    // The database has checked who is sending. A member can't write to the officers in any other way.
    await notify(createAdminClient(), { kind: "form.sent", formId, name: profile.full_name, hours: exactHours(sent?.minutes ?? 0) });
    refresh();
    redirect(`/service-forms/${formId}?message=${encodeURIComponent("Sent to the SC Officer. You'll be told when it's signed.")}`);
  }

  const parsed = outsideForm.safeParse({ ...base, organisation: text(formData, "organisation"), work_type: formData.get("work_type"), starts_on: text(formData, "starts_on"), ends_on: text(formData, "ends_on"), hours: text(formData, "hours"), supervisor_name: text(formData, "supervisor_name"), supervisor_email: text(formData, "supervisor_email") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  // SCOS writes to people outside it here, so nobody can do it often.
  const [mine, theirs] = await Promise.all([allowRequest(`form-link:member:${profile.id}`, 6, 86_400), allowRequest(`form-link:to:${parsed.data.supervisor_email.toLowerCase()}`, 6, 86_400)]);
  if (!mine || !theirs) return fail("That's as many forms as can be emailed in a day. Try again tomorrow.");
  const key = newLinkKey();
  const { hours: worked, ...details } = parsed.data;
  const { data, error } = await supabase.rpc("send_service_form", { p_form: old || null, p_kind: kind, p_details: { ...details, minutes: Math.round(worked * 60) }, p_logs: [], p_link_hash: hashLink(key) });
  if (error || !data) return fail(guardMessage(error, "The form wasn't sent. Nothing is lost: try again."));
  formId = data as string;
  const mailed = await emailLink(details.supervisor_email, details.supervisor_name, profile.full_name, details.organisation, key);
  refresh();
  redirect(`/service-forms/${formId}?message=${encodeURIComponent(mailed ? `Emailed to ${details.supervisor_name}. You'll be told when it's signed.` : "The form is saved, but the email didn't go. Press “Send the email again”.")}`);
}

/** A new link by email. The last one stops working. */
export async function resendFormLink(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const form = id.safeParse(formData.get("formId"));
  if (!form.success) return fail("That form was not found.");
  if (!(await allowRequest(`form-link:member:${profile.id}`, 6, 86_400))) return fail("That's as many emails as can go in a day. Try again tomorrow.");
  const admin = createAdminClient();
  const key = newLinkKey();
  const { data } = await admin.from("service_forms").update({ link_hash: hashLink(key), link_until: new Date(Date.now() + 30 * 86_400_000).toISOString() })
    .eq("id", form.data).eq("member_id", profile.id).eq("kind", "outside").eq("status", "sent").select("supervisor_name, supervisor_email, organisation").maybeSingle();
  if (!data) return fail("This form isn't waiting for a signature.");
  const mailed = await emailLink(data.supervisor_email!, data.supervisor_name!, profile.full_name, data.organisation, key);
  revalidatePath(`/service-forms/${form.data}`);
  return mailed ? { ok: true, message: "Sent again. Only the newest link works." } : fail("The email didn't go. Try again in a few minutes.");
}

const STEPS = {
  withdrawn: "Taken back. Your logs are free to use again.",
  uploaded: "Marked as uploaded. Tell us here when IOU answers.",
  not_uploaded: "Put back to waiting for upload.",
  accepted: "Saved. Your chair or secretary confirms it, and then the hours count.",
  declined: "Saved. Your logs are free again, so you can put it right and send a new form.",
} as const;
export async function reportServiceForm(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const input = z.object({ form: id, step: z.enum(Object.keys(STEPS) as [keyof typeof STEPS, ...(keyof typeof STEPS)[]]), note: z.string().max(600) }).safeParse({ form: formData.get("formId"), step: formData.get("step"), note: text(formData, "note") });
  if (!input.success) return fail("Check what you wrote and try again.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_service_form", { p_form: input.data.form, p_step: input.data.step, p_note: input.data.note || null });
  if (error) return fail(guardMessage(error, "That didn't save. Try again."));
  if (input.data.step === "accepted" && profile.committee_id) await notify(supabase, { kind: "form.to_confirm", committeeId: profile.committee_id, name: profile.full_name });
  refresh();
  return { ok: true, message: STEPS[input.data.step] };
}

export async function confirmServiceForm(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const form = id.safeParse(formData.get("formId"));
  if (!form.success) return fail("That form was not found.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_service_form", { p_form: form.data });
  if (error) return fail(guardMessage(error, "That didn't save. Try again."));
  const { data: f } = await supabase.from("service_forms").select("member_id, committee_id, minutes").eq("id", form.data).single();
  if (f?.committee_id) await notify(supabase, { kind: "form.confirmed", committeeId: f.committee_id, memberId: f.member_id, formId: form.data, hours: exactHours(f.minutes) });
  refresh();
  return { ok: true, message: "Confirmed. The hours now count as reviewed by IOU." };
}

/** Save how the officer signs: their name, the email for the form, and the signature itself. */
export async function saveSignature(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const input = z.object({ name: z.string().min(2, "Add the name to print on forms.").max(120), email: z.email("Check the email to print on forms.").max(254) }).safeParse({ name: text(formData, "sign_name"), email: text(formData, "sign_email") });
  if (!input.success) return fail(input.error.issues[0]?.message ?? "Check the details.");
  const drawn = text(formData, "signature");
  const signature = drawn ? signatureFrom(drawn) : null;
  if (drawn && !signature) return fail("That signature couldn't be read. Clear it and sign again.");
  const supabase = await createClient();
  const { error } = await supabase.from("form_details").upsert({ profile_id: profile.id, sign_name: input.data.name, sign_email: input.data.email, ...(signature ? { signature } : {}), updated_at: new Date().toISOString() });
  if (error) return fail("Your signature wasn't saved. Try again.");
  revalidatePath("/officer/forms", "layout");
  return { ok: true, message: "Saved. Only you can see or use it." };
}

export async function decideServiceForm(formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const input = z.object({ form: id, step: z.enum(["sign", "return", "unsign"]), sentAt: z.string().max(60) }).safeParse({ form: formData.get("formId"), step: formData.get("step"), sentAt: text(formData, "sentAt") });
  if (!input.success) return fail("That form was not found.");
  const { form, step, sentAt } = input.data;
  const given = step === "sign" ? readGrades(formData) : null;
  if (given && !given.success) return fail("Give a grade in all three categories.");
  if (step === "sign" && formData.get("affirm") !== "on") return fail("Tick the statement above your signature first.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_service_form", { p_form: form, p_step: step, p_grades: given?.data ?? null, p_remarks: text(formData, "remarks").slice(0, 600) || null, p_note: text(formData, "note").slice(0, 600) || null, p_sent_at: sentAt || null });
  if (error) return fail(guardMessage(error, "That didn't save. Try again."));
  const { data: f } = await supabase.from("service_forms").select("member_id, committee_id, student_name").eq("id", form).single();
  if (f?.committee_id) await notify(supabase, { kind: step === "sign" ? "form.signed" : "form.returned", committeeId: f.committee_id, memberId: f.member_id, formId: form, note: text(formData, "note").slice(0, 600) || null });
  const { data: next } = await supabase.from("service_forms").select("id").eq("status", "sent").eq("kind", "committee").order("sent_at").limit(1).maybeSingle();
  refresh();
  const said = `${step === "sign" ? "Signed" : "Sent back"}. ${f?.student_name ?? "The student"} has been told.`;
  redirect(`${next && step !== "unsign" ? `/officer/forms/${next.id}` : "/officer/forms"}?message=${encodeURIComponent(next && step !== "unsign" ? `${said} Here is the next one.` : said)}`);
}

/** Somebody without an account, holding the link SCOS emailed them. */
export async function decideOutsideForm(formData: FormData): Promise<ActionResult> {
  const key = String(formData.get("key") ?? "");
  const step = formData.get("step") === "return" ? "return" : "sign";
  if (!isLinkKey(key)) return fail("This link no longer works.");
  if (!(await allowRequest(`sign:ip:${await clientIp()}`, 30, 3600))) return fail("Too many tries. Wait a little and try again.");
  const given = step === "sign" ? readGrades(formData) : null;
  if (given && !given.success) return fail("Give a grade in all three categories.");
  if (step === "sign" && formData.get("affirm") !== "on") return fail("Tick the statement above your signature first.");
  const signature = step === "sign" ? signatureFrom(text(formData, "signature")) : null;
  if (step === "sign" && !signature) return fail("Add your signature first.");
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("decide_outside_form", { p_link_hash: hashLink(key), p_step: step, p_grades: given?.data ?? null, p_remarks: text(formData, "remarks").slice(0, 600), p_name: text(formData, "sign_name").slice(0, 120), p_signature: signature, p_note: text(formData, "note").slice(0, 600) });
  if (error || !data) return fail(guardMessage(error, "That didn't save. Try again."));
  const { data: f } = await admin.from("service_forms").select("member_id, committee_id").eq("id", data as string).single();
  if (f?.committee_id) await notify(admin, { kind: step === "sign" ? "form.signed" : "form.returned", committeeId: f.committee_id, memberId: f.member_id, formId: data as string, note: text(formData, "note").slice(0, 600) || null });
  refresh();
  redirect(`/sign/done?${step === "sign" ? "signed" : "returned"}=1`);
}
