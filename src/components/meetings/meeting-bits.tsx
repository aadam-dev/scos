import Link from "@/components/workspace/link";
import { CalendarClock, Link2, MapPin } from "lucide-react";
import { respondToMeeting } from "@/actions/meeting-schedule";
import { ActionForm } from "@/components/ui/action-form";
import { StatusChip, WButton } from "@/components/workspace";
import { MEETING_CATEGORIES } from "@/lib/meetings/categories";
import { RSVP_LABEL, statusLabel, type Rsvp } from "@/lib/meetings/lifecycle";
import type { MeetingRow } from "@/lib/meetings/load";
import { formatMeetingTime } from "@/lib/meetings/time";

export function MeetingWhere({ m }: { m: Pick<MeetingRow, "provider" | "location" | "join_url"> }) {
  if (m.provider === "link") {
    return (
      <span className="inline-flex items-center gap-1">
        <Link2 className="size-3.5" aria-hidden /> Online{m.location && m.location !== "Online" ? ` + ${m.location}` : ""}
      </span>
    );
  }
  return m.location ? (
    <span className="inline-flex items-center gap-1">
      <MapPin className="size-3.5" aria-hidden /> {m.location}
    </span>
  ) : null;
}

export function MeetingLine({ m, rsvp, children }: { m: MeetingRow; rsvp?: Rsvp | null; children?: React.ReactNode }) {
  const st = statusLabel(m);
  return (
    <li className="grid gap-2 border-t border-line py-3 first:border-0 first:pt-0 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/meetings/${m.id}`} className="font-medium text-ink hover:underline">
            {m.title}
          </Link>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.75rem] text-ink-2">{MEETING_CATEGORIES[m.category].short}</span>
          {m.status !== "scheduled" ? <StatusChip label={st.label} tone={st.tone} /> : null}
          {rsvp && rsvp !== "pending" ? <span className="text-[0.75rem] text-ink-3">You: {RSVP_LABEL[rsvp]}</span> : null}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] text-ink-3">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3.5" aria-hidden /> {formatMeetingTime(m.scheduled_at, m.ends_at, m.timezone)}
          </span>
          <MeetingWhere m={m} />
        </p>
      </div>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </li>
  );
}

export function RsvpButtons({ meetingId, title, current }: { meetingId: string; title: string; current: Rsvp }) {
  const options: { answer: Exclude<Rsvp, "pending">; label: string }[] = [
    { answer: "accepted", label: "I'll be there" },
    { answer: "tentative", label: "Maybe" },
    { answer: "declined", label: "Can't come" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <ActionForm key={o.answer} action={respondToMeeting}>
          <input type="hidden" name="meetingId" value={meetingId} />
          <input type="hidden" name="answer" value={o.answer} />
          <WButton type="submit" size="sm" variant={current === o.answer ? "primary" : "secondary"} aria-label={`${o.label}, ${title}`} aria-pressed={current === o.answer}>
            {o.label}
          </WButton>
        </ActionForm>
      ))}
    </div>
  );
}
