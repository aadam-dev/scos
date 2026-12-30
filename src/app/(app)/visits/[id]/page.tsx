import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { changeWhoWasThere, removeVisit } from "@/actions/outreach";
import { ServiceKindFields } from "@/components/activities/service-kind-fields";
import { PeopleTicks } from "@/components/activities/who-was-there";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";
import { ConfirmRemove } from "@/components/outreach/confirm-remove";
import { PeopleSheet } from "@/components/outreach/people-sheet";
import { PeopleTable } from "@/components/outreach/people-table";
import { EmptyState, PageHeader, Section, Sections } from "@/components/workspace";
import { hours, longDate, plural } from "@/lib/dates";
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

export default async function VisitPage({ params, searchParams }: PageProps<"/visits/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const profile = await requireProfile();
  if (!isId(id)) notFound();
  const supabase = await createClient();
  const [{ data }, there, people, mates, tallies] = await Promise.all([
    supabase.from("outreach_visits").select("*").eq("id", id).maybeSingle(),
    safeRows<{ profile_id: string }>(() => supabase.from("service_people").select("profile_id").eq("source_type", "visit").eq("source_id", id)),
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
  const canChange = lead || visit.created_by === profile.id || profile.role === "chair" || profile.role === "secretary";
  const team = there.map((t) => t.profile_id);
  const by = visit.created_by ? names.get(visit.created_by) : null;

  return (
    <>
      <PageHeader back={{ href: "/visits", label: "Visits" }} title={visit.title} description={[VISIT_KINDS[visit.kind], visit.place, longDate(visit.visited_on), by ? `recorded by ${by}` : null].filter(Boolean).join(" · ")} />
      {query.saved ? <Alert variant="success" className="mt-4">Saved. Everyone&apos;s logbook is up to date.</Alert> : null}
      {query.names ? <Alert variant="warning" className="mt-4">The visit is saved, but not who was there. Tick the names below.</Alert> : null}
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
        <Section id="who-was-there" title="Who was there" description={visit.minutes ? `${visit.service_kind ?? "Service"}, ${hours(visit.minutes)} h each. It goes in their logbooks by itself.` : "This visit gives no service hours."}>
          {team.length ? <p className="text-sm text-ink-2">{team.map((t) => names.get(t) ?? "A former member").sort().join(", ")}</p> : <p className="text-sm text-ink-3">Nobody has been added yet.</p>}
          {canChange ? (
            <details className="group rounded-[14px] bg-surface-2" open={!team.length}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-[0.8125rem] font-medium">
                {team.length ? "Change names or hours" : "Add names and hours"}
                <span className="text-lg leading-none font-light text-ink-3 transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <SafeForm key={`${team.join()}${visit.minutes}${visit.service_kind}`} action={changeWhoWasThere} className="grid gap-4 px-4 pb-4">
                <input type="hidden" name="visitId" value={visit.id} />
                <ServiceKindFields id="visit" kind={visit.service_kind} hours={visit.minutes ? visit.minutes / 60 : null} />
                <PeopleTicks people={mates} chosen={team.filter((t) => names.has(t))} label="Members who were there" />
                <FormSubmitButton className="justify-self-start" pendingLabel="Saving...">Save</FormSubmitButton>
              </SafeForm>
            </details>
          ) : null}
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
