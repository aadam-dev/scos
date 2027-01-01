"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { storeGeneratedDocument } from "@/lib/documents";
import { longDate, plainDate } from "@/lib/dates";
import { buildReportPackWorkbook } from "@/lib/export/report-pack";
import { buildSemesterWorkbook } from "@/lib/export/semester-record";
import { notify } from "@/lib/notify";
import { requireOfficerProfile } from "@/lib/officer";
import { guardMessage } from "@/lib/ops";
import { renderReportPackPdf } from "@/lib/pdf/report-pack";
import { buildSemesterRecord } from "@/lib/pdf/semester-record";
import { requireProfile } from "@/lib/profile";
import { loadPack } from "@/lib/report-pack";
import type { ClosedSemester, SemesterFigures } from "@/lib/semester";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const SAVED = "The semester is closed, but its record could not be filed. Use “File the record” below.";

/** The chair, the secretary, or an officer for any committee. The database checks the same thing again. */
async function mayRun(committeeId: string) {
  const profile = await requireProfile();
  const own = profile.committee_id === committeeId && (profile.role === "chair" || profile.role === "secretary");
  return own || profile.platform_role === "officer" || profile.sandbox_view === "officer" ? profile : null;
}

function refresh() {
  for (const p of ["/admin/semester", "/admin/committee", "/officer/committees", "/activities", "/admin/activities", "/documents", "/dashboard"]) revalidatePath(p);
}

/** Write the semester's record as a PDF and a spreadsheet, and keep both with the committee's files. */
async function fileRecord(s: ClosedSemester & { committee_id: string }, ownerId: string): Promise<boolean> {
  const supabase = await createClient();
  const [{ data: figures, error }, { data: committee }, { data: closer }] = await Promise.all([
    supabase.rpc("semester_record", { p_committee: s.committee_id, p_from: s.starts_on, p_to: s.ends_on }),
    supabase.from("committees").select("name").eq("id", s.committee_id).single(),
    s.closed_by ? supabase.from("profiles").select("full_name").eq("id", s.closed_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (error || !figures || !committee) {
    console.error("[semester record]", error);
    return false;
  }
  const input = { committee: committee.name, from: s.starts_on, to: s.ends_on, closedBy: closer?.full_name ?? "the committee", closedOn: s.closed_at, note: s.note, figures: figures as SemesterFigures };
  try {
    const [pdf, xlsx] = await Promise.all([buildSemesterRecord(input), buildSemesterWorkbook(input)]);
    const base = { supabase, ownerId, committeeId: s.committee_id, entityType: "committee" as const, entityId: s.id, access: "admins" as const, caption: s.name };
    const saved = await Promise.all([
      storeGeneratedDocument({ ...base, name: `Semester record, ${s.name}.pdf`, mime: "application/pdf", bytes: new Uint8Array(pdf), docKind: "report_pdf" }),
      storeGeneratedDocument({ ...base, name: `Semester logbook, ${s.name}.xlsx`, mime: XLSX, bytes: new Uint8Array(xlsx), docKind: "export" }),
    ]);
    return saved.every((x) => x.ok);
  } catch (e) {
    console.error("[semester record]", e);
    return false;
  }
}

export async function closeSemester(formData: FormData): Promise<ActionResult> {
  const committeeId = z.uuid().safeParse(formData.get("committeeId"));
  const profile = committeeId.success ? await mayRun(committeeId.data) : null;
  if (!committeeId.success || !profile) return { ok: false, message: "Only the chair, the secretary or an officer can close a semester." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_semester", { p_committee: committeeId.data, p_note: String(formData.get("note") ?? "").slice(0, 2000) });
  if (error || !data) return { ok: false, message: guardMessage(error, "The semester could not be closed. Try again.") };
  const closed = data as ClosedSemester & { committee_id: string };
  const filed = await fileRecord(closed, profile.id);
  await notify(supabase, { kind: "semester.closed", committeeId: committeeId.data, name: closed.name });
  refresh();
  return { ok: filed, message: filed ? `${closed.name} is closed, and its record is filed.` : SAVED };
}

export async function fileSemesterRecord(formData: FormData): Promise<ActionResult> {
  const id = z.uuid().safeParse(formData.get("semesterId"));
  const supabase = await createClient();
  const { data } = id.success ? await supabase.from("committee_semesters").select("*").eq("id", id.data).maybeSingle() : { data: null };
  const profile = data ? await mayRun(data.committee_id) : null;
  if (!data || !profile) return { ok: false, message: "That semester was not found." };
  const filed = await fileRecord(data, profile.id);
  refresh();
  return filed ? { ok: true, message: "The record is filed." } : { ok: false, message: "The record could not be filed. Try again." };
}

const dates = z.object({ committeeId: z.uuid(), from: z.iso.date("Choose the first day."), to: z.iso.date("Choose the last day.") });

export async function setSemester(formData: FormData): Promise<ActionResult> {
  const parsed = dates.safeParse({ committeeId: formData.get("committeeId"), from: formData.get("from"), to: formData.get("to") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Choose both days." };
  if (!(await mayRun(parsed.data.committeeId))) return { ok: false, message: "Only the chair, the secretary or an officer can start a semester." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_semester", { p_committee: parsed.data.committeeId, p_start: parsed.data.from, p_end: parsed.data.to });
  if (error) return { ok: false, message: guardMessage(error, "The dates could not be saved. Try again.") };
  refresh();
  return { ok: true, message: `The semester runs from ${plainDate(parsed.data.from)} to ${plainDate(parsed.data.to)}.` };
}

export async function reopenSemester(formData: FormData): Promise<ActionResult> {
  await requireOfficerProfile();
  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_semester", { p_semester: String(formData.get("semesterId") ?? ""), p_reason: String(formData.get("reason") ?? "") });
  if (error) return { ok: false, message: guardMessage(error, "The semester could not be reopened. Try again.") };
  refresh();
  return { ok: true, message: "The semester is open again." };
}

/** Officers keep a copy of the report pack as it stood today. */
export async function fileReportPack(formData: FormData): Promise<ActionResult> {
  const profile = await requireOfficerProfile();
  if (profile.platform_role !== "officer") return { ok: false, message: "Only SC officers can file the report pack." };
  const supabase = await createClient();
  let name: string;
  try {
    const { pack, problem } = await loadPack(supabase, { from: String(formData.get("from") ?? ""), to: String(formData.get("to") ?? "") });
    if (problem) return { ok: false, message: problem };
    name = `Report pack, ${pack.period.from} to ${pack.period.to}`;
    const input = { pack, preparedBy: profile.full_name, generatedAt: longDate(new Date()) };
    const [pdf, xlsx] = await Promise.all([renderReportPackPdf(input), buildReportPackWorkbook(input)]);
    const base = { supabase, ownerId: profile.id, committeeId: null, entityType: "programme" as const, entityId: crypto.randomUUID(), access: "officers" as const, caption: pack.running ? "Filed while the semester was running" : null };
    const saved = await Promise.all([
      storeGeneratedDocument({ ...base, name: `${name}.pdf`, mime: "application/pdf", bytes: new Uint8Array(pdf), docKind: "report_pdf" }),
      storeGeneratedDocument({ ...base, name: `${name}.xlsx`, mime: XLSX, bytes: new Uint8Array(xlsx), docKind: "export" }),
    ]);
    if (!saved.every((x) => x.ok)) return { ok: false, message: "The copy could not be filed. Try again." };
    await recordAudit({ actorId: profile.id, action: "export.report_pack", entityType: "report_pack", meta: { ...pack.period, format: "pdf" } });
  } catch (e) {
    console.error("[file report pack]", e);
    return { ok: false, message: "The copy could not be filed. Try again." };
  }
  revalidatePath("/officer/report");
  revalidatePath("/documents");
  return { ok: true, message: "Filed. Both files are in Documents." };
}

const CALENDAR = "/profile#calendar";
export async function setCalendarLink(formData: FormData) {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_calendar_feed", { p_on: formData.get("on") === "yes" });
  if (error) console.error("[calendar link]", error.message);
  revalidatePath("/profile");
  redirect(CALENDAR);
}
