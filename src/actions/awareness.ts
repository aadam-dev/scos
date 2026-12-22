"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile } from "@/lib/profile";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, parseDate } from "@/lib/ops";
import { canTransition, isLate, type AwarenessReportStatus } from "@/lib/awareness-state";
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

/** "Title | hours" per line -> [{ title, hours }]. */
function parseActivities(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((line) => {
      const [title, hours] = line.split("|").map((part) => part.trim());
      const parsed = Number(hours);
      return { title: title ?? line, hours: Number.isFinite(parsed) ? parsed : null };
    });
}

const reportSchema = z.object({
  cycleId: z.string().uuid(),
  reachPeople: z.coerce.number().int().min(0).default(0),
  fundsCollected: z.coerce.number().min(0).default(0),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()).default("GHS"),
  activities: z.string().default(""),
  lessons: z.string().trim().optional(),
  submit: z.boolean(),
});

/**
 * Committee admin (chair/secretary): save a draft, or submit / resubmit, the committee report
 * for a cycle. RLS only allows edits while the report is draft or returned.
 */
export async function saveAwarenessReport(formData: FormData): Promise<ActionResult> {
  const profile = await requireAdminProfile();
  const parsed = reportSchema.safeParse({
    cycleId: formData.get("cycleId"),
    reachPeople: formData.get("reachPeople") || 0,
    fundsCollected: formData.get("fundsCollected") || 0,
    currency: formData.get("currency") || "GHS",
    activities: String(formData.get("activities") ?? ""),
    lessons: formData.get("lessons") || undefined,
    submit: formData.get("submit") === "on",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the report fields." };
  }
  const activities = parseActivities(parsed.data.activities);
  if (parsed.data.submit) {
    // Submission now goes through the report builder, where the chair signs it off.
    return { ok: false, message: "Send the report from the Awareness report builder so the chair can sign it off." };
  }
  try {
    const supabase = await createClient();
    const { data: cycle, error: cycleError } = await supabase
      .from("awareness_cycles")
      .select("id, deadline")
      .eq("id", parsed.data.cycleId)
      .single();
    if (cycleError || !cycle) return dbFailure(cycleError, "That cycle was not found.");

    const { data: existing } = await supabase
      .from("awareness_reports")
      .select("id, status")
      .eq("cycle_id", cycle.id)
      .eq("committee_id", profile.committee_id)
      .maybeSingle();

    const current = (existing?.status ?? "draft") as AwarenessReportStatus;
    if (current === "accepted" || current === "submitted") {
      return { ok: false, message: `This report is already ${current} and can no longer be edited.` };
    }
    if (current === "returned" && !parsed.data.submit) {
      // RLS only allows a returned report to move forward to submitted, not back to draft.
      return { ok: false, message: "A returned report must be resubmitted. Tick submit and save again." };
    }
    const target: AwarenessReportStatus = parsed.data.submit ? "submitted" : "draft";
    if (existing && current !== target && !canTransition(current, target)) {
      return { ok: false, message: `A ${current} report cannot be changed this way.` };
    }

    const payload = {
      cycle_id: cycle.id,
      committee_id: profile.committee_id,
      status: target,
      activities,
      reach: { people: parsed.data.reachPeople },
      funds: { collected: parsed.data.fundsCollected, currency: parsed.data.currency },
      lessons: parsed.data.lessons ?? null,
    };

    const { error } = existing
      ? await supabase.from("awareness_reports").update(payload).eq("id", existing.id)
      : await supabase.from("awareness_reports").insert(payload);
    if (error) return dbFailure(error, "Could not save the report.");

    if (parsed.data.submit) {
      const { data: saved } = await supabase
        .from("awareness_reports")
        .select("id, committees(name)")
        .eq("cycle_id", cycle.id)
        .eq("committee_id", profile.committee_id)
        .single();
      const committee = Array.isArray(saved?.committees) ? saved?.committees[0] : saved?.committees;
      if (saved) {
        await notify(supabase, {
          kind: "awareness.submitted",
          committeeId: profile.committee_id,
          committeeName: (committee as { name?: string } | null)?.name ?? "A committee",
          reportId: saved.id,
        });
      }
    }

    revalidateAwareness();
    const late = parsed.data.submit && cycle.deadline && isLate(cycle.deadline);
    return {
      ok: true,
      message: parsed.data.submit
        ? late
          ? "Report submitted (after the deadline)."
          : "Report submitted to the officers."
        : "Draft saved.",
    };
  } catch {
    return { ok: false, message: "Could not save the report right now." };
  }
}

/** Convenience: always submit. */
export async function submitAwarenessReport(formData: FormData): Promise<ActionResult> {
  formData.set("submit", "on");
  return saveAwarenessReport(formData);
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

export async function returnAwarenessReport(formData: FormData): Promise<ActionResult> {
  formData.set("decision", "return");
  return reviewAwarenessReport(formData);
}

export async function acceptAwarenessReport(formData: FormData): Promise<ActionResult> {
  formData.set("decision", "accept");
  return reviewAwarenessReport(formData);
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
  const { data: allowed } = await supabase.rpc("hit_rate_limit", {
    bucket: `awareness-nudge:${parsed.data.cycleId}:${parsed.data.reportCommitteeId}`,
    max_hits: 1,
    window_seconds: 20 * 60 * 60,
  });
  if (allowed === false) return { ok: false, message: "This committee was already reminded today." };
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
