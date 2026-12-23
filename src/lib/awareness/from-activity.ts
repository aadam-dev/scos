import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureAwarenessReport } from "@/actions/awareness-builder";
import { storeDocument } from "@/lib/documents";
import { currentCycle } from "./load";
import { effectiveDeadline } from "./deadline";

/** The cycle a logbook entry can count towards right now, if any. */
export async function openCycleFor(supabase: SupabaseClient, committeeId: string) {
  const cycle = await currentCycle(supabase);
  if (!cycle) return null;
  const { data: report } = await supabase
    .from("awareness_reports")
    .select("status, deadline_override")
    .eq("cycle_id", cycle.id)
    .eq("committee_id", committeeId)
    .maybeSingle();
  if (report && !["draft", "returned"].includes(report.status)) return null;
  const due = effectiveDeadline(cycle.deadline, report?.deadline_override ?? null);
  if (due && new Date(due).getTime() < Date.now()) return null;
  return cycle;
}

/**
 * Count a logbook activity as Awareness evidence, so nothing is typed twice.
 * Saved as a draft: the member checks the caption and photo consent before it
 * goes into the report. Hours stay in the logbook's own approval flow.
 */
export async function addActivityToAwareness(input: {
  supabase: SupabaseClient;
  profile: { id: string; committee_id: string };
  activity: { id: string; title: string; date: string; description: string; location: string; participationType: string };
  kind: "team_activity" | "individual_outreach";
  photo: File | null;
}): Promise<string | null> {
  const { supabase, profile, activity } = input;
  const cycle = await openCycleFor(supabase, profile.committee_id);
  if (!cycle) return "No Awareness Month is open for your committee.";
  const kind = input.kind === "individual_outreach" && !cycle.allow_individual ? "team_activity" : input.kind;

  const { data: entry, error } = await supabase
    .from("awareness_entries")
    .insert({
      cycle_id: cycle.id,
      committee_id: profile.committee_id,
      author_id: profile.id,
      kind,
      title: activity.title,
      happened_on: activity.date,
      description: activity.description,
      place: activity.participationType === "virtual" ? null : activity.location,
      platform: activity.participationType === "virtual" ? activity.location : null,
      linked_activity_id: activity.id,
      status: "draft",
    })
    .select("id")
    .single();
  if (error || !entry) return "The activity was logged, but couldn't be added to Awareness Month.";
  await ensureAwarenessReport(cycle.id);

  if (input.photo && input.photo.size > 0 && input.photo.type.startsWith("image/")) {
    const stored = await storeDocument({
      supabase,
      ownerId: profile.id,
      committeeId: profile.committee_id,
      entityType: "awareness_entry",
      entityId: entry.id as string,
      file: input.photo,
      uploadKind: "image",
      docKind: "image",
      caption: activity.title,
      sort: 0,
    });
    if (!stored.ok) return `Added to Awareness Month, but the photo wasn't copied: ${stored.message}`;
  }
  return null;
}
