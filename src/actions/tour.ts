"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/profile";

export async function saveTourProgress(input: {
  tourId: string;
  stepId: string;
  event: "step" | "completed" | "dismissed";
}) {
  const profile = await getCurrentProfile();
  if (!profile) return;

  const supabase = await createClient();
  const next = {
    ...(profile.tour_progress ?? {}),
    [input.tourId]: {
      stepId: input.stepId,
      event: input.event,
      updatedAt: new Date().toISOString(),
    },
  };

  await supabase.from("profiles").update({ tour_progress: next }).eq("id", profile.id);
}
