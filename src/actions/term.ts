"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile } from "@/lib/profile";
import { guardMessage } from "@/lib/ops";
import { recordAudit } from "@/lib/audit";
import type { ActionResult } from "@/lib/types";

const rolloverSchema = z.object({
  termLabel: z.string().trim().min(3).max(80),
  newChairId: z.string().uuid().optional().or(z.literal("")),
  newSecretaryId: z.string().uuid().optional().or(z.literal("")),
});

/**
 * Archives the current semester context for a committee and optionally promotes
 * the next chair/secretary. Writes an audit_log row. Does not delete history.
 */
export async function runTermRollover(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  if (!admin.committee_id) {
    return { ok: false, message: "Your account is not attached to a committee." };
  }

  const parsed = rolloverSchema.safeParse({
    termLabel: formData.get("termLabel"),
    newChairId: formData.get("newChairId") || "",
    newSecretaryId: formData.get("newSecretaryId") || "",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  const supabase = await createClient();
  const committeeId = admin.committee_id;
  const steps: { id: string; role: "chair" | "secretary" | "member" }[] = [];
  if (parsed.data.newChairId) steps.push({ id: parsed.data.newChairId, role: "chair" });
  if (parsed.data.newSecretaryId) steps.push({ id: parsed.data.newSecretaryId, role: "secretary" });
  // The outgoing officer steps down last, while they still hold the right to appoint.
  const handingOver = Boolean(parsed.data.newChairId) && parsed.data.newChairId !== admin.id && parsed.data.newSecretaryId !== admin.id;
  if (handingOver) steps.push({ id: admin.id, role: "member" });

  for (const step of steps) {
    const { error } = await supabase.rpc("set_member_role", {
      p_profile: step.id,
      p_role: step.role,
      p_position: "none",
      p_reason: `Term rollover: ${parsed.data.termLabel}`,
    });
    if (error) {
      return {
        ok: false,
        message: guardMessage(error, step.role === "member" ? "The new officers are in place, but you couldn't step down. Ask an IOU officer." : `Could not appoint the new ${step.role}.`),
      };
    }
  }

  const audited = await recordAudit({
    actorId: admin.id,
    committeeId,
    action: "term.rollover",
    entityType: "committee",
    entityId: committeeId,
    meta: {
      term_label: parsed.data.termLabel,
      new_chair_id: parsed.data.newChairId || null,
      new_secretary_id: parsed.data.newSecretaryId || null,
    },
  });
  if (!audited) {
    return { ok: false, message: "Roles updated but the audit log write failed. Tell the IOU SC Officer." };
  }

  revalidatePath("/admin/handover");
  revalidatePath("/admin/members");
  revalidatePath("/officer");
  return {
    ok: true,
    message: `Term “${parsed.data.termLabel}” rolled. Incoming officers now hold chair/secretary where set.`,
  };
}

const transferSchema = z.object({
  memberId: z.string().uuid(),
  targetCommitteeId: z.string().uuid(),
});

/** Officers (or chairs of the source committee) move a member to another committee. */
export async function transferMember(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const parsed = transferSchema.safeParse({
    memberId: formData.get("memberId"),
    targetCommitteeId: formData.get("targetCommitteeId"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Pick a member and a destination committee." };
  }

  const supabase = await createClient();
  const { data: member } = await supabase
    .from("profiles")
    .select("id, committee_id, full_name")
    .eq("id", parsed.data.memberId)
    .maybeSingle();

  if (!member) return { ok: false, message: "Member not found." };
  if (admin.platform_role !== "officer" && member.committee_id !== admin.committee_id) {
    return { ok: false, message: "You can only transfer members of your own committee." };
  }

  const { error } = await supabase.rpc("transfer_member", { p_profile: member.id, p_target_committee: parsed.data.targetCommitteeId });
  if (error) return { ok: false, message: guardMessage(error, "Could not transfer the member.") };

  await recordAudit({
    actorId: admin.id,
    committeeId: parsed.data.targetCommitteeId,
    action: "member.transfer",
    entityType: "profile",
    entityId: member.id,
    subjectId: member.id,
    meta: {
      from_committee_id: member.committee_id,
      to_committee_id: parsed.data.targetCommitteeId,
      full_name: member.full_name,
    },
  });

  revalidatePath("/admin/members");
  revalidatePath("/admin/handover");
  return { ok: true, message: `${member.full_name} moved to the new committee.` };
}
