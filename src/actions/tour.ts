"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/profile";

/** Remember on the account that a guide tour was finished, so it stays ticked on every device. */
export async function saveGuideProgress(slug: string) {
  if (!/^[a-z-]{1,40}$/.test(slug)) return;
  const profile = await getCurrentProfile();
  if (!profile) return;

  const supabase = await createClient();
  await supabase
    .from("profiles")
    .update({
      tour_progress: { ...(profile.tour_progress ?? {}), [slug]: { event: "completed", updatedAt: new Date().toISOString() } },
    })
    .eq("id", profile.id);
}
