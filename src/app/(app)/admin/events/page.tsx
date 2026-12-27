import { CalendarRange } from "lucide-react";
import { createEvent, markAttendance, publishEvent, suggestEventHours } from "@/actions/events";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { ShareButton } from "@/components/share/share-button";
import { shareText } from "@/lib/share-text";
import { siteUrl } from "@/lib/site-url";
import { dayTime, plural } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { EventRsvp, ScEvent } from "@/lib/types";

const KIND: Record<string, string> = { webinar: "Webinar", workshop: "Workshop", training: "Training", meeting: "Open meeting", outreach: "Outreach", fundraiser: "Fundraiser", social: "Social", other: "Other" };
const box = "size-4 accent-[var(--brand)]";

export const metadata = { title: "Manage events | SCOS" };

type Attendance = { event_id: string; profile_id: string; attended: boolean };
type NamedProfile = { id: string; full_name: string };

export default async function AdminEventsPage() {
  const profile = await requireAdminProfile();
  const supabase = await createClient();

  const events = await safeRows<ScEvent>(() =>
    supabase
      .from("events")
      .select("*")
      .eq("committee_id", profile.committee_id)
      .order("starts_at", { ascending: false }),
  );
  const ids = events.map((e) => e.id);
  const [rsvps, attendance, people] = ids.length
    ? await Promise.all([
        safeRows<EventRsvp>(() => supabase.from("event_rsvps").select("*").in("event_id", ids)),
        safeRows<Attendance>(() =>
          supabase.from("event_attendance").select("event_id, profile_id, attended").in("event_id", ids),
        ),
        safeRows<NamedProfile>(() =>
          supabase.from("profiles").select("id, full_name").eq("committee_id", profile.committee_id),
        ),
      ])
    : [[] as EventRsvp[], [] as Attendance[], [] as NamedProfile[]];
  const nameById = new Map(people.map((p) => [p.id, p.full_name]));
  const today = new Date().toISOString();
  const isOfficer = profile.platform_role === "officer";

  return (
    <>
      <PageHeader
        title="Manage events"
        description="Publish an event, see who is coming, mark who came, and offer them the hours to log."
        actions={<ButtonLink href="/admin/webinars" variant="secondary">Webinars</ButtonLink>}
      />
      <Section id="events" title="Events">
        {events.length ? (
          <ul role="list" className="grid divide-y divide-line">
            {events.map((event) => {
              const going = rsvps.filter((r) => r.event_id === event.id && r.status === "going");
              const present = new Set(attendance.filter((a) => a.event_id === event.id && a.attended).map((a) => a.profile_id));
              const cancelled = event.status === "cancelled";
              const past = (event.ends_at ?? event.starts_at) < today;
              return (
                <li key={event.id} className="grid gap-3 py-5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid gap-1">
                      <h3 className="flex flex-wrap items-center gap-2 font-medium">
                        {event.title}
                        <StatusChip label={cancelled ? "Cancelled" : event.published ? "Published" : "Draft"} tone={cancelled ? "neg" : event.published ? "pos" : "neutral"} />
                      </h3>
                      <p className="text-xs text-ink-3">
                        {[KIND[event.event_type] ?? "Event", dayTime(event.starts_at), event.location, `${going.length} coming`].filter(Boolean).join(", ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      {event.published && !cancelled && !past ? <ShareButton label={event.title} text={shareText({ title: event.title, body: event.summary, startsAt: event.starts_at, timezone: event.timezone, location: event.location, joinUrl: event.join_url, pageUrl: siteUrl("/events") })} /> : null}
                      <ActionForm action={publishEvent}>
                        <input type="hidden" name="id" value={event.id} />
                        <input type="hidden" name="intent" value={event.published ? "unpublish" : "publish"} />
                        <FormSubmitButton size="sm" variant={event.published ? "outline" : "default"} pendingLabel="Saving...">
                          {event.published ? "Take down" : "Publish"}
                        </FormSubmitButton>
                      </ActionForm>
                      {cancelled || past ? null : (
                        <ActionForm action={publishEvent}>
                          <input type="hidden" name="id" value={event.id} />
                          <input type="hidden" name="intent" value="cancel" />
                          <FormSubmitButton size="sm" variant="ghost" pendingLabel="Cancelling...">Cancel event</FormSubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </div>
                  {going.length ? (
                    <details className="group rounded-[14px] bg-surface-2">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-[0.8125rem] font-medium">
                        Who came: {present.size} of {plural(going.length, "person", "people")}
                        <span className="text-lg leading-none font-light text-ink-3 transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
                      </summary>
                      <div className="grid gap-1 px-4 pb-4">
                        {going.map((r) => {
                          const here = present.has(r.profile_id);
                          const name = nameById.get(r.profile_id) ?? "Member";
                          return (
                            <ActionForm key={r.id} action={markAttendance} className="flex flex-wrap items-center justify-between gap-2 py-1">
                              <input type="hidden" name="eventId" value={event.id} />
                              <input type="hidden" name="profileId" value={r.profile_id} />
                              <input type="hidden" name="attended" value={here ? "false" : "true"} />
                              <span className="text-sm">{name}</span>
                              <FormSubmitButton size="sm" variant={here ? "secondary" : "outline"} pendingLabel="..." aria-label={here ? `${name} came. Undo` : `Mark ${name} as here`}>
                                {here ? "Came" : "Mark as here"}
                              </FormSubmitButton>
                            </ActionForm>
                          );
                        })}
                        <ActionForm action={suggestEventHours} className="mt-2 border-t border-line pt-3">
                          <input type="hidden" name="eventId" value={event.id} />
                          <FormSubmitButton size="sm" pendingLabel="Offering...">Offer hours to those who came</FormSubmitButton>
                        </ActionForm>
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<CalendarRange />} title="No events yet">Add the first one below. Members are told when it is published.</EmptyState>
        )}
      </Section>
      <Section id="new" title="Add an event">
        <ActionForm action={createEvent} className="grid gap-4 md:grid-cols-2">
          <Field id="title" label="What is it called?" className="md:col-span-2"><Input id="title" name="title" required /></Field>
          <Field id="summary" label="What will happen" className="md:col-span-2"><Textarea id="summary" name="summary" required rows={3} /></Field>
          <Field id="eventType" label="Kind">
            <Select id="eventType" name="eventType" defaultValue="webinar">
              {Object.entries(KIND).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field id="audience" label="Who it is for"><Input id="audience" name="audience" placeholder="IOU students, the public" /></Field>
          <Field id="startsAt" label="Starts"><Input id="startsAt" name="startsAt" type="datetime-local" required /></Field>
          <Field id="endsAt" label="Ends"><Input id="endsAt" name="endsAt" type="datetime-local" /></Field>
          <Field id="location" label="Where"><Input id="location" name="location" placeholder="Zoom, or a place" /></Field>
          <Field id="timezone" label="Time zone"><Input id="timezone" name="timezone" defaultValue="Africa/Accra" /></Field>
          <Field id="joinUrl" label="Link to join online"><Input id="joinUrl" name="joinUrl" type="url" placeholder="https://" /></Field>
          <Field id="registrationUrl" label="Link to register"><Input id="registrationUrl" name="registrationUrl" type="url" placeholder="https://" /></Field>
          <Field id="contactEmail" label="Email for questions"><Input id="contactEmail" name="contactEmail" type="email" /></Field>
          <Field id="hoursSuggest" label="Hours to offer those who come"><Input id="hoursSuggest" name="hoursSuggest" type="number" min={0} max={48} step="0.25" placeholder="1" /></Field>
          <label className="flex items-center gap-2.5 text-sm md:col-span-2"><input type="checkbox" name="published" defaultChecked className={box} /> Publish it now</label>
          {isOfficer ? <label className="flex items-center gap-2.5 text-sm md:col-span-2"><input type="checkbox" name="global" className={box} /> Show it to every committee</label> : null}
          <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save event</FormSubmitButton>
        </ActionForm>
      </Section>
    </>
  );
}
