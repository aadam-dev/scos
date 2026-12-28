import { CalendarDays, Check } from "lucide-react";
import { checkInRepMeeting } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { dayTime, longDate } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "All Rep meetings | SCOS" };
interface Meeting { id: string; title: string; starts_at: string; link: string | null; agenda: string | null; opened_at: string | null; closed_at: string | null }

export default async function AllRepPage() {
  const profile = await requireProfile();
  const db = await createClient();
  const [meetings, mine] = await Promise.all([
    db.from("rep_meetings").select("id, title, starts_at, link, agenda, opened_at, closed_at").order("starts_at", { ascending: false }).limit(40),
    db.from("rep_attendance").select("meeting_id").eq("profile_id", profile.id),
  ]);
  if (meetings.error || mine.error) throw new Error("The meetings could not be read.");
  const been = new Set((mine.data as { meeting_id: string }[]).map((m) => m.meeting_id));
  const all = meetings.data as Meeting[];
  const ahead = all.filter((m) => !m.closed_at).reverse();
  const past = all.filter((m) => m.closed_at);
  return (
    <>
      <PageHeader title="All Rep meetings" description="Every committee together with the SC Officers, usually twice a semester. Being there counts towards your rewards." />
      <Section id="next" title="Coming up">
        {ahead.length ? (
          <ul className="divide-y divide-line">
            {ahead.map((m) => (
              <li key={m.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="grid gap-0.5"><h3 className="text-[1.0625rem] font-medium text-ink">{m.title}</h3><p className="text-[0.875rem] text-ink-3">{dayTime(m.starts_at)}, Accra time (GMT)</p></div>
                  <span className="flex items-center gap-2">{been.has(m.id) ? <StatusChip label="You're checked in" tone="pos" /> : m.opened_at ? <StatusChip label="Check-in open" tone="brand" /> : null}{m.link ? <ButtonLink href={m.link} variant="secondary" size="sm" target="_blank" rel="noreferrer">Join online</ButtonLink> : null}</span>
                </div>
                {m.agenda ? <p className="max-w-[72ch] text-[0.875rem] whitespace-pre-wrap text-ink-2">{m.agenda}</p> : null}
                {m.opened_at && !been.has(m.id) ? (
                  <ActionForm action={checkInRepMeeting} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="meetingId" value={m.id} />
                    <Field id={`code-${m.id}`} label="Code on the screen" className="w-48"><Input id={`code-${m.id}`} name="code" required autoComplete="off" autoCapitalize="characters" maxLength={12} className="num tracking-[0.15em] uppercase" /></Field>
                    <WButton type="submit" className="h-10">Check in</WButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<CalendarDays />} title="Nothing planned yet">You&apos;ll be told when the officers set a date.</EmptyState>}
      </Section>
      {past.length ? (
        <Section id="past" title="Past meetings">
          <ul className="divide-y divide-line">
            {past.map((m) => <li key={m.id} className="flex items-center justify-between gap-3 py-2.5"><span className="grid min-w-0"><span className="truncate text-ink">{m.title}</span><span className="text-[0.8125rem] text-ink-3">{longDate(m.starts_at)}</span></span>{been.has(m.id) ? <span className="flex items-center gap-1.5 text-[0.8125rem] text-pos"><Check className="size-4" aria-hidden /> You were there</span> : <span className="text-[0.8125rem] text-ink-3">Not checked in</span>}</li>)}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
