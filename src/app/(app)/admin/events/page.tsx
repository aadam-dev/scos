import Link from "next/link";
import { createEvent, markAttendance, publishEvent, suggestEventHours } from "@/actions/events";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { safeRows } from "@/lib/ops";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { EventRsvp, ScEvent } from "@/lib/types";

export const metadata = { title: "Manage events - SCOS" };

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
  const isOfficer = profile.platform_role === "officer";

  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="heading-3 text-ink-900">Events</h1>
        <p className="body-small mt-1 text-ink-600">
          Create events, publish them to members and the public calendar, take attendance, and suggest
          hours into the logbook. This generalises the webinars board; existing webinars remain under{" "}
          <Link href="/admin/webinars" className="underline">
            Admin &gt; Webinars
          </Link>
          .
        </p>
      </div>

      <section className="workspace-card p-5">
        <h2 className="text-base font-semibold text-ink-900">New event</h2>
        <ActionForm action={createEvent} className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="title">Title</Label>
            <Input id="title" name="title" required />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="summary">Summary</Label>
            <Textarea id="summary" name="summary" required rows={3} />
          </div>
          <div>
            <Label htmlFor="eventType">Type</Label>
            <Select id="eventType" name="eventType" defaultValue="webinar">
              <option value="webinar">Webinar</option>
              <option value="workshop">Workshop</option>
              <option value="training">Training</option>
              <option value="meeting">Open meeting</option>
              <option value="outreach">Outreach</option>
              <option value="fundraiser">Fundraiser</option>
              <option value="social">Social</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="audience">Audience</Label>
            <Input id="audience" name="audience" placeholder="IOU students, public, ..." />
          </div>
          <div>
            <Label htmlFor="startsAt">Starts at</Label>
            <Input id="startsAt" name="startsAt" type="datetime-local" required />
          </div>
          <div>
            <Label htmlFor="endsAt">Ends at</Label>
            <Input id="endsAt" name="endsAt" type="datetime-local" />
          </div>
          <div>
            <Label htmlFor="timezone">Timezone</Label>
            <Input id="timezone" name="timezone" defaultValue="Africa/Accra" />
          </div>
          <div>
            <Label htmlFor="location">Location / platform</Label>
            <Input id="location" name="location" placeholder="Zoom, Accra venue..." />
          </div>
          <div>
            <Label htmlFor="joinUrl">Join URL</Label>
            <Input id="joinUrl" name="joinUrl" type="url" placeholder="https://" />
          </div>
          <div>
            <Label htmlFor="registrationUrl">Registration URL</Label>
            <Input id="registrationUrl" name="registrationUrl" type="url" placeholder="https://" />
          </div>
          <div>
            <Label htmlFor="contactEmail">Contact email</Label>
            <Input id="contactEmail" name="contactEmail" type="email" />
          </div>
          <div>
            <Label htmlFor="hoursSuggest">Suggested hours for attendees</Label>
            <Input id="hoursSuggest" name="hoursSuggest" type="number" min={0} max={48} step="0.25" placeholder="1" />
          </div>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="published" defaultChecked />
            Publish immediately
          </label>
          {isOfficer ? (
            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input type="checkbox" name="global" />
              Global event (visible to every committee)
            </label>
          ) : null}
          <div className="md:col-span-2">
            <FormSubmitButton pendingLabel="Saving...">Save event</FormSubmitButton>
          </div>
        </ActionForm>
      </section>

      {events.length === 0 ? (
        <EmptyState
          title="No events yet"
          description="Create your first event above. If events never appear after saving, the platform migration may not be applied yet."
        />
      ) : (
        <div className="space-y-4">
          {events.map((event) => {
            const going = rsvps.filter((r) => r.event_id === event.id && r.status === "going");
            const present = new Set(
              attendance.filter((a) => a.event_id === event.id && a.attended).map((a) => a.profile_id),
            );
            return (
              <article key={event.id} className="workspace-card space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip label={event.event_type} tone="brand" />
                  <StatusChip
                    label={event.published ? event.status : "draft"}
                    tone={event.published ? "pos" : event.status === "cancelled" ? "neg" : "warn"}
                  />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-ink-900">{event.title}</h2>
                  <p className="text-sm text-ink-600">
                    {new Date(event.starts_at).toLocaleString()} · {event.timezone} · {going.length} going
                  </p>
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <ActionForm action={publishEvent}>
                    <input type="hidden" name="id" value={event.id} />
                    <input type="hidden" name="intent" value={event.published ? "unpublish" : "publish"} />
                    <FormSubmitButton variant="outline" pendingLabel="Saving...">
                      {event.published ? "Unpublish" : "Publish"}
                    </FormSubmitButton>
                  </ActionForm>
                  {event.status !== "cancelled" ? (
                    <ActionForm action={publishEvent}>
                      <input type="hidden" name="id" value={event.id} />
                      <input type="hidden" name="intent" value="cancel" />
                      <FormSubmitButton variant="ghost" pendingLabel="Cancelling...">
                        Cancel event
                      </FormSubmitButton>
                    </ActionForm>
                  ) : null}
                  <a href={`/api/events/${event.id}/ics`} className={cn(buttonVariants({ variant: "ghost" }))}>
                    .ics
                  </a>
                </div>

                <details className="rounded-lg border border-ink-200 p-3">
                  <summary className="cursor-pointer text-sm font-medium text-ink-800">
                    Attendance ({present.size} present)
                  </summary>
                  <div className="mt-3 space-y-2">
                    {going.length === 0 ? (
                      <p className="text-sm text-ink-600">No RSVPs yet.</p>
                    ) : (
                      going.map((rsvp) => (
                        <ActionForm
                          key={rsvp.id}
                          action={markAttendance}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <input type="hidden" name="eventId" value={event.id} />
                          <input type="hidden" name="profileId" value={rsvp.profile_id} />
                          <input
                            type="hidden"
                            name="attended"
                            value={present.has(rsvp.profile_id) ? "false" : "true"}
                          />
                          <span className="text-sm text-ink-800">
                            {nameById.get(rsvp.profile_id) ?? "Member"}
                          </span>
                          <FormSubmitButton
                            size="sm"
                            variant={present.has(rsvp.profile_id) ? "secondary" : "outline"}
                            pendingLabel="..."
                          >
                            {present.has(rsvp.profile_id) ? "Present" : "Mark present"}
                          </FormSubmitButton>
                        </ActionForm>
                      ))
                    )}
                    <ActionForm action={suggestEventHours} className="pt-2">
                      <input type="hidden" name="eventId" value={event.id} />
                      <FormSubmitButton size="sm" pendingLabel="Suggesting...">
                        Suggest hours for attendees
                      </FormSubmitButton>
                    </ActionForm>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
