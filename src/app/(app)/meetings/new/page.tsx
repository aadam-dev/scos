import { ScheduleMeetingForm } from "@/components/meetings/schedule-form";
import { Alert } from "@/components/ui/alert";
import { ButtonLink, PageHeader, Section } from "@/components/workspace";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Schedule a meeting - SCOS" };

export default async function NewMeetingPage({ searchParams }: PageProps<"/meetings/new">) {
  const profile = await requireAdminProfile();
  const { message } = (await searchParams) as { message?: string };
  const supabase = await createClient();
  const { data } = await supabase.rpc("committee_directory");
  const people = ((data ?? []) as { id: string; full_name: string; role: string | null }[]).map((p) => ({ id: p.id, name: p.full_name, role: p.role }));
  const chair = people.find((p) => p.role === "chair")?.id ?? null;
  const secretary = people.find((p) => p.role === "secretary")?.id ?? null;

  const zones = [...new Set(["Africa/Accra", ...Intl.supportedValuesOf("timeZone")])].sort();

  return (
    <>
      <PageHeader title="Schedule a meeting" description="For a one-off meeting, set when it is needed. Members are invited and asked whether they can come."
        actions={<ButtonLink href="/meetings/regular" variant="secondary">Our regular meeting</ButtonLink>} />
      {message ? <Alert variant="warning" className="mt-4">{message}</Alert> : null}
      <Section>
        <div className="rounded-card bg-surface p-4 shadow-card sm:p-6">
          <ScheduleMeetingForm zones={zones} people={people} meId={profile.id} defaultChair={chair} defaultSecretary={secretary} />
        </div>
      </Section>
    </>
  );
}
