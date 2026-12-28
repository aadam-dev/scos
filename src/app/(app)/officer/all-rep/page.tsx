import { CalendarDays } from "lucide-react";
import { moveRepMeeting, planRepMeeting } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader, Section, StatusChip, TwoColumn, WButton } from "@/components/workspace";
import { dayTime, plural } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "All Rep meetings - Officer console" };
interface Meeting { id: string; title: string; starts_at: string; opened_at: string | null; closed_at: string | null }

function Step({ id, to, label, variant }: { id: string; to: "open" | "close" | "cancel"; label: string; variant?: "secondary" | "quiet" }) {
  return <ActionForm action={moveRepMeeting}><input type="hidden" name="meetingId" value={id} /><input type="hidden" name="to" value={to} /><WButton type="submit" size="sm" variant={variant}>{label}</WButton></ActionForm>;
}

export default async function OfficerAllRepPage() {
  const officer = await requireOfficerProfile();
  const isOfficer = officer.platform_role === "officer";
  const db = await createClient();
  const [meetings, codes, came] = await Promise.all([
    db.from("rep_meetings").select("id, title, starts_at, opened_at, closed_at").order("starts_at", { ascending: false }).limit(40),
    db.from("rep_meeting_codes").select("meeting_id, code"),
    db.from("rep_attendance").select("meeting_id, committee_id").limit(5000),
  ]);
  if (meetings.error || codes.error || came.error) throw new Error("The meetings could not be read.");
  const code = new Map((codes.data as { meeting_id: string; code: string }[]).map((c) => [c.meeting_id, c.code]));
  const people = came.data as { meeting_id: string; committee_id: string | null }[];
  return (
    <>
      <PageHeader title="All Rep meetings" description="Plan the meeting, show the code while it runs, and SCOS keeps who came." />
      <TwoColumn
        main={
          <Section id="meetings" title="Meetings">
            {meetings.data.length ? (
              <ul className="divide-y divide-line">
                {(meetings.data as Meeting[]).map((m) => {
                  const here = people.filter((p) => p.meeting_id === m.id);
                  const live = m.opened_at && !m.closed_at;
                  return (
                    <li key={m.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="grid gap-0.5"><h3 className="font-medium text-ink">{m.title}</h3><p className="text-[0.8125rem] text-ink-3">{dayTime(m.starts_at)} GMT{m.opened_at ? ` · ${plural(here.length, "person", "people")} from ${plural(new Set(here.map((p) => p.committee_id)).size, "committee")}` : ""}</p></div>
                        <StatusChip label={live ? "Check-in open" : m.closed_at ? "Finished" : "Planned"} tone={live ? "brand" : m.closed_at ? "pos" : "neutral"} />
                      </div>
                      {live && isOfficer ? <div className="grid justify-items-center gap-1 rounded-card bg-brand-tint px-4 py-6"><p className="text-[0.8125rem] text-ink-2">Show this on the screen. Members type it under Meetings, All Rep.</p><p className="num text-[2.25rem] font-light tracking-[0.12em] text-ink sm:text-[3rem]">{code.get(m.id)?.replace(/(.{4})/, "$1 ")}</p></div> : null}
                      {isOfficer ? <div className="flex flex-wrap gap-2">{live ? <Step id={m.id} to="close" label="Close check-in" /> : <Step id={m.id} to="open" label={m.closed_at ? "Open again" : "Open check-in"} variant={m.closed_at ? "quiet" : undefined} />}{!m.opened_at ? <Step id={m.id} to="cancel" label="Remove" variant="quiet" /> : null}</div> : null}
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState icon={<CalendarDays />} title="No meeting planned">IOU holds two each semester.</EmptyState>}
          </Section>
        }
        side={
          isOfficer ? (
            <Section id="plan" title="Plan a meeting" description="Every member is told.">
              <ActionForm action={planRepMeeting} className="grid gap-4">
                <Field id="title" label="Name"><Input id="title" name="title" required minLength={3} maxLength={160} defaultValue="All Rep meeting" /></Field>
                <div className="grid gap-4 sm:max-lg:grid-cols-2"><Field id="date" label="Day"><Input id="date" name="date" type="date" required /></Field><Field id="time" label="Time (GMT)"><Input id="time" name="time" type="time" required /></Field></div>
                <Field id="link" label="Link to join"><Input id="link" name="link" type="url" placeholder="https://" /></Field>
                <Field id="agenda" label="What it covers"><Textarea id="agenda" name="agenda" rows={4} maxLength={4000} /></Field>
                <WButton type="submit" className="justify-self-start">Plan the meeting</WButton>
              </ActionForm>
            </Section>
          ) : null
        }
      />
    </>
  );
}
