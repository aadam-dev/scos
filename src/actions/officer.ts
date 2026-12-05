"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOfficerProfile } from "@/lib/officer";
import { dbFailure, safeRows } from "@/lib/ops";
import type { ActionResult } from "@/lib/types";

export type CommitteeHealth = {
  committeeId: string;
  name: string;
  slug: string | null;
  activeMembers: number;
  lastActivityOn: string | null;
  openReports: number;
  /** healthy = activity in the last 30 days, quiet = older, dormant = none on record. */
  status: "healthy" | "quiet" | "dormant";
};

/**
 * Committee health stubs for the officer console. Derived from committees, profiles, activities
 * and awareness_reports where they exist; returns [] rather than throwing if anything is missing.
 * Cross-committee reads rely on the officer RLS policies.
 */
export async function listCommitteeHealth(): Promise<CommitteeHealth[]> {
  const officer = await getOfficerProfile();
  if (!officer) return [];

  try {
    const supabase = await createClient();
    const committees = await safeRows<{ id: string; name: string; slug: string | null }>(() =>
      supabase.from("committees").select("id, name, slug").order("name"),
    );
    if (!committees.length) return [];

    const [members, activities, reports] = await Promise.all([
      safeRows<{ committee_id: string | null }>(() =>
        supabase.from("profiles").select("committee_id").eq("membership_status", "active"),
      ),
      safeRows<{ committee_id: string; date: string }>(() =>
        supabase.from("activities").select("committee_id, date").order("date", { ascending: false }).limit(2000),
      ),
      safeRows<{ committee_id: string; status: string }>(() =>
        supabase.from("awareness_reports").select("committee_id, status").in("status", ["submitted", "returned"]),
      ),
    ]);

    const now = Date.now();
    return committees.map((committee) => {
      const lastActivityOn = activities.find((a) => a.committee_id === committee.id)?.date ?? null;
      const ageDays = lastActivityOn ? (now - new Date(lastActivityOn).getTime()) / 86_400_000 : null;
      return {
        committeeId: committee.id,
        name: committee.name,
        slug: committee.slug,
        activeMembers: members.filter((m) => m.committee_id === committee.id).length,
        lastActivityOn,
        openReports: reports.filter((r) => r.committee_id === committee.id).length,
        status: ageDays === null ? "dormant" : ageDays <= 30 ? "healthy" : "quiet",
      };
    });
  } catch {
    return [];
  }
}

const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email."),
});

/**
 * Stub: records an open officer invite in officer_invites (RLS: platform officers only).
 * No email is sent and no role is granted yet; accepting an invite is future server-side work.
 */
export async function inviteOfficer(formData: FormData): Promise<ActionResult> {
  const officer = await getOfficerProfile();
  if (!officer) return { ok: false, message: "Only officers can invite other officers." };

  const parsed = inviteSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter a valid email." };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("officer_invites")
      .insert({ email: parsed.data.email.toLowerCase(), invited_by: officer.id });
    if (error) {
      if (error.code === "23505") return { ok: false, message: "That email already has an open invite." };
      return dbFailure(error, "Could not record the invite. Only platform officers can do this.");
    }
  } catch {
    return { ok: false, message: "Could not record the invite right now." };
  }

  revalidatePath("/officer");
  return {
    ok: true,
    message: `Invite recorded for ${parsed.data.email}. Email delivery is not wired up yet.`,
  };
}
