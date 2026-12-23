import { CalendarDays, Radio } from "lucide-react";
import { MeetingLine, RsvpButtons } from "@/components/meetings/meeting-bits";
import { ButtonLink, CountPill, EmptyState, PageHeader, Section } from "@/components/workspace";
import { loadMeetings, myInvitations } from "@/lib/meetings/load";
import { dayKey } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Meetings - SCOS" };

export default async function MeetingsPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "chair" || profile.role === "secretary";
  // eslint-disable-next-line react-hooks/purity -- server component, one request
  const now = Date.now();
  const since = new Date(now - 60 * 86_400_000).toISOString();
  const meetings = await loadMeetings(supabase, { from: since, limit: 300 });
  const invites = await myInvitations(supabase, profile.id, meetings.map((m) => m.id));

  const live = meetings.filter((m) => m.status === "open" || m.status === "live");
  const ahead = meetings.filter((m) => ["scheduled", "draft"].includes(m.status) && new Date(m.ends_at ?? m.scheduled_at).getTime() >= now - 3 * 3600_000);
  const today = dayKey(new Date(now).toISOString());
  const todays = ahead.filter((m) => dayKey(m.scheduled_at, m.timezone) === today);
  const later = ahead.filter((m) => !todays.includes(m));
  const waiting = ahead.filter((m) => m.status === "scheduled" && invites.get(m.id)?.rsvp === "pending");
  const past = meetings.filter((m) => m.status === "completed" || m.status === "cancelled").reverse().slice(0, 12);

  let needMinutes: typeof past = [];
  if (isAdmin) {
    const held = past.filter((m) => m.status === "completed");
    if (held.length) {
      const { data } = await supabase.from("meeting_minutes").select("meeting_id, published_at").in("meeting_id", held.map((m) => m.id));
      const published = new Set((data ?? []).filter((r) => r.published_at).map((r) => r.meeting_id));
      needMinutes = held.filter((m) => !published.has(m.id));
    }
  }

  return (
    <>
      <PageHeader
        title="Meetings"
        description="What's coming up, what needs your answer, and the record of meetings held."
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/meetings/calendar" variant="secondary">
              <CalendarDays aria-hidden /> Calendar
            </ButtonLink>
            {isAdmin ? <ButtonLink href="/meetings/new">Schedule a meeting</ButtonLink> : null}
          </div>
        }
      />

      {live.length ? (
        <Section title="Happening now">
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {live.map((m) => (
              <MeetingLine key={m.id} m={m}>
                <ButtonLink href="/meetings/live" size="sm">
                  <Radio aria-hidden /> Check in
                </ButtonLink>
              </MeetingLine>
            ))}
          </ul>
        </Section>
      ) : null}

      {waiting.length ? (
        <Section title={<span className="inline-flex items-center gap-2">Waiting for your answer <CountPill n={waiting.length} tone="warn" /></span>} description="Let the organisers know whether you can come. This isn't attendance: you still check in on the day.">
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {waiting.map((m) => (
              <MeetingLine key={m.id} m={m}>
                <RsvpButtons meetingId={m.id} current="pending" />
              </MeetingLine>
            ))}
          </ul>
        </Section>
      ) : null}

      {isAdmin && needMinutes.length ? (
        <Section title={<span className="inline-flex items-center gap-2">Minutes to write <CountPill n={needMinutes.length} tone="warn" /></span>}>
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {needMinutes.map((m) => (
              <MeetingLine key={m.id} m={m}>
                <ButtonLink href={`/admin/meetings/${m.id}/minutes`} size="sm" variant="secondary">
                  Write minutes
                </ButtonLink>
              </MeetingLine>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Today">
        {todays.length ? (
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {todays.map((m) => (
              <MeetingLine key={m.id} m={m} rsvp={invites.get(m.id)?.rsvp} />
            ))}
          </ul>
        ) : (
          <p className="text-[0.875rem] text-ink-3">Nothing today.</p>
        )}
      </Section>

      <Section title="Coming up">
        {later.length ? (
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {later.slice(0, 20).map((m) => (
              <MeetingLine key={m.id} m={m} rsvp={invites.get(m.id)?.rsvp} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<CalendarDays />}
            title="No meetings scheduled"
            action={isAdmin ? <ButtonLink href="/meetings/new">Schedule a meeting</ButtonLink> : undefined}
          >
            {isAdmin ? "Schedule the next one so members can plan for it." : "Your chair or secretary will schedule the next one. You'll be notified."}
          </EmptyState>
        )}
      </Section>

      {past.length ? (
        <Section title="Recent meetings" description="Minutes, attendance and decisions stay here after the meeting.">
          <ul className="rounded-card bg-surface p-4 shadow-card">
            {past.map((m) => (
              <MeetingLine key={m.id} m={m} />
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
