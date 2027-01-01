import { waitingMessages } from "@/lib/announcement-data";
import { OPEN_STATUSES } from "@/lib/outreach";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, isActiveMember } from "@/lib/profile";
import { appsFor, viewerFrom, type BadgeKey, type ShellApp, type Viewer } from "@/lib/apps";
import type { CommitteePosition, Profile } from "@/lib/types";
import type { ShellViewer } from "@/components/layout/app-shell";

const POSITION_LABELS: Record<CommitteePosition, string | null> = {
  none: null,
  vice_chair: "Vice-chair",
  assistant_secretary: "Assistant secretary",
  treasurer: "Treasurer",
  assistant_treasurer: "Assistant treasurer",
  outreach: "Student outreach",
  events: "Events lead",
  it: "IT support",
};

/** "Chair, Accra SC" / "Treasurer, Kumasi SC" / "IOU SC Officer". */
export function titleFor(profile: Pick<Profile, "role" | "position" | "platform_role" | "sandbox_view">, committeeName: string | null) {
  if (profile.platform_role === "officer" || profile.sandbox_view === "officer") return profile.sandbox_view === "officer" ? "Practice SC Officer" : "IOU SC Officer";
  const role =
    (profile.position && POSITION_LABELS[profile.position]) ||
    (profile.role === "chair" ? "Chair" : profile.role === "secretary" ? "Secretary" : "Member");
  return committeeName ? `${role}, ${committeeName}` : role;
}

export function initialsOf(name: string | null | undefined) {
  return (
    (name ?? "")
      .replace(/^Demo /, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "U"
  );
}

type Counted = PromiseLike<{ count: number | null; error: unknown }>;
async function count(q: Counted) {
  try {
    const { count, error } = await q;
    return error ? 0 : (count ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Everything the workspace frame needs, once per request: who is signed in,
 * which apps they can open and how many things wait in each.
 */
export const getShellData = cache(async function getShellData(): Promise<{
  profile: Profile | null;
  viewer: Viewer;
  apps: ShellApp[];
  card: ShellViewer | null;
  badges: Partial<Record<BadgeKey, number>>;
  committeeName: string | null;
}> {
  const profile = await getCurrentProfile();
  const active = isActiveMember(profile);
  const viewer = viewerFrom(profile, active);
  if (!profile) return { profile, viewer, apps: [], card: null, badges: {}, committeeName: null };

  const supabase = await createClient();
  const committeeId = profile.committee_id;
  const [committee, unread, toReview, requests, returned, followUps, officerRequests, rewards, funding, officerFunding, messages, formsToSign, formsToConfirm] = await Promise.all([
    committeeId
      ? supabase.from("committees").select("name").eq("id", committeeId).maybeSingle().then((r) => (r.data?.name as string | undefined) ?? null)
      : Promise.resolve(null),
    count(supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", profile.id).is("read_at", null)),
    viewer.admin && committeeId
      ? count(supabase.from("activities").select("id", { count: "exact", head: true }).eq("committee_id", committeeId).in("lifecycle_status", ["logged", "exported"]))
      : Promise.resolve(0),
    viewer.admin && committeeId
      ? count(supabase.from("membership_requests").select("id", { count: "exact", head: true }).eq("committee_id", committeeId).eq("status", "pending"))
      : Promise.resolve(0),
    viewer.admin && committeeId
      ? count(supabase.from("awareness_reports").select("id", { count: "exact", head: true }).eq("committee_id", committeeId).eq("status", "returned"))
      : Promise.resolve(0),
    active
      ? count(supabase.from("outreach_contacts").select("id", { count: "exact", head: true }).eq("assigned_to", profile.id).in("status", OPEN_STATUSES).lte("next_on", new Date().toISOString().slice(0, 10)))
      : Promise.resolve(0),
    viewer.officer ? count(supabase.from("officer_requests").select("id", { count: "exact", head: true }).eq("status", "open")) : Promise.resolve(0),
    viewer.officer ? count(supabase.from("reward_claims").select("id", { count: "exact", head: true }).eq("status", "claimed")) : Promise.resolve(0),
    (viewer.admin || viewer.treasurer) && committeeId
      ? count(supabase.from("funding_requests").select("id", { count: "exact", head: true }).eq("committee_id", committeeId).eq("status", "question"))
      : Promise.resolve(0),
    viewer.officer ? count(supabase.from("funding_requests").select("id", { count: "exact", head: true }).in("status", ["sent", "reported"])) : Promise.resolve(0),
    active ? count(waitingMessages(supabase, profile.id, true)) : Promise.resolve(0),
    viewer.officer ? count(supabase.from("service_forms").select("id", { count: "exact", head: true }).eq("status", "sent").eq("kind", "committee")) : Promise.resolve(0),
    viewer.admin && committeeId ? count(supabase.from("service_forms").select("id", { count: "exact", head: true }).eq("committee_id", committeeId).eq("status", "accepted").is("confirmed_at", null).neq("member_id", profile.id)) : Promise.resolve(0),
  ]);

  const badges = { messages, unread, toReview, requests, awareness: returned, followUps, officerRequests, rewards, funding, officerFunding, formsToSign, formsToConfirm };
  return {
    profile,
    viewer,
    apps: appsFor(viewer, badges),
    card: { name: profile.full_name || profile.email, initials: initialsOf(profile.full_name || profile.email), title: titleFor(profile, committee) },
    badges,
    committeeName: committee,
  };
});
