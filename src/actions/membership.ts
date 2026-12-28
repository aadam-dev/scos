"use server";

import { POSITIONS } from "@/content/hours-guide";
import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdminProfile } from "@/lib/profile";
import { recordAudit } from "@/lib/audit";
import { guardMessage } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

const rosterSchema = z.object({
  email: z.email().max(254),
  fullName: z.string().max(120).optional(),
  suggestedRole: z.enum(["chair", "secretary", "member"]).default("member"),
  notes: z.string().max(1000).optional(),
});

const requestSchema = z.object({
  committeeId: z.string().uuid(),
  message: z.string().min(40).max(2000),
  positions: z.array(z.enum(POSITIONS)).length(2).refine((p) => p[0] !== p[1]),
});

export async function addRosterInvite(formData: FormData) {
  const parsed = rosterSchema.safeParse({
    email: String(formData.get("email") || "").trim().toLowerCase(),
    fullName: String(formData.get("fullName") || "").trim() || undefined,
    suggestedRole: String(formData.get("suggestedRole") || "member"),
    notes: String(formData.get("notes") || "").trim() || undefined,
  });

  if (!parsed.success) {
    return redirect("/admin/members?message=Check roster invite details.");
  }

  const supabase = await createClient();
  const profile = await requireAdminProfile();

  const { error } = await supabase.from("committee_roster").upsert(
    {
      committee_id: profile.committee_id,
      email: parsed.data.email,
      full_name: parsed.data.fullName ?? null,
      suggested_role: parsed.data.suggestedRole,
      status: "invited",
      invited_by: profile.id,
      notes: parsed.data.notes ?? null,
      claimed_by: null,
      claimed_at: null,
    },
    { onConflict: "committee_id,email" },
  );

  if (error) {
    return redirect("/admin/members?message=Could not save roster invite.");
  }

  revalidatePath("/admin/members");
  return redirect("/admin/members?message=Roster invite saved.");
}

export async function revokeRosterInvite(formData: FormData) {
  const rosterId = String(formData.get("rosterId") || "");
  if (!rosterId) return redirect("/admin/members?message=Missing roster row.");

  const supabase = await createClient();
  const profile = await requireAdminProfile();

  await supabase
    .from("committee_roster")
    .update({ status: "revoked" })
    .eq("id", rosterId)
    .eq("committee_id", profile.committee_id);

  revalidatePath("/admin/members");
  return redirect("/admin/members?message=Roster invite revoked.");
}

export async function requestCommitteeMembership(formData: FormData) {
  const parsed = requestSchema.safeParse({
    committeeId: String(formData.get("committeeId") || ""),
    message: String(formData.get("message") || "").trim(),
    positions: formData.getAll("positions"),
  });

  if (!parsed.success) {
    return redirect("/membership?message=Choose a committee, write a few sentences about yourself, and pick two different positions.");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("membership_status, committee_id")
    .eq("id", user.id)
    .single();

  if (!profile || profile.membership_status !== "pending_review" || profile.committee_id) {
    return redirect("/membership?message=You already have committee access or a request in progress.");
  }

  const { error } = await supabase.from("membership_requests").upsert(
    {
      committee_id: parsed.data.committeeId,
      user_id: user.id,
      status: "pending",
      message: parsed.data.message,
      positions: parsed.data.positions,
      reviewed_by: null,
      reviewed_at: null,
    },
    { onConflict: "committee_id,user_id" },
  );

  if (error) {
    return redirect("/membership?message=Could not submit request.");
  }

  const { data: applicant } = await supabase.from("profiles").select("full_name").eq("id", user.id).single();
  await notify(supabase, {
    kind: "membership.requested",
    committeeId: parsed.data.committeeId,
    applicantName: applicant?.full_name || "A new applicant",
  });

  revalidatePath("/membership");
  revalidatePath("/admin/members");
  return redirect("/membership?message=Request submitted. Your chair or secretary will review it.");
}

export async function reviewMembershipRequest(formData: FormData) {
  const requestId = String(formData.get("requestId") || "");
  const decision = String(formData.get("decision") || "");

  if (!z.string().uuid().safeParse(requestId).success || !["approved", "rejected"].includes(decision)) {
    return redirect("/admin/intake?message=Invalid review action.");
  }

  const supabase = await createClient();
  const admin = await requireAdminProfile();

  const { data: request } = await supabase
    .from("membership_requests")
    .select("id, user_id, committee_id")
    .eq("id", requestId)
    .maybeSingle();

  // The database checks who may decide, that the request is still open, and records it.
  const { error } = await supabase.rpc("decide_membership_request", { p_request: requestId, p_approve: decision === "approved" });
  if (error || !request) {
    return redirect(`/admin/intake?message=${encodeURIComponent(guardMessage(error, "The request couldn't be decided. Try again."))}`);
  }

  await notify(supabase, {
    kind: "membership.decided",
    committeeId: request.committee_id,
    memberId: request.user_id,
    approved: decision === "approved",
  });
  await recordAudit({
    actorId: admin.id,
    committeeId: request.committee_id,
    action: decision === "approved" ? "member.approved" : "member.rejected",
    entityType: "profile",
    entityId: request.user_id,
    subjectId: request.user_id,
  });
  revalidatePath("/admin/members");
  revalidatePath("/admin/intake");
  revalidatePath("/dashboard");
  revalidatePath("/membership");
  return redirect(`/admin/intake?message=Request ${decision}.`);
}

const statusSchema = z.object({
  memberId: z.string().uuid(),
  status: z.enum(["active", "suspended", "former"]),
  reason: z.string().trim().max(500).optional(),
});

/** Suspend, reinstate, or remove someone from the committee. Rules live in `set_member_status`. */
export async function setMemberStatus(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const parsed = statusSchema.safeParse({ memberId: formData.get("memberId"), status: formData.get("status"), reason: formData.get("reason") ?? undefined });
  if (!parsed.success) return { ok: false, message: "Check the form." };
  const supabase = await createClient();
  const { data: member } = await supabase.from("profiles").select("full_name, committee_id").eq("id", parsed.data.memberId).maybeSingle();
  const { data: done, error } = await supabase.rpc("set_member_status", {
    p_profile: parsed.data.memberId,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? null,
  });
  if (error) return { ok: false, message: guardMessage(error, "The membership couldn't be changed. Try again.") };
  await recordAudit({
    actorId: admin.id,
    committeeId: member?.committee_id ?? admin.committee_id,
    action: `member.${done as "suspended" | "reinstated" | "offboarded"}`,
    entityType: "profile",
    entityId: parsed.data.memberId,
    subjectId: parsed.data.memberId,
    meta: { reason: parsed.data.reason ?? null },
  });
  revalidatePath("/admin/members");
  const name = member?.full_name ?? "The member";
  return {
    ok: true,
    message:
      done === "suspended"
        ? `${name} is suspended and can no longer see committee records.`
        : done === "offboarded"
          ? `${name} has been removed from the committee. Their past records stay.`
          : `${name} is a member again.`,
  };
}

const roleSchema = z.object({
  memberId: z.string().uuid(),
  role: z.enum(["chair", "secretary", "member"]),
  position: z.enum(["none", "vice_chair", "assistant_secretary", "treasurer", "outreach", "events", "it"]),
  reason: z.string().trim().max(500).optional(),
});

/** Give someone a committee role or position. Rules live in `set_member_role`. */
export async function setMemberRole(formData: FormData): Promise<ActionResult> {
  const admin = await requireAdminProfile();
  const parsed = roleSchema.safeParse({
    memberId: formData.get("memberId"),
    role: formData.get("role"),
    position: formData.get("position"),
    reason: formData.get("reason") ?? undefined,
  });
  if (!parsed.success) return { ok: false, message: "Pick a role and a position." };
  const supabase = await createClient();
  const { data: done, error } = await supabase.rpc("set_member_role", {
    p_profile: parsed.data.memberId,
    p_role: parsed.data.role,
    p_position: parsed.data.position,
    p_reason: parsed.data.reason ?? null,
  });
  if (error) return { ok: false, message: guardMessage(error, "The role couldn't be changed. Try again.") };
  if (done === "unchanged") return { ok: true, message: "Nothing changed." };
  await recordAudit({
    actorId: admin.id,
    committeeId: admin.committee_id,
    action: "member.role_changed",
    entityType: "profile",
    entityId: parsed.data.memberId,
    subjectId: parsed.data.memberId,
    meta: { role: parsed.data.role, position: parsed.data.position },
  });
  revalidatePath("/admin/members");
  return { ok: true, message: "Role updated." };
}
