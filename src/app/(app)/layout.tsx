import { AppShell } from "@/components/layout/app-shell";
import { CommandPalette } from "@/components/layout/command-palette";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PoweredByAadam } from "@/components/layout/powered-by-aadam";
import { isDemoPersonaEmail } from "@/lib/demo-personas";
import { getRequestLocale } from "@/lib/i18n/locale";
import { getCurrentProfile } from "@/lib/profile";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [profile, locale] = await Promise.all([getCurrentProfile(), getRequestLocale()]);

  return (
    <>
      {isDemoPersonaEmail(profile?.email) ? <DemoBanner /> : null}
      <CommandPalette />
      <AppShell profile={profile} locale={locale} footer={<PoweredByAadam />}>
        {children}
      </AppShell>
    </>
  );
}
