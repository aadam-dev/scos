import { SafeForm } from "@/components/ui/safe-form";
import { HeartHandshake } from "lucide-react";
import { upsertOutreachOpportunity } from "@/actions/public-tools";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Outreach | SCOS" };

export default async function OutreachPage({ searchParams }: PageProps<"/admin/outreach">) {
  await requireAdminProfile();
  const [params, supabase] = await Promise.all([searchParams, createClient()]);
  const { data } = await supabase.from("outreach_opportunities").select("*").order("created_at", { ascending: false });
  const list = data ?? [];
  return (
    <>
      <PageHeader title="Outreach" description="Shifts people can sign up for on the public site." actions={<ButtonLink href="/admin/intake#outreach" variant="secondary">Who signed up</ButtonLink>} />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <TwoColumn
        main={
          <Section id="listings" title="Listings">
            {list.length ? (
              <ul role="list" className="grid divide-y divide-line">
                {list.map((o) => (
                  <li key={o.id} className="grid gap-1 py-4 first:pt-0 last:pb-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {o.title} <StatusChip label={o.published ? "On the public site" : "Draft"} tone={o.published ? "pos" : "neutral"} />
                    </p>
                    <p className="max-w-[65ch] text-[0.875rem] text-ink-2">{o.summary}</p>
                    <p className="text-xs text-ink-3">{[o.starts_on && shortDate(o.starts_on), o.location, o.hours_estimate && `about ${o.hours_estimate} hours`].filter(Boolean).join(", ")}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<HeartHandshake />} title="No listings yet">Add a shift and publish it to let people sign up.</EmptyState>
            )}
          </Section>
        }
        side={
          <Section id="new" title="Add a shift">
            <SafeForm action={upsertOutreachOpportunity} className="grid gap-4">
              <Field id="title" label="What is it?"><Input id="title" name="title" required /></Field>
              <Field id="summary" label="What people will do"><Textarea id="summary" name="summary" required rows={3} /></Field>
              <Field id="location" label="Where"><Input id="location" name="location" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="startsOn" label="Starts"><Input id="startsOn" name="startsOn" type="date" /></Field>
                <Field id="endsOn" label="Ends"><Input id="endsOn" name="endsOn" type="date" /></Field>
              </div>
              <Field id="hoursEstimate" label="Hours, roughly"><Input id="hoursEstimate" name="hoursEstimate" type="number" step="0.25" min={0} /></Field>
              <label className="flex items-center gap-2.5 text-sm">
                <input type="checkbox" name="published" className="size-4 accent-[var(--brand)]" /> Show it on the public site
              </label>
              <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save shift</FormSubmitButton>
            </SafeForm>
          </Section>
        }
      />
    </>
  );
}
