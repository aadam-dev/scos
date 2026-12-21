import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { CommitteeRole, Profile } from "@/lib/types";
import { isActiveMember, type ActiveProfile } from "./profile-client";

export { isActiveMember, type ActiveProfile };

/** Prefer star so new columns appear after migrations without breaking older DBs mid-rollout. */
const PROFILE_FIELDS = "*";

/** Cached per request: the layout, the page and its helpers ask once between them. */
export const getCurrentProfile = cache(async function getCurrentProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", user.id)
    .single();

  return data as Profile | null;
});

export const getAuthProfileState = cache(async function getAuthProfileState() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_FIELDS)
    .eq("id", user.id)
    .single();

  return { user, profile: profile as Profile | null };
});


export async function requireProfile(): Promise<ActiveProfile> {
  const { user, profile } = await getAuthProfileState();
  if (!user) redirect("/login");
  if (!profile) redirect("/login?message=Profile not ready. Try signing in again.");
  if (!isActiveMember(profile)) redirect("/membership");
  return profile;
}

export async function requireAdminProfile() {
  const profile = await requireProfile();
  if (!["chair", "secretary"].includes(profile.role as CommitteeRole)) {
    redirect("/");
  }
  return profile;
}

/** Chair, secretary, or committee treasurer may manage the finance ledger. */
export async function requireFinanceProfile() {
  const profile = await requireProfile();
  const isAdmin = ["chair", "secretary"].includes(profile.role as CommitteeRole);
  const isTreasurer = profile.position === "treasurer";
  if (!isAdmin && !isTreasurer) {
    redirect("/dashboard?message=Finance access is for chairs, secretaries and treasurers.");
  }
  return profile;
}

export async function requireOfficerProfile() {
  const { user, profile } = await getAuthProfileState();
  if (!user) redirect("/login");
  if (!profile) redirect("/login?message=Profile not ready.");
  if (profile.platform_role !== "officer") {
    redirect("/dashboard?message=Officer access required.");
  }
  return profile;
}
