import { SafeForm } from "@/components/ui/safe-form";
import { Video } from "lucide-react";
import { deleteWebinar, upsertWebinar } from "@/actions/public-tools";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { dayTime } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Webinars | SCOS" };

const FORMAT: Record<string, string> = { webinar: "Webinar", workshop: "Workshop", info_session: "Info session", meeting: "Open meeting" };

export default async function WebinarsPage({ searchParams }: PageProps<"/admin/webinars">) {
  await requireAdminProfile();
  const [params, supabase] = await Promise.all([searchParams, createClient()]);
  const { data } = await supabase.from("sc_webinars").select("*").order("starts_at", { ascending: true });
  const list = data ?? [];
  return (
    <>
      <PageHeader title="Webinars" description="Online sessions on the public webinars page, open to every visitor." actions={<ButtonLink href="/webinars" variant="secondary">See the public page</ButtonLink>} />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <Section id="sessions" title="Sessions">
        {list.length ? (
          <ul role="list" className="grid divide-y divide-line">
            {list.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 first:pt-0 last:pb-0">
                <div className="grid min-w-48 flex-1 gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {w.title} <StatusChip label={w.published ? "Published" : "Draft"} tone={w.published ? "pos" : "neutral"} />
                  </span>
                  <span className="text-xs text-ink-3">{[FORMAT[w.format] ?? w.format, dayTime(w.starts_at), w.host_label].filter(Boolean).join(", ")}</span>
                </div>
                <div className="flex gap-2">
                  <ButtonLink href={w.join_url} variant="secondary" size="sm" target="_blank" rel="noreferrer">Open the link</ButtonLink>
                  <SafeForm action={deleteWebinar}>
                    <input type="hidden" name="id" value={w.id} />
                    <FormSubmitButton size="sm" variant="ghost" pendingLabel="Removing..." aria-label={`Remove ${w.title}`}>Remove</FormSubmitButton>
                  </SafeForm>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Video />} title="No sessions yet">Add one below and it appears on the public page.</EmptyState>
        )}
      </Section>
      <Section id="new" title="Add a session">
        <SafeForm action={upsertWebinar} className="grid gap-4 md:grid-cols-2">
          <Field id="title" label="What is it called?" className="md:col-span-2"><Input id="title" name="title" required /></Field>
          <Field id="summary" label="What it covers" className="md:col-span-2"><Textarea id="summary" name="summary" required rows={3} /></Field>
          <Field id="format" label="Kind">
            <Select id="format" name="format" defaultValue="webinar">
              {Object.entries(FORMAT).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field id="hostLabel" label="Host" hint="Your committee's name if left empty."><Input id="hostLabel" name="hostLabel" /></Field>
          <Field id="startsAt" label="Starts"><Input id="startsAt" name="startsAt" type="datetime-local" required /></Field>
          <Field id="endsAt" label="Ends"><Input id="endsAt" name="endsAt" type="datetime-local" /></Field>
          <Field id="joinUrl" label="Link to join"><Input id="joinUrl" name="joinUrl" type="url" required placeholder="https://" /></Field>
          <Field id="registrationUrl" label="Link to register"><Input id="registrationUrl" name="registrationUrl" type="url" placeholder="https://" /></Field>
          <Field id="audience" label="Who it is for"><Input id="audience" name="audience" /></Field>
          <Field id="contactEmail" label="Email for questions"><Input id="contactEmail" name="contactEmail" type="email" /></Field>
          <Field id="location" label="Where"><Input id="location" name="location" placeholder="Zoom, Meet, or a place" /></Field>
          <Field id="timezone" label="Time zone"><Input id="timezone" name="timezone" defaultValue="Africa/Accra" /></Field>
          <label className="flex items-center gap-2.5 text-sm md:col-span-2"><input type="checkbox" name="published" defaultChecked className="size-4 accent-[var(--brand)]" /> Show it on the public page</label>
          <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save session</FormSubmitButton>
        </SafeForm>
      </Section>
    </>
  );
}
