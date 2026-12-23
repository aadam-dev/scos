import { AppShell } from "@/components/layout/app-shell";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PoweredByAadam } from "@/components/layout/powered-by-aadam";
import { LiveRefresh } from "@/components/notifications/live-refresh";
import { isDemoPersonaEmail } from "@/lib/demo-personas";
import { getRequestLocale } from "@/lib/i18n/locale";
import { getShellData } from "@/lib/shell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [{ profile, apps, card, badges }, locale] = await Promise.all([getShellData(), getRequestLocale()]);

  return (
    <>
      {isDemoPersonaEmail(profile?.email) ? <DemoBanner /> : null}
      <AppShell apps={apps} viewer={card} unread={badges.unread ?? 0} locale={locale} footer={<PoweredByAadam />}>
        {children}
      </AppShell>
      {profile?.id ? <LiveRefresh userId={profile.id} /> : null}
    </>
  );
}
