import { redirect } from "next/navigation";
import { getAuthProfileState } from "@/lib/profile";
import { isActiveMember, type ActiveProfile } from "@/lib/profile-client";
import type { PlatformRole } from "@/lib/types";

export type OfficerProfile = ActiveProfile & { platform_role: PlatformRole };

/**
 * App-level gate. RLS (`is_sc_officer`) is the real write enforcement for officer-owned tables.
 * Chairs may open the console for visibility; officer-only writes still fail at the database.
 */
export function hasOfficerAccess(
  committeeRole: string | null | undefined,
  platformRole: PlatformRole | null | undefined
) {
  return platformRole === "officer" || committeeRole === "chair";
}

export async function getOfficerProfile(): Promise<OfficerProfile | null> {
  const { user, profile } = await getAuthProfileState();
  if (!user || !profile || !isActiveMember(profile)) return null;
  if (!hasOfficerAccess(profile.role, profile.platform_role ?? null)) return null;
  return { ...profile, platform_role: profile.platform_role === "officer" ? "officer" : "member" };
}

export async function requireOfficerProfile(): Promise<OfficerProfile> {
  const { user, profile } = await getAuthProfileState();
  if (!user) redirect("/login");
  if (!profile) redirect("/login?message=Profile not ready. Try signing in again.");
  if (!isActiveMember(profile)) redirect("/membership");
  if (!hasOfficerAccess(profile.role, profile.platform_role ?? null)) {
    redirect("/dashboard?message=The officer console is for SC officers and chairs.");
  }
  return { ...profile, platform_role: profile.platform_role === "officer" ? "officer" : "member" };
}
