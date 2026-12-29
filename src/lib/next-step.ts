type Standing = {
  membership_status?: string | null;
  committee_id?: string | null;
  orientation_completed_at?: string | null;
  details_confirmed_at?: string | null;
} | null;

/** What someone still has to finish before the workspace opens, or null when nothing is left. */
export function nextStep(profile: Standing): "/membership" | "/orientation" | "/onboarding" | null {
  if (!profile || profile.membership_status !== "active" || !profile.committee_id) return "/membership";
  if (!profile.orientation_completed_at) return "/orientation";
  if (!profile.details_confirmed_at) return "/onboarding";
  return null;
}
