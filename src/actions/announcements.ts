"use server";

import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile } from "@/lib/profile";
import { dbFailure } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const announcementSchema = z.object({
  scope: z.enum(["committee", "global"]).default("committee"),
  title: z.string().trim().min(3, "Title needs at least 3 characters."),
  body: z.string().trim().min(10, "Message needs at least 10 characters."),
});

/** Chair/secretary posts to their committee; platform officers may post globally. */
export async function createAnnouncement(formData: FormData): Promise<ActionResult> {
  const profile = await requireAdminProfile();
  const parsed = announcementSchema.safeParse({
    scope: formData.get("scope") || "committee",
    title: formData.get("title"),
    body: formData.get("body"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the announcement." };
  }
  if (parsed.data.scope === "global" && profile.platform_role !== "officer") {
    return { ok: false, message: "Only platform officers can post to all committees." };
  }

  try {
    const supabase = await createClient();
    const { data: announcement, error } = await supabase
      .from("announcements")
      .insert({
        scope: parsed.data.scope,
        committee_id: parsed.data.scope === "global" ? null : profile.committee_id,
        title: parsed.data.title,
        body: parsed.data.body,
        created_by: profile.id,
        published_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error) return dbFailure(error, "Could not post the announcement.");
    if (announcement) {
      await notify(supabase, {
        kind: "announcement.published",
        committeeId: parsed.data.scope === "global" ? null : profile.committee_id,
        title: parsed.data.title,
        announcementId: announcement.id,
      });
    }
  } catch {
    return { ok: false, message: "Could not post the announcement right now." };
  }

  revalidatePath("/announcements");
  return { ok: true, message: "Announcement posted." };
}

export async function publishAnnouncement(formData: FormData): Promise<ActionResult> {
  return createAnnouncement(formData);
}
