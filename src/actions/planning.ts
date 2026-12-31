"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { guardMessage } from "@/lib/ops";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import type { ActionResult } from "@/lib/types";
import { queueCommitteeEmail } from "@/lib/email";
import { shortDate } from "@/lib/dates";
import { notify } from "@/lib/notify";

const planningSchema = z.object({
  title: z.string().min(3),
  category: z.string().min(2),
  description: z.string().min(5),
  status: z.enum(["idea", "planned", "scheduled", "active", "completed", "archived"]),
  targetDate: z.string().optional(),
  location: z.string().optional(),
  expectedMinutes: z.coerce.number().min(0).optional(),
  ownerId: z.uuid().optional(),
});

export async function createPlanningItem(formData: FormData) {
  const parsed = planningSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    description: formData.get("description"),
    status: formData.get("status") || "planned",
    targetDate: formData.get("targetDate") || undefined,
    location: formData.get("location") || undefined,
    expectedMinutes: formData.get("expectedMinutes") || undefined,
    ownerId: formData.get("ownerId") || undefined,
  });

  if (!parsed.success) {
    return redirect("/admin/planning?message=Check planning details.");
  }

  const supabase = await createClient();
  const profile = await requireAdminProfile();
  let ownerId = profile.id;
  if (parsed.data.ownerId) {
    const { data: owner } = await supabase.from("profiles").select("id").eq("id", parsed.data.ownerId).eq("committee_id", profile.committee_id).eq("membership_status", "active").maybeSingle();
    if (!owner) return redirect("/admin/planning?message=Choose an owner from your committee.");
    ownerId = owner.id;
  }
  const { error } = await supabase.from("planning_items").insert({
    committee_id: profile.committee_id,
    title: parsed.data.title,
    category: parsed.data.category,
    description: parsed.data.description,
    status: parsed.data.status,
    target_date: parsed.data.targetDate || null,
    location: parsed.data.location || null,
    expected_minutes: parsed.data.expectedMinutes ?? null,
    created_by: profile.id,
    owner_id: ownerId,
  });

  if (error) {
    return redirect("/admin/planning?message=Could not create plan item.");
  }

  if (ownerId !== profile.id) await notify(supabase, { kind: "task.assigned", committeeId: profile.committee_id, memberId: ownerId, titles: [parsed.data.title], due: parsed.data.targetDate ? shortDate(parsed.data.targetDate) : null });

  await queueCommitteeEmail({
    committeeId: profile.committee_id,
    template: "planned_activity_created",
    subject: `SCOS: Planned Activity - ${parsed.data.title}`,
    payload: {
      title: parsed.data.title,
      date: parsed.data.targetDate,
      location: parsed.data.location,
    },
  });

  revalidatePath("/admin/planning");
  revalidatePath("/planning");
  return redirect("/admin/planning?message=Planning item created.");
}

export async function updatePlanningItemStatus(formData: FormData) {
  const itemId = String(formData.get("itemId") || "");
  const status = String(formData.get("status") || "");

  if (!itemId || !["idea", "planned", "scheduled", "active", "completed", "archived"].includes(status)) {
    return redirect("/admin/planning?message=Invalid status update.");
  }

  const supabase = await createClient();
  const profile = await requireAdminProfile();

  const { error } = await supabase
    .from("planning_items")
    .update({ status })
    .eq("id", itemId)
    .eq("committee_id", profile.committee_id);

  if (error) {
    return redirect("/admin/planning?message=Could not update status.");
  }

  revalidatePath("/admin/planning");
  revalidatePath("/planning");
  return redirect("/admin/planning?message=Status updated.");
}

/** The person looking after a task starts it, finishes it or opens it again. The database checks it is theirs. */
export async function moveMyTask(formData: FormData): Promise<ActionResult> {
  const input = z.object({ item: z.uuid(), to: z.enum(["active", "completed"]) }).safeParse({ item: formData.get("itemId"), to: formData.get("to") });
  if (!input.success) return { ok: false, message: "Reload the page and try again." };
  await requireProfile();
  const { error } = await (await createClient()).rpc("move_my_task", { p_item: input.data.item, p_status: input.data.to });
  if (error) return { ok: false, message: guardMessage(error, "That didn't save. Try again.") };
  for (const path of ["/planning", "/admin/planning", "/dashboard"]) revalidatePath(path);
  return { ok: true, message: input.data.to === "completed" ? "Done." : "Started." };
}
