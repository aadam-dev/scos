"use server";

import { allowRequest } from "@/lib/security/rate-limit";
import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, guardMessage, parseDate } from "@/lib/ops";
import { canTransition, type AwarenessReportStatus } from "@/lib/awareness-state";
import type { ActionResult } from "@/lib/types";

function revalidateAwareness() {
  revalidatePath("/officer");
  revalidatePath("/officer/awareness", "layout");
  revalidatePath("/admin/awareness");
  revalidatePath("/awareness", "layout");
}

const cycleSchema = z
  .object({
    title: z.string().trim().min(3, "Give the cycle a title."),
    startsOn: z.string().min(1, "Pick a start date.").refine(parseDate, "Start date is not valid."),
    endsOn: z.string().min(1, "Pick an end date.").refine(parseDate, "End date is not valid."),
    deadline: z.string().min(1, "Set a report deadline.").refine(parseDate, "Deadline is not valid."),
    theme: z.string().trim().max(160).optional(),
    allowIndividual: z.boolean(),
    photoConsentRequired: z.boolean(),
    copyFrom: z.string().uuid().optional(),
  })
  .refine((v) => new Date(v.endsOn) >= new Date(v.startsOn), "End date must be on or after the start date.");

/** Officer: open a new awareness reporting cycle. RLS (is_sc_officer) is the real gate. */
export async function openAwarenessCycle(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer) return { ok: false, message: "Only officers can open awareness cycles." };

  const parsed = cycleSchema.safeParse({
    title: formData.get("title"),
    startsOn: formData.get("startsOn"),
    endsOn: formData.get("endsOn"),
    deadline: formData.get("deadline"),
    theme: formData.get("theme") || undefined,
    // Checkboxes post a hidden "off" first, then "on" when ticked.
    allowIndividual: formData.has("allowIndividual") ? formData.getAll("allowIndividual").includes("on") : true,
    photoConsentRequired: formData.has("photoConsentRequired") ? formData.getAll("photoConsentRequired").includes("on") : true,
    copyFrom: formData.get("copyFrom") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the cycle fields." };
  }

  try {
    const supabase = await createClient();
    // "Same as last time": carry the previous cycle's section structure forward.
    let template: unknown = null;
    if (parsed.data.copyFrom) {
      const { data: previous } = await supabase.from("awareness_cycles").select("template").eq("id", parsed.data.copyFrom).maybeSingle();
      template = previous?.template ?? null;
    }
    const { data: cycle, error } = await supabase
      .from("awareness_cycles")
      .insert({
        title: parsed.data.title,
        starts_on: parsed.data.startsOn,
        ends_on: parsed.data.endsOn,
        deadline: new Date(parsed.data.deadline).toISOString(),
        opened_by: officer.id,
        theme: parsed.data.theme ?? null,
        allow_individual: parsed.data.allowIndividual,
        photo_consent_required: parsed.data.photoConsentRequired,
        ...(template ? { template } : {}),
      })
      .select("id")
      .single();
    if (error || !cycle) return dbFailure(error, "Could not open the cycle. Only platform officers can do this.");
    await notify(supabase, {
      kind: "awareness.cycle_opened",
      cycleId: cycle.id,
      title: parsed.data.title,
      due: new Date(parsed.data.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    });
  } catch {
    return { ok: false, message: "Could not open the cycle right now." };
  }

  revalidateAwareness();
  return { ok: true, message: "Awareness cycle opened." };
}

const reviewSchema = z.object({
  reportId: z.string().uuid(),
  decision: z.enum(["accept", "return"]),
  note: z.string().trim().optional(),
});

/** Officer: accept a submitted report, or return it to the committee with a note. */
export async function reviewAwarenessReport(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer) return { ok: false, message: "Only officers can review awareness reports." };

  const parsed = reviewSchema.safeParse({
    reportId: formData.get("reportId"),
    decision: formData.get("decision"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { ok: false, message: "Invalid review." };
  if (parsed.data.decision === "return" && !parsed.data.note) {
    return { ok: false, message: "Add a note explaining what to fix." };
  }

  const target: AwarenessReportStatus = parsed.data.decision === "accept" ? "accepted" : "returned";

  try {
    const supabase = await createClient();
    const { data: report, error: readError } = await supabase
      .from("awareness_reports")
      .select("id, status, committee_id")
      .eq("id", parsed.data.reportId)
      .single();
    if (readError || !report) return dbFailure(readError, "Report not found.");
    if (!canTransition(report.status as AwarenessReportStatus, target)) {
      return { ok: false, message: `A ${report.status} report cannot be ${target}.` };
    }

    const { error } = await supabase
      .from("awareness_reports")
      .update({
        status: target,
        officer_notes: parsed.data.note ?? null,
        reviewed_by: officer.id,
        reviewed_at: new Date().toISOString(),
        // A returned report goes back to the team and needs a fresh chair sign-off.
        ...(target === "returned"
          ? { internal_status: "compiling", chair_approved_by: null, chair_approved_at: null }
          : {}),
      })
      .eq("id", report.id);
    if (error) return dbFailure(error, "Could not save the review. Only platform officers can do this.");
    await notify(supabase, {
      kind: "awareness.reviewed",
      committeeId: report.committee_id,
      reportId: report.id,
      outcome: target === "accepted" ? "accepted" : "returned",
      note: parsed.data.note ?? null,
    });
  } catch {
    return { ok: false, message: "Could not save the review right now." };
  }

  revalidateAwareness();
  return { ok: true, message: target === "accepted" ? "Report accepted." : "Report returned to the committee." };
}

const nudgeSchema = z.object({ reportCommitteeId: z.string().uuid(), cycleId: z.string().uuid(), message: z.string().trim().max(500).optional() });

/** Officer: remind one committee's chair and secretary. At most once a day per committee. */
export async function nudgeAwarenessCommittee(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer || officer.platform_role !== "officer") return { ok: false, message: "Only SC officers can send reminders." };
  const parsed = nudgeSchema.safeParse({
    reportCommitteeId: formData.get("committeeId"),
    cycleId: formData.get("cycleId"),
    message: formData.get("message") || undefined,
  });
  if (!parsed.success) return { ok: false, message: "Invalid reminder." };
  const supabase = await createClient();
  const allowed = await allowRequest(`awareness-nudge:${parsed.data.cycleId}:${parsed.data.reportCommitteeId}`, 1, 20 * 60 * 60);
  if (!allowed) return { ok: false, message: "This committee was already reminded today." };
  const { data: cycle } = await supabase.from("awareness_cycles").select("title, deadline").eq("id", parsed.data.cycleId).maybeSingle();
  const { data: report } = await supabase
    .from("awareness_reports")
    .select("deadline_override")
    .eq("cycle_id", parsed.data.cycleId)
    .eq("committee_id", parsed.data.reportCommitteeId)
    .maybeSingle();
  const due = report?.deadline_override ?? cycle?.deadline;
  const result = await notify(supabase, {
    kind: "awareness.nudge",
    committeeId: parsed.data.reportCommitteeId,
    cycleTitle: cycle?.title ?? "Awareness Month",
    due: due ? new Date(due).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "soon",
    message: parsed.data.message ?? null,
  });
  if (!result.ok) return { ok: false, message: "The reminder couldn't be sent." };
  revalidateAwareness();
  return { ok: true, message: result.delivered ? "Reminder sent to the chair and secretary." : "No chair or secretary to remind in that committee." };
}

const extendSchema = z.object({
  committeeId: z.string().uuid(),
  cycleId: z.string().uuid(),
  deadline: z.string().refine(parseDate, "Pick a valid date."),
});

/** Officer: give one committee more time. Starts the report if they haven't. */
export async function extendAwarenessDeadline(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer || officer.platform_role !== "officer") return { ok: false, message: "Only SC officers can extend deadlines." };
  const parsed = extendSchema.safeParse({
    committeeId: formData.get("committeeId"),
    cycleId: formData.get("cycleId"),
    deadline: formData.get("deadline"),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Pick a valid date." };
  const supabase = await createClient();
  const deadline = new Date(parsed.data.deadline);
  deadline.setUTCHours(23, 59, 0, 0);
  const iso = deadline.toISOString();
  const { data: existing } = await supabase
    .from("awareness_reports")
    .select("id")
    .eq("cycle_id", parsed.data.cycleId)
    .eq("committee_id", parsed.data.committeeId)
    .maybeSingle();
  const { error } = existing
    ? await supabase.from("awareness_reports").update({ deadline_override: iso }).eq("id", existing.id)
    : await supabase.from("awareness_reports").insert({ cycle_id: parsed.data.cycleId, committee_id: parsed.data.committeeId, status: "draft", deadline_override: iso });
  if (error?.code === "P0001") return { ok: false, message: guardMessage(error, "Pick a later day.") };
  if (error) return dbFailure(error, "Couldn't extend the deadline.");
  const { data: cycle } = await supabase.from("awareness_cycles").select("title").eq("id", parsed.data.cycleId).maybeSingle();
  await notify(supabase, {
    kind: "awareness.deadline_extended",
    committeeId: parsed.data.committeeId,
    cycleTitle: cycle?.title ?? "Awareness Month",
    due: deadline.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  });
  revalidateAwareness();
  return { ok: true, message: "Deadline extended." };
}
