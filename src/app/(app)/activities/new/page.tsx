import { LogForm } from "@/components/activities/log-form";
import { PageHeader, Section } from "@/components/workspace";
import { openCycleFor } from "@/lib/awareness/from-activity";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Log an activity | SCOS" };

export default async function NewActivityPage() {
  const [profile, supabase] = await Promise.all([requireProfile(), createClient()]);
  const cycle = await openCycleFor(supabase, profile.committee_id);
  return (
    <>
      <PageHeader title="Log an activity" description="Write it down while you remember it. It goes in your logbook straight away; IOU decides on the hours later." back={{ href: "/activities", label: "My logs" }} />
      <Section id="log" title="What did you do?" className="max-w-3xl">
        <LogForm userId={profile.id} today={new Date().toISOString().slice(0, 10)} cycle={cycle ? { title: cycle.title, allow_individual: cycle.allow_individual } : null} />
      </Section>
    </>
  );
}
