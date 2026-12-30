import { MapPinned } from "lucide-react";
import { recordVisit } from "@/actions/outreach";
import { ServiceKindFields } from "@/components/activities/service-kind-fields";
import { PeopleTicks } from "@/components/activities/who-was-there";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DataList, DataRow, EmptyState, Metric, MetricGroup, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { VISIT_KINDS, type Tally, type Visit } from "@/lib/outreach";
import { committeeMates } from "@/lib/outreach-data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Visits | SCOS" };

export default async function VisitsPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [mates, visits, tallies] = await Promise.all([
    committeeMates(supabase),
    safeRows<Visit>(() => supabase.from("outreach_visits").select("*").eq("committee_id", profile.committee_id).order("visited_on", { ascending: false }).limit(200)),
    safeRows<Tally>(() => supabase.rpc("outreach_tallies")),
  ]);
  const of = new Map(tallies.map((t) => [t.visit_id, t]));
  const total = (key: "people" | "waiting" | "joined") => tallies.reduce((n, t) => n + Number(t[key]), 0);
  const columns = [{ label: "People met" }, { label: "To follow up" }, { label: "Joined", hideBelow: "md" as const }];

  return (
    <>
      <PageHeader title="Visits" description="Schools, masjids and places the committee has been to, and what came of each. Open a visit to add the people you met." />
      <TwoColumn
        main={
          <>
            {tallies.length ? (
              <Section id="so-far" title="So far">
                <MetricGroup>
                  <Metric label="People met" value={total("people")} size="lg" className="col-span-2" />
                  <Metric label="Still to follow up" value={total("waiting")} />
                  <Metric label="Joined" value={total("joined")} />
                </MetricGroup>
              </Section>
            ) : null}
            <Section id="visits" title="Every visit" description={visits.length ? plural(visits.length, "visit") : undefined}>
              {visits.length ? (
                <DataList label="Visits" metrics={columns}>
                  {visits.map((v) => {
                    const t = of.get(v.id);
                    return (
                      <DataRow
                        key={v.id}
                        id={v.id}
                        href={`/visits/${v.id}`}
                        title={v.title}
                        meta={[VISIT_KINDS[v.kind], v.place, shortDate(v.visited_on)]}
                        columns={columns}
                        metrics={[{ value: Number(t?.people ?? 0) }, { value: Number(t?.waiting ?? 0) }, { value: Number(t?.joined ?? 0) }]}
                      />
                    );
                  })}
                </DataList>
              ) : (
                <EmptyState icon={<MapPinned />} title="No visits yet">
                  Record the first one with the form. You can add the people you met straight after.
                </EmptyState>
              )}
            </Section>
          </>
        }
        side={
          <Section id="record-visit" title="Record a visit">
            <ActionForm action={recordVisit} className="grid gap-4">
              <Field id="title" label="What was it?">
                <Input id="title" name="title" placeholder="Talk at Accra Girls SHS" minLength={3} maxLength={120} required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="kind" label="Kind of place">
                  <Select id="kind" name="kind" defaultValue="school">
                    {Object.entries(VISIT_KINDS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="visitedOn" label="Day">
                  <Input id="visitedOn" name="visitedOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
                </Field>
              </div>
              <Field id="place" label="Where">
                <Input id="place" name="place" placeholder="Shiashie, Accra" maxLength={160} />
              </Field>
              <ServiceKindFields id="visit" />
              <fieldset className="grid gap-1.5">
                <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">Who from the committee was there?</legend>
                <PeopleTicks people={mates} chosen={mates.some((m) => m.id === profile.id) ? [profile.id] : []} label="Members who were there" />
              </fieldset>
              <Field id="notes" label="Notes" hint="The whole committee can read these, so leave people's details out.">
                <Textarea id="notes" name="notes" rows={3} maxLength={2000} />
              </Field>
              <FormSubmitButton className="justify-self-start">Save and add people</FormSubmitButton>
            </ActionForm>
          </Section>
        }
      />
    </>
  );
}
