import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { removeVisit } from "@/actions/outreach";
import { ConfirmRemove } from "@/components/outreach/confirm-remove";
import { PeopleSheet } from "@/components/outreach/people-sheet";
import { PeopleTable } from "@/components/outreach/people-table";
import { EmptyState, PageHeader, Section, Sections } from "@/components/workspace";
import { longDate, plural } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { isOutreachLead, VISIT_KINDS, type PersonMet, type Tally, type Visit } from "@/lib/outreach";
import { committeeMates, nameMap } from "@/lib/outreach-data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Visit | SCOS" };

/** People go cold quickly, so the first follow-up is suggested for three days from now. */
function inThreeDays() {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 3);
  return day.toISOString().slice(0, 10);
}

const isId = (v: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);

export default async function VisitPage({ params }: PageProps<"/visits/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const [{ data }, people, mates, tallies] = await Promise.all([
    supabase.from("outreach_visits").select("*").eq("id", id).maybeSingle(),
    safeRows<PersonMet>(() => supabase.from("outreach_contacts").select("*").eq("visit_id", id).order("created_at")),
    committeeMates(supabase),
    safeRows<Tally>(() => supabase.rpc("outreach_tallies")),
  ]);
  if (!data) notFound();
  const visit = data as Visit;
  const names = nameMap(mates);
  const lead = isOutreachLead(profile);
  const met = Number(tallies.find((t) => t.visit_id === id)?.people ?? people.length);
  const hidden = met - people.length;
  const by = visit.created_by ? names.get(visit.created_by) : null;

  return (
    <>
      <PageHeader back={{ href: "/visits", label: "Visits" }} title={visit.title} description={[VISIT_KINDS[visit.kind], visit.place, longDate(visit.visited_on), by ? `recorded by ${by}` : null].filter(Boolean).join(" · ")} />
      <Sections>
        <Section id="add-people" title="Add people you met" description="Type them in, or paste them from a spreadsheet.">
          <PeopleSheet visitId={visit.id} followUpBy={inThreeDays()} />
        </Section>
        <Section id="people" title="People met here" description={hidden > 0 ? `${plural(met, "person", "people")} in all. You see the ones you met or are following up.` : people.length ? plural(people.length, "person", "people") : undefined}>
          {people.length ? (
            <PeopleTable people={people} names={names} caption={`People met at ${visit.title}`} />
          ) : (
            <EmptyState icon={<Users />} title={hidden > 0 ? "None of these are yours to follow up" : "Nobody added yet"}>
              {hidden > 0 ? "Their details are kept to whoever met them and the people who run outreach." : "Add the first person above."}
            </EmptyState>
          )}
        </Section>
        {visit.notes || lead || visit.created_by === profile.id ? (
          <Section id="about" title="About this visit">
            {visit.notes ? <p className="max-w-[70ch] whitespace-pre-wrap text-sm text-ink-2">{visit.notes}</p> : null}
            {(lead || visit.created_by === profile.id) && met === 0 ? (
              <ConfirmRemove label="Remove this visit" action={removeVisit} name="visitId" value={visit.id}>
                The visit and its notes go for good.
              </ConfirmRemove>
            ) : !visit.notes ? (
              <p className="text-sm text-ink-3">No notes were written.</p>
            ) : null}
          </Section>
        ) : null}
      </Sections>
    </>
  );
}
