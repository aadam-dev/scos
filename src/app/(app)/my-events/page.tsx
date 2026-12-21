import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { rsvpEvent } from "@/actions/events";
import { ActionForm } from "@/components/ui/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageEnter } from "@/components/layout/page-enter";
import { StatusChip } from "@/components/ui/status-chip";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Events - SCOS" };

/** Events that started up to three hours ago still count as current. */
function currentWindowStart() {
  return new Date(Date.now() - 3 * 3_600_000).toISOString();
}

/** Member events live at /my-events; public calendar owns /events. */
export default async function MemberEventsPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: events } = await supabase
    .from("events")
    .select("id, title, summary, starts_at, timezone, location, join_url, event_type, published")
    .eq("published", true)
    .gte("starts_at", currentWindowStart())
    .or(`committee_id.eq.${profile.committee_id},committee_id.is.null`)
    .order("starts_at", { ascending: true });

  const { data: rsvps } = await supabase
    .from("event_rsvps")
    .select("event_id, status")
    .eq("profile_id", profile.id);
  const myResponse = new Map((rsvps ?? []).map((r) => [r.event_id, r.status]));

  return (
    <PageEnter>
      <h1 className="text-3xl font-semibold tracking-tight">Upcoming events</h1>
      <p className="mt-2 text-muted-foreground">RSVP so your chair can plan, and add events to your calendar.</p>

      {(events ?? []).length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No upcoming events"
            description="When your committee publishes an event it will show up here with an RSVP button."
          />
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {(events ?? []).map((event) => {
            const response = myResponse.get(event.id);
            return (
              <article key={event.id} className="space-y-3 rounded-[16px] border border-border bg-card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip label={event.event_type} tone="brand" />
                  {response ? <StatusChip label={response} tone={response === "going" ? "pos" : "neutral"} /> : null}
                </div>
                <h2 className="text-lg font-semibold">{event.title}</h2>
                <p className="text-sm text-muted-foreground">{event.summary}</p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-4 w-4 text-[color:var(--brand)]" />
                    {new Date(event.starts_at).toLocaleString("en-GB", {
                      timeZone: event.timezone || "Africa/Accra",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                  {event.location ? (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-[color:var(--brand)]" />
                      {event.location}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={rsvpEvent}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <input type="hidden" name="status" value="going" />
                    <Button type="submit" size="sm" variant={response === "going" ? "secondary" : "default"}>
                      {response === "going" ? "Going" : "RSVP: I'm going"}
                    </Button>
                  </ActionForm>
                  <Link href={`/api/events/${event.id}/ics`} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                    .ics
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </PageEnter>
  );
}
