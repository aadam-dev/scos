"use server";

import { Resend } from "resend";
import { POSITIONS } from "@/content/hours-guide";
import { plural } from "@/lib/dates";
import { invitationEmail, placeTitle } from "@/lib/invitation";
import { allowRequest } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { POSITION_KEYS } from "@/lib/positions";
import { notify } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { officerDesk } from "@/lib/officer-desk";
import { requireAdminProfile, requireProfile } from "@/lib/profile";
import { recordAudit } from "@/lib/audit";
import { guardMessage } from "@/lib/ops";
import type { ActionResult, CommitteePosition, CommitteeRole } from "@/lib/types";

const placeSchema = z.object({
  placeId: z.uuid().optional(),
  committeeId: z.uuid().optional(),
  fullName: z.string().trim().max(120),
  email: z.union([z.literal(""), z.email().max(254)]),
  role: z.enum(["chair", "secretary", "member"]),
  position: z.enum(POSITION_KEYS),
});

const requestSchema = z.object({
  committeeId: z.string().uuid(),
  message: z.string().min(40).max(2000),
  positions: z.array(z.enum(POSITIONS)).length(2).refine((p) => p[0] !== p[1]),
});

/** A chair or secretary keeps their own committee's list; an SC Officer keeps every one. The database checks which list. */
async function requireListKeeper() {
  const me = await requireProfile();
  return officerDesk(me) ? me : requireAdminProfile();
}
const listChanged = () => {
  revalidatePath("/admin/members");
  revalidatePath("/officer/committees");
};

/** Add someone to the member list, or change their details before they join. The email can come later. */
export async function saveMemberPlace(f: FormData): Promise<ActionResult> {
  await requireListKeeper();
  const p = placeSchema.safeParse({
    placeId: f.get("placeId") || undefined,
    committeeId: f.get("committeeId") || undefined,
    fullName: f.get("fullName") ?? "",
    email: String(f.get("email") ?? "").trim().toLowerCase(),
    role: f.get("role"),
    position: f.get("position"),
  });
  if (!p.success) return { ok: false, message: "Check the name and email." };
  const { data, error } = await (await createClient()).rpc("save_member_place", {
    p_place: p.data.placeId ?? null, p_name: p.data.fullName, p_email: p.data.email, p_role: p.data.role, p_position: p.data.position, p_committee: p.data.committeeId ?? null,
  });
  if (error) return { ok: false, message: guardMessage(error, "That couldn't be saved. Try again.") };
  listChanged();
  if (data === "joined") return { ok: true, message: "They had already signed in, so they've joined the committee." };
  return { ok: true, message: p.data.email ? "Saved. They join when they sign in with that email." : "Saved. Add an email when you have it." };
}

interface Invited {
  id: string;
  email: string;
  full_name: string | null;
  role: CommitteeRole;
  position: CommitteePosition;
  committee: string;
  before: string | null;
}

/** Email people their place. Their role is already on the list, and is theirs the moment they sign in. */
export async function emailInvitations(f: FormData): Promise<ActionResult> {
  const me = await requireListKeeper();
  const ids = z.array(z.uuid()).min(1).max(50).safeParse([...new Set(f.getAll("placeId").map(String))]);
  if (!ids.success) return { ok: false, message: "Choose who to invite, up to 50 people at a time." };
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return { ok: false, message: "Email isn't switched on for this site yet." };
  if (!(await allowRequest(`invite:${me.id}`, 20, 3600))) return { ok: false, message: "That's a lot of invitations in an hour. Try again later." };

  // The database checks who is asking, and marks people first so nobody is written to twice.
  const { data, error } = await (await createClient()).rpc("invite_places", { p_places: ids.data });
  if (error) return { ok: false, message: guardMessage(error, "The invitations weren't sent. Try again.") };
  const people = (data ?? []) as Invited[];
  if (!people.length) return { ok: false, message: ids.data.length > 1 ? "They have all been invited in the last day." : "They were invited in the last day. You can send it again tomorrow." };

  const site = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const from = process.env.RESEND_FROM_EMAIL;
  let failed: string | null = null;
  try {
    const sent = await new Resend(process.env.RESEND_API_KEY).batch.send(
      people.map((p) => ({ from, to: p.email, ...invitationEmail({ name: p.full_name, email: p.email, title: placeTitle(p.role, p.position), committee: p.committee, site }) })),
    );
    failed = sent.error?.message ?? null;
  } catch (e) {
    failed = e instanceof Error ? e.message : "unknown";
  }
  if (failed) {
    console.error("[membership] invitations not emailed:", failed);
    // Nothing went out, so the list must not say it did.
    const db = createAdminClient();
    await Promise.all(people.map((p) => db.from("committee_roster").update({ emailed_at: p.before }).eq("id", p.id)));
    listChanged();
    return { ok: false, message: "The email couldn't be sent, so nobody was invited. Try again in a few minutes." };
  }
  listChanged();
  return { ok: true, message: people.length === 1 ? `Invitation sent to ${people[0]!.email}.` : `${plural(people.length, "invitation")} sent.` };
}

export async function withdrawMemberPlace(f: FormData): Promise<ActionResult> {
  await requireListKeeper();
  const id = z.uuid().safeParse(f.get("placeId"));
  if (!id.success) return { ok: false, message: "That person was not found." };
  const { error } = await (await createClient()).rpc("withdraw_member_place", { p_place: id.data });
  if (error) return { ok: false, message: guardMessage(error, "They couldn't be taken off the list. Try again.") };
  listChanged();
  return { ok: true, message: "Taken off the list." };
}

export async function requestCommitteeMembership(formData: FormData) {
  const parsed = requestSchema.safeParse({
    committeeId: String(formData.get("committeeId") || ""),
    message: String(formData.get("message") || "").trim(),
    positions: formData.getAll("positions"),
  });

  if (!parsed.success) {
    return { ok: false, message: "Choose a committee, write a few sentences about yourself, and pick two different positions." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return redirect("/login");

  // The database checks that nothing else is waiting, and lets someone who was declined ask again.
  const { error } = await supabase.rpc("ask_to_join", { p_committee: parsed.data.committeeId, p_message: parsed.data.message, p_positions: parsed.data.positions });
  if (error) return { ok: false, message: guardMessage(error, "Your request couldn't be sent. Try again.") };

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
  const note = String(formData.get("note") || "").trim().slice(0, 500);

  if (!z.string().uuid().safeParse(requestId).success || !["approved", "rejected"].includes(decision)) {
    return redirect("/admin/intake?message=Invalid review action.");
  }
  if (decision === "rejected" && note.length < 3) return redirect("/admin/intake?message=Say why you are declining. They will see it.");

  const supabase = await createClient();
  const admin = await requireAdminProfile();

  const { data: request } = await supabase
    .from("membership_requests")
    .select("id, user_id, committee_id")
    .eq("id", requestId)
    .maybeSingle();

  // The database checks who may decide, that the request is still open, and records it.
  const { error } = await supabase.rpc("decide_membership_request", { p_request: requestId, p_approve: decision === "approved", p_note: note || null });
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
  return redirect(`/admin/intake?message=${decision === "approved" ? "Accepted. They have been told." : "Declined. They have been told why and can ask again."}`);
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
  position: z.enum(POSITION_KEYS),
  reason: z.string().trim().max(500).optional(),
});

const detailsSchema = z.object({ memberId: z.uuid(), fullName: z.string().trim().min(2, "Write their full name.").max(120), joinedDate: z.iso.date("Pick the day they joined.") });

/** Members give their name and join date once. After that the chair or secretary corrects them. */
export async function correctMember(formData: FormData): Promise<ActionResult> {
  await requireAdminProfile();
  const parsed = detailsSchema.safeParse({ memberId: formData.get("memberId"), fullName: formData.get("fullName"), joinedDate: formData.get("joinedDate") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the name and date." };
  const { data: done, error } = await (await createClient()).rpc("correct_member", { p_profile: parsed.data.memberId, p_name: parsed.data.fullName, p_joined: parsed.data.joinedDate });
  if (error) return { ok: false, message: guardMessage(error, "That couldn't be saved. Try again.") };
  revalidatePath("/admin/members");
  return { ok: true, message: done === "unchanged" ? "Nothing changed." : "Details corrected. New certificates will use them." };
}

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
  // An officer may be changing someone in another committee.
  const { data: member } = await supabase.from("profiles").select("committee_id").eq("id", parsed.data.memberId).maybeSingle();
  const committeeId = member?.committee_id ?? admin.committee_id;
  await recordAudit({
    actorId: admin.id,
    committeeId,
    action: "member.role_changed",
    entityType: "profile",
    entityId: parsed.data.memberId,
    subjectId: parsed.data.memberId,
    meta: { role: parsed.data.role, position: parsed.data.position },
  });
  const called = parsed.data.position !== "none" ? parsed.data.position : parsed.data.role;
  await notify(supabase, { kind: "account.role_changed", committeeId, memberId: parsed.data.memberId, role: called.replace(/_/g, " ") });
  revalidatePath("/admin/members");
  return { ok: true, message: "Role updated." };
}
