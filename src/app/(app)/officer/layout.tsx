import { requireOfficerProfile } from "@/lib/officer";

/**
 * Officer gate: platform_role = officer OR committee chair (interim).
 * This layout is a UX redirect, not security: Row Level Security on awareness cycles/reports,
 * officer invites and cross-committee reads enforces the real boundary, so a chair who is not a
 * platform officer can look around but cannot write or read other committees' data.
 */
export default async function OfficerLayout({ children }: { children: React.ReactNode }) {
  await requireOfficerProfile();
  return <div className="space-y-6 animate-in">{children}</div>;
}
