import { Download, FileSpreadsheet } from "lucide-react";
import { PreferencesForm } from "@/components/notifications/preferences-form";
import { PhoneAlerts } from "@/components/pwa/phone-alerts";
import { pushKey } from "@/lib/push";
import { ThemeSwitcher } from "@/components/layout/theme";
import { ProfileCalendar } from "@/components/profile-calendar";
import { PageHeader, Section, Sections, buttonClass } from "@/components/workspace";
import { getNotificationPreferences } from "@/lib/data";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";
import { getShellData, initialsOf, titleFor } from "@/lib/shell";

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="break-words [overflow-wrap:anywhere] text-ink">{value || <span className="text-ink-3">Not set</span>}</dd>
    </div>
  );
}

export const metadata = { title: "Your profile | SCOS" };

export default async function ProfilePage() {
  const [{ profile, committeeName }, prefs] = await Promise.all([getShellData(), getNotificationPreferences()]);
  if (!profile) return null;
  const supabase = await createClient();
  const { data: feed } = await supabase.from("calendar_feeds").select("token").eq("user_id", profile.id).maybeSingle();

  const joined = profile.joined_date
    ? new Date(profile.joined_date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : null;

  return (
    <div className="grid gap-2">
      <PageHeader title="Profile" description="Your details, how SCOS reaches you, and a copy of your own record." />

      <Sections>
        <Section id="you" title="You">
          <div className="flex flex-col items-start gap-5 rounded-card bg-surface p-5 sm:flex-row shadow-card">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft text-lg font-medium text-brand" aria-hidden>
              {initialsOf(profile.full_name || profile.email)}
            </span>
            <dl className="grid w-full min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-x-6 gap-y-4">
              <Fact label="Name" value={profile.full_name} />
              <Fact label="Email" value={profile.email} />
              <Fact label="Role" value={titleFor(profile, null)} />
              <Fact label="Committee" value={committeeName} />
              <Fact label="Joined" value={joined} />
              <Fact label="Target hours" value={profile.target_hours ? <span className="num">{profile.target_hours} h</span> : null} />
            </dl>
          </div>
        </Section>

        <Section
          id="notifications"
          title="Notifications"
          description="Choose what reaches you in SCOS and by email. Daily summaries go out at 08:00 Ghana time."
        >
          <div className="rounded-card bg-surface py-3 shadow-card">
            <PreferencesForm prefs={prefs} />
          </div>
        </Section>

        <Section id="alerts" title="On this device" description="Alerts reach you even when SCOS is closed. They follow the choices above.">
          <PhoneAlerts pushKey={pushKey()} userId={profile.id} />
        </Section>

        <Section id="calendar" title="Your calendar" description="See committee meetings beside the rest of your week.">
          <ProfileCalendar url={feed ? siteUrl(`/api/calendar/${feed.token}.ics`) : null} />
        </Section>

        <Section id="appearance" title="Appearance" description="Light, dark, or the same as this device. Kept on this device only.">
          <ThemeSwitcher />
        </Section>

        <Section id="data" title="Your record" description="Your own logs, as SCOS holds them. Final approval of hours rests with the IOU review.">
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-surface p-5 shadow-card">
            <FileSpreadsheet className="size-5 text-ink-3" aria-hidden />
            <p className="min-w-0 flex-1 text-sm text-ink-2">
              Download your individual logbook in the IOU format, with every activity, claimed hours and the evidence index.
            </p>
            <a href="/api/exports/individual-logbook" className={buttonClass("secondary", "md")}>
              <Download aria-hidden /> Download my logbook
            </a>
          </div>
        </Section>
      </Sections>
    </div>
  );
}
