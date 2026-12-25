import { createActivity } from "@/actions/activities";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section } from "@/components/workspace";
import { openCycleFor } from "@/lib/awareness/from-activity";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Log an activity | SCOS" };

const today = () => new Date().toISOString().slice(0, 10);

export default async function NewActivityPage({ searchParams }: PageProps<"/activities/new">) {
  const [{ message }, profile, supabase] = await Promise.all([searchParams, requireProfile(), createClient()]);
  const cycle = await openCycleFor(supabase, profile.committee_id);
  return (
    <>
      <PageHeader title="Log an activity" description="Write it down while you remember it. It goes in your logbook straight away; IOU decides on the hours later." back={{ href: "/activities", label: "My logs" }} />
      {typeof message === "string" ? <Alert variant="warning" className="mt-4">{message}</Alert> : null}
      <Section id="log" title="What did you do?" className="max-w-3xl">
        <form action={createActivity} className="grid gap-5 sm:grid-cols-2">
          <Field id="title" label="In a few words" className="sm:col-span-2">
            <Input id="title" name="title" required placeholder="Info booth at the Friday prayer" />
          </Field>
          <Field id="date" label="Date"><Input id="date" name="date" type="date" required max={today()} defaultValue={today()} /></Field>
          <Field id="durationMinutes" label="How long, in minutes" hint="Two hours is 120."><Input id="durationMinutes" name="durationMinutes" type="number" inputMode="numeric" min={1} required placeholder="120" /></Field>
          <Field id="location" label="Where"><Input id="location" name="location" required /></Field>
          <Field id="category" label="Kind">
            <Select id="category" name="category" defaultValue="Outreach">
              {["Outreach", "Webinar", "Mentorship", "Community Visit", "Administration"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">How did you take part?</legend>
            <div className="grid grid-cols-2 gap-2">
              {[["on_ground", "In person"], ["virtual", "Online"]].map(([value, label], i) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 text-sm transition-colors has-checked:border-brand has-checked:bg-brand-tint">
                  <input type="radio" name="participationType" value={value} defaultChecked={i === 0} className="accent-[var(--brand)]" /> {label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="description" label="What happened" className="sm:col-span-2"><Textarea id="description" name="description" required rows={4} /></Field>
          <Field id="file" label="Photo or file" hint="IOU asks for proof. You can add it later from My logs." className="sm:col-span-2"><Input id="file" name="file" type="file" accept="image/*,.pdf" /></Field>
          {cycle ? (
            <fieldset className="grid gap-3 rounded-[16px] bg-brand-tint p-4 sm:col-span-2">
              <legend className="sr-only">{cycle.title}</legend>
              <label className="flex items-start gap-2.5 text-sm">
                <input type="checkbox" name="countForAwareness" className="mt-0.5 size-4 accent-[var(--brand)]" />
                <span className="grid">
                  <span className="font-medium">Use this for {cycle.title} too</span>
                  <span className="text-[0.8125rem] text-ink-2">It is added to your evidence with the photo, so you write it once.</span>
                </span>
              </label>
              {cycle.allow_individual ? (
                <Select name="awarenessKind" defaultValue="team_activity" aria-label="Kind of evidence">
                  <option value="team_activity">Something we did as a team</option>
                  <option value="individual_outreach">My own outreach</option>
                </Select>
              ) : null}
            </fieldset>
          ) : null}
          <div className="sm:col-span-2"><FormSubmitButton pendingLabel="Saving...">Save to my logbook</FormSubmitButton></div>
        </form>
      </Section>
    </>
  );
}
