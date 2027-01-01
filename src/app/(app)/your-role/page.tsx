import { markRoleRead } from "@/actions/auth";
import { DutyList } from "@/components/academy/duty-list";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";
import { ButtonLink, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { JOBS, NEEDED, jobTitle, jobsFor, roleKey, type Holder } from "@/content/duties";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your role | SCOS" };

export default async function YourRolePage({ searchParams }: PageProps<"/your-role">) {
  const [{ message }, profile] = await Promise.all([searchParams, requireProfile()]);
  const jobs = jobsFor(profile);
  const read = profile.role_read === roleKey(profile);
  const officer = profile.platform_role === "officer" || profile.sandbox_view === "officer";
  const runs = !officer && (profile.role === "chair" || profile.role === "secretary");

  const { data, error } = runs
    ? await (await createClient())
        .from("profiles")
        .select("id, full_name, role, position, platform_role")
        .eq("committee_id", profile.committee_id)
        .eq("membership_status", "active")
        .neq("platform_role", "officer")
        .order("full_name")
    : { data: null, error: null };
  const people = (data ?? []) as (Holder & { id: string; full_name: string })[];
  const needed = new Set<string>(["chair", ...NEEDED.map((n) => n.key)]);

  return (
    <>
      <PageHeader title="Your role" description={`${jobTitle(profile)}. SCOS reminds you about anything with a bell. The rest is up to you.`} />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <TwoColumn
        main={jobs.map((job) => (
          <DutyList key={job.key} job={job} />
        ))}
        side={
          <>
            <Section id="read" title={read ? "You've read this" : "Please read this once"}>
              <p className="text-[0.875rem] text-ink-2">{read ? "Come back any time. If your role changes, SCOS asks you to read it again." : "If anything here is new to you, ask your chair or an SC Officer."}</p>
              {read ? (
                <ButtonLink href="/academy" variant="secondary" size="sm" className="justify-self-start">What everyone else does</ButtonLink>
              ) : (
                <SafeForm action={markRoleRead}>
                  <FormSubmitButton pendingLabel="Saving...">I know what&apos;s mine</FormSubmitButton>
                </SafeForm>
              )}
            </Section>
            {runs && !error ? (
              <Section id="who" title="Who does what" description="In your committee today." actions={<ButtonLink href="/admin/members" variant="secondary" size="sm">Change</ButtonLink>}>
                <dl className="grid divide-y divide-line">
                  {JOBS.filter((j) => j.key !== "member" && j.key !== "officer").map((j) => {
                    const who = people.filter((p) => jobsFor(p).some((x) => x.key === j.key));
                    return (
                      <div key={j.key} className="grid gap-0.5 py-2.5 first:pt-0 last:pb-0">
                        <dt className="text-[0.8125rem] text-ink-3">{j.title}</dt>
                        <dd className="text-[0.875rem]">
                          {who.length ? who.map((p) => p.full_name).join(", ") : needed.has(j.key) ? <StatusChip label="Nobody yet" tone="warn" /> : <span className="text-ink-3">Nobody yet</span>}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </Section>
            ) : null}
          </>
        }
      />
    </>
  );
}
