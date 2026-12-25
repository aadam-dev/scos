"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addActivityToAwareness } from "@/lib/awareness/from-activity";
import { checkUpload } from "@/lib/security/uploads";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import type { ActionResult } from "@/lib/types";

const activitySchema = z.object({
  title: z.string().min(3),
  date: z.string().min(1),
  category: z.string().min(2),
  description: z.string().min(10),
  durationMinutes: z.coerce.number().min(1),
  location: z.string().min(2),
  participationType: z.enum(["on_ground", "virtual"]),
});

export async function createActivity(formData: FormData) {
  const parsed = activitySchema.safeParse({
    title: formData.get("title"),
    date: formData.get("date"),
    category: formData.get("category"),
    description: formData.get("description"),
    durationMinutes: formData.get("durationMinutes"),
    location: formData.get("location"),
    participationType: formData.get("participationType"),
  });

  if (!parsed.success) {
    return redirect("/activities/new?message=Check the activity details and try again.");
  }

  const supabase = await createClient();
  const profile = await requireProfile();

  const { data: activity, error } = await supabase
    .from("activities")
    .insert({
      committee_id: profile.committee_id,
      title: parsed.data.title,
      date: parsed.data.date,
      category: parsed.data.category,
      description: parsed.data.description,
      duration_minutes: parsed.data.durationMinutes,
      location: parsed.data.location,
      participation_type: parsed.data.participationType,
      created_by: profile.id,
      // Members may only insert pending logs (RLS). Hours count from claimed
      // minutes and the lifecycle, as in the offline route.
      status: "pending",
      lifecycle_status: "logged",
      expected_minutes: parsed.data.durationMinutes,
    })
    .select("id")
    .single();

  if (error || !activity) {
    console.error("createActivity insert failed", error?.code, error?.message);
    return redirect("/activities/new?message=Could not submit activity.");
  }

  const { error: participantError } = await supabase.from("activity_participants").insert({
    activity_id: activity.id,
    member_id: profile.id,
    submitted_minutes: parsed.data.durationMinutes,
    claimed_minutes: parsed.data.durationMinutes,
    approved_minutes: 0,
  });
  if (participantError) {
    // Without this row the log carries no hours. Best effort: only chairs and
    // secretaries may delete, so a member may still see the empty log.
    console.error("createActivity participant insert failed", participantError.code, participantError.message);
    await supabase.from("activities").delete().eq("id", activity.id);
    return redirect("/activities/new?message=Could not record your hours. Try again.");
  }

  const file = formData.get("file");
  let hasEvidence = file instanceof File && file.size > 0;
  let evidenceProblem: string | null = null;
  if (hasEvidence) {
    evidenceProblem = await storeActivityMedia(activity.id, file as File);
    hasEvidence = !evidenceProblem;
  }

  // "Count for Awareness Month": the same record becomes a draft piece of evidence.
  let awarenessNote: string | null = null;
  let addedToAwareness = false;
  if (formData.get("countForAwareness") === "on") {
    const kind = formData.get("awarenessKind") === "individual_outreach" ? "individual_outreach" : "team_activity";
    awarenessNote = await addActivityToAwareness({
      supabase,
      profile,
      activity: { id: activity.id, ...parsed.data },
      kind,
      photo: file instanceof File && file.size > 0 ? file : null,
    });
    addedToAwareness = !awarenessNote || awarenessNote.startsWith("Added to Awareness");
  }

  await notify(supabase, {
    kind: "log.recorded",
    committeeId: profile.committee_id,
    memberName: profile.full_name,
    title: parsed.data.title,
    activityId: activity.id,
    hasEvidence,
  });

  revalidatePath("/activities");
  revalidatePath("/admin/activities");
  if (addedToAwareness) revalidatePath("/awareness", "layout");
  const messages = [
    evidenceProblem ? `Activity logged, but the evidence wasn't attached: ${evidenceProblem}` : "Activity logged. Export it when ready for IOU review.",
    awarenessNote ?? (addedToAwareness ? "It's also in your Awareness evidence as a draft: check the caption, then mark it ready." : null),
  ].filter(Boolean);
  return redirect(`/activities?message=${encodeURIComponent(messages.join(" "))}`);
}

/** Returns null on success, or a message the member can act on. */
async function storeActivityMedia(activityId: string, file: File): Promise<string | null> {
  const checked = checkUpload(file, "evidence");
  if (!checked.ok) return checked.message;

  const supabase = await createClient();
  const profile = await requireProfile();

  const { data: activity } = await supabase
    .from("activities")
    .select("id, committee_id, created_by")
    .eq("id", activityId)
    .single();

  if (!activity || activity.committee_id !== profile.committee_id) return "That log isn't in your committee.";

  const storagePath = `${activityId}/${crypto.randomUUID()}.${checked.ext}`;
  const { error: uploadError } = await supabase.storage
    .from("activity-media")
    .upload(storagePath, file, { upsert: false, contentType: checked.mime });

  if (uploadError) return "The evidence didn't upload. Try again on a better connection.";

  const { error } = await supabase.from("activity_media").insert({
    activity_id: activityId,
    storage_path: storagePath,
    public_url: null,
    mime_type: checked.mime,
    uploaded_by: profile.id,
  });
  return error ? "The evidence uploaded but couldn't be attached. Try again." : null;
}

/** Add evidence to a log that was saved without it. */
export async function uploadActivityMedia(formData: FormData): Promise<ActionResult> {
  const activityId = String(formData.get("activityId") || "");
  const file = formData.get("file");
  if (!activityId || !(file instanceof File) || !file.size) return { ok: false, message: "Choose a photo or PDF first." };

  const problem = await storeActivityMedia(activityId, file);
  revalidatePath("/activities");
  revalidatePath("/dashboard");
  return problem ? { ok: false, message: problem } : { ok: true, message: "Evidence added." };
}

/**
 * Record that logs have gone to IOU. SCOS doesn't decide on the hours, so this
 * only moves the stage on; a log already sent is left as it is.
 */
export async function markLogsSent(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const ids = z.array(z.uuid()).min(1).max(200).safeParse([...new Set(formData.getAll("activityId").map(String))]);
  if (!ids.success) return { ok: false, message: "Choose at least one log first." };

  const supabase = await createClient();
  const { data: sent, error } = await supabase
    .from("activities")
    .update({ lifecycle_status: "submitted_to_iou", submitted_to_iou_at: new Date().toISOString() })
    .in("id", ids.data)
    .eq("committee_id", admin.committee_id)
    .in("lifecycle_status", ["logged", "exported"])
    .select("id, title, activity_participants(member_id)");
  if (error) return { ok: false, message: "Those logs could not be marked. Try again." };
  if (!sent?.length) return { ok: false, message: "Those logs were already sent." };

  await Promise.all(
    sent.flatMap((a) =>
      (a.activity_participants ?? []).map((p) =>
        notify(supabase, { kind: "log.stage", committeeId: admin.committee_id, memberId: p.member_id, title: a.title, activityId: a.id, stage: "submitted_to_iou" }),
      ),
    ),
  );
  revalidatePath("/admin/activities");
  revalidatePath("/dashboard");
  return { ok: true, message: `${sent.length} ${sent.length === 1 ? "log" : "logs"} marked as sent. Each member has been told.` };
}
