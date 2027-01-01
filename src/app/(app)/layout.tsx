import { firstName } from "@/lib/utils";
import { Suspense } from "react";
import { FocusRow } from "@/components/layout/focus-row";
import { WorkspaceTheme } from "@/components/layout/theme";
import { AppShell } from "@/components/layout/app-shell";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PracticeBanner } from "@/components/layout/practice-banner";
import { WorkspaceFooter } from "@/components/layout/workspace-footer";
import { LiveRefresh } from "@/components/notifications/live-refresh";
import { DeviceSync } from "@/components/pwa/device-sync";
import { pushKey } from "@/lib/push";
import { isDemoPersonaEmail } from "@/lib/demo-personas";
import { buildGuide } from "@/lib/guide";
import { getShellData } from "@/lib/shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { profile, apps, card, badges } = await getShellData();

  const demo = isDemoPersonaEmail(profile?.email);
  const guide =
    profile?.orientation_completed_at && profile.details_confirmed_at && card
      ? {
          userId: profile.id,
          firstName: firstName(profile.full_name),
          roleLabel: card.title,
          demo,
          tours: buildGuide(apps, card.title),
          finishedOnAccount: Object.entries((profile.tour_progress ?? {}) as Record<string, { event?: string }>)
            .filter(([, v]) => v?.event === "completed")
            .map(([slug]) => slug),
        }
      : null;

  return (
    <>
      <WorkspaceTheme />
      <Suspense>
        <FocusRow />
      </Suspense>
      {demo ? <DemoBanner /> : null}
      {profile?.sandbox_view ? <PracticeBanner view={profile.sandbox_view} /> : null}
      <AppShell apps={apps} viewer={card} unread={badges.unread ?? 0} guide={guide} footer={<WorkspaceFooter />}>
        {children}
      </AppShell>
      {profile?.id ? <LiveRefresh userId={profile.id} /> : null}
      {profile?.id ? <DeviceSync unread={badges.unread ?? 0} userId={profile.id} pushKey={pushKey()} /> : null}
    </>
  );
}
