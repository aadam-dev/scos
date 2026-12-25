import { CalendarPlus, CalendarRange, MapPin, Video } from "lucide-react";
import { rsvpEvent } from "@/actions/events";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { dayTime, monthName } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "My events | SCOS" };

/** Events that started up to three hours ago still count as current. */
const currentWindowStart = () => new Date(Date.now() - 3 * 3_600_000).toISOString();
const KIND: Record<string, string> = { webinar: "Webinar", workshop: "Workshop", training: "Training", meeting: "Open meeting", outreach: "Outreach", fundraiser: "Fundraiser", social: "Social", other: "Event" };

/** Member events live at /my-events; the public calendar owns /events. */
export default async function MemberEventsPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data: events }, { data: rsvps }] = await Promise.all([
    supabase
      .from("events")
      .select("id, title, summary, starts_at, timezone, location, join_url, event_type, status")
      .eq("published", true)
      .neq("status", "cancelled")
      .gte("starts_at", currentWindowStart())
      .or(`committee_id.eq.${profile.committee_id},committee_id.is.null`)
      .order("starts_at", { ascending: true }),
    supabase.from("event_rsvps").select("event_id, status").eq("profile_id", profile.id),
  ]);
  const mine = new Map((rsvps ?? []).map((r) => [r.event_id, r.status]));
  const list = events ?? [];

  return (
    <>
      <PageHeader title="My events" description="What is coming up. Say you're coming so the organisers can plan, and put it in your calendar." />
      <Section id="events" title="Coming up" bodyClassName={list.length ? "p-2 sm:p-2" : undefined}>
        {list.length ? (
          <ul role="list" className="grid divide-y divide-line">
            {list.map((e) => {
              const going = mine.get(e.id) === "going";
              return (
                <li key={e.id} className="grid gap-4 p-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto] sm:items-center sm:p-4">
                  <span className="hidden h-16 place-content-center rounded-[14px] bg-surface-2 text-center leading-none sm:grid">
                    <span className="num text-[1.375rem] tracking-[-0.02em]">{new Date(e.starts_at).getUTCDate()}</span>
                    <span className="mt-1 text-xs text-ink-3">{monthName(e.starts_at)}</span>
                  </span>
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{e.title}</h3>
                      <StatusChip label={KIND[e.event_type] ?? "Event"} tone="neutral" />
                    </div>
                    <p className="max-w-[65ch] text-[0.875rem] text-ink-2">{e.summary}</p>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3 [&_svg]:size-3.5">
                      <span>{dayTime(e.starts_at)}</span>
                      {e.location ? <span className="inline-flex items-center gap-1"><MapPin aria-hidden /> {e.location}</span> : null}
                      {e.join_url && going ? <a href={e.join_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline"><Video aria-hidden /> Join online</a> : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ButtonLink href={`/api/events/${e.id}/ics`} prefetch={false} variant="quiet" size="sm" aria-label={`Add ${e.title} to my calendar`}>
                      <CalendarPlus aria-hidden /> Calendar
                    </ButtonLink>
                    <ActionForm action={rsvpEvent}>
                      <input type="hidden" name="eventId" value={e.id} />
                      <input type="hidden" name="status" value={going ? "cancelled" : "going"} />
                      <FormSubmitButton size="sm" variant={going ? "outline" : "default"} pendingLabel="Saving..." aria-label={`${going ? "I can't come to" : "I'm coming to"} ${e.title}`}>
                        {going ? "I can't come" : "I'm coming"}
                      </FormSubmitButton>
                    </ActionForm>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<CalendarRange />} title="Nothing coming up">When your committee publishes an event it shows here, and you&apos;ll be told.</EmptyState>
        )}
      </Section>
    </>
  );
}
