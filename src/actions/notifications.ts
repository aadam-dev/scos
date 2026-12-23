"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/profile";
import { MANDATORY_CATEGORIES, NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/lib/notification-categories";
import type { ActionResult } from "@/lib/types";

function revalidateInbox() {
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

/** Mark one notification read, or every unread one when no id is given. RLS keeps it to your own. */
export async function markNotificationsRead(formData: FormData): Promise<void> {
  const profile = await requireProfile();
  const id = String(formData.get("id") || "");
  const supabase = await createClient();
  let query = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", profile.id)
    .is("read_at", null);
  if (id) query = query.eq("id", id);
  await query;
  revalidateInbox();
}

const prefSchema = z.object({
  inApp: z.boolean(),
  email: z.enum(["instant", "daily", "off"]),
});

/** Save every category's choice at once. Mandatory categories are always kept on. */
export async function saveNotificationPreferences(formData: FormData): Promise<ActionResult> {
  const profile = await requireProfile();
  const rows = NOTIFICATION_CATEGORIES.map((category: NotificationCategory) => {
    const mandatory = MANDATORY_CATEGORIES.includes(category);
    const parsed = prefSchema.safeParse({
      inApp: mandatory || formData.get(`${category}:in_app`) === "on",
      email: String(formData.get(`${category}:email`) || "instant"),
    });
    const value = parsed.success ? parsed.data : { inApp: true, email: "instant" as const };
    return {
      user_id: profile.id,
      category,
      in_app: value.inApp,
      email: mandatory && value.email === "off" ? "instant" : value.email,
      updated_at: new Date().toISOString(),
    };
  });

  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert(rows, { onConflict: "user_id,category" });
  if (error) return { ok: false, message: "Could not save your notification settings." };
  revalidatePath("/profile");
  return { ok: true, message: "Notification settings saved." };
}
