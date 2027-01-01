/** Live SC Officers, and a visitor looking at the practice officer desk. */
export function officerDesk(profile: { platform_role?: string | null; sandbox_view?: string | null } | null | undefined) {
  return profile?.platform_role === "officer" || profile?.sandbox_view === "officer";
}

/** Programme-wide officer work. A practice officer only looks after their own practice committees. */
export function liveOfficer(profile: { platform_role?: string | null; sandbox_view?: string | null } | null | undefined) {
  return profile?.platform_role === "officer" && !profile.sandbox_view;
}
