import { inviteOfficer, withdrawOfficerInvite } from "@/actions/officer";
import { CommitteeTable } from "@/components/officer/committee-table";
import { CommitteesMap } from "@/components/map/committees-map";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonLink, EmptyState, Insight, Metric, MetricGroup, PageHeader, Section, SegmentBar, TwoColumn, WButton } from "@/components/workspace";
import { getCommitteeMapItems } from "@/lib/committee-map";
import { hours, longDate, plural, shortDate } from "@/lib/dates";
import { liveOfficer } from "@/lib/officer-desk";
import { requireOfficerProfile } from "@/lib/officer";
import { loadProgramme } from "@/lib/programme";
import { createClient } from "@/lib/supabase/server";
import { pct, STANDING_RULES } from "@/lib/standing";

export const metadata = { title: "Officer desk | SCOS" };

export default async function OfficerDeskPage() {
  const [officer, programme, mapItems] = await Promise.all([requireOfficerProfile(), loadProgramme(), getCommitteeMapItems()]);
  const live = liveOfficer(officer);
  const { data: invites } = live ? await (await createClient()).from("officer_invites").select("id, email, created_at").is("accepted_at", null).order("created_at") : { data: null };
  const { parts, active, waiting, cycle, reports, reportOf } = programme;
  const sum = (k: "members" | "members_on_track" | "minutes_claimed" | "attendance_present" | "attendance_expected" | "meetings_held") => active.reduce((n, a) => n + Number(a.row[k]), 0);
  const attendance = pct(sum("attendance_present"), sum("attendance_expected"));
  const count = (key: string) => active.filter((a) => a.standing.key === key).length;
  const parted = (k: "taking_part" | "slipping" | "fallen" | "away" | "not_judged") => active.reduce((n, a) => n + (parts.get(a.row.committee_id)?.[k] ?? 0), 0);
  const toDecide = reports.filter((r) => r.status === "submitted");
  const inTrouble = active.filter((a) => a.standing.key === "quiet");
  const slugs = new Set(active.map((a) => a.row.slug));

  return (
    <>
      <PageHeader
        meta={longDate(new Date())}
        title="Officer desk"
        description={
          officer.platform_role === "officer"
            ? "How every Student Committee is doing, and which ones need a word from you."
            : "You are signed in as a committee chair, so this shows your own committee only."
        }
        actions={
          <>
            {officer.platform_role === "officer" ? <ButtonLink href="/officer/report" variant="secondary">Report pack</ButtonLink> : null}
            <ButtonLink href="/officer/trends" variant="secondary">Trends</ButtonLink>
            <ButtonLink href="/officer/awareness">{toDecide.length ? `Decide ${plural(toDecide.length, "report")}` : "Awareness Month"}</ButtonLink>
          </>
        }
      />

      <Section id="programme" title="This semester">
        <MetricGroup>
          <Metric label="Service hours claimed" value={hours(sum("minutes_claimed"))} size="lg" className="col-span-2" context="By members of every active committee" />
          <Metric label="Active committees" value={active.length} context={waiting.length ? `${waiting.length} not started yet` : undefined} />
          <Metric label="Active members" value={sum("members")} context={`${sum("members_on_track")} on course for 10 h`} />
          <Metric label="Attendance" value={attendance} unit={attendance === null ? undefined : "%"} context={`${plural(sum("meetings_held"), "meeting")} held`} />
        </MetricGroup>
      </Section>

      <Section
        id="committees"
        title="Committees compared"
        description={`Those who need help come first. The status counts these rules: ${STANDING_RULES.map((r) => r.toLowerCase()).join("; ")}.`}
        actions={<ButtonLink href="/officer/committees" variant="secondary" size="sm">All committees</ButtonLink>}
      >
        {active.length ? <CommitteeTable items={active} reports={reportOf} parts={parts} /> : <EmptyState title="No committee has started this semester">Committees appear here as soon as they have members or records.</EmptyState>}
      </Section>

      <TwoColumn
        main={
          <>
          <Section id="map" title="Where they are" description="Pick a committee to open its public page." bodyClassName="overflow-hidden p-0 sm:p-0">
            <CommitteesMap committees={mapItems.filter((m) => !slugs.size || slugs.has(m.slug))} className="relative h-[380px] w-full overflow-hidden rounded-card" />
          </Section>
            {live ? (
              <Section id="invite" title="Name another officer" description="They become an SC Officer, with everything you can see, the first time they sign in with this address.">
                <ActionForm action={inviteOfficer} className="grid gap-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="officer-email">Their email</Label>
                    <Input id="officer-email" name="email" type="email" required />
                  </div>
                  <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Add</FormSubmitButton>
                </ActionForm>
                {invites?.length ? (
                  <ul className="mt-5 border-t border-line" aria-label="Named, not signed in yet">
                    {invites.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                        <span className="min-w-0"><span className="block truncate text-sm">{i.email}</span><span className="text-[0.8125rem] text-ink-3">Named {shortDate(i.created_at)}. Not signed in yet.</span></span>
                        <ActionForm action={withdrawOfficerInvite}><input type="hidden" name="id" value={i.id} /><WButton type="submit" variant="quiet" size="sm" aria-label={`Take ${i.email} off the list`}>Remove</WButton></ActionForm>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Section>
            ) : null}
          </>
        }
        side={
          <>
            {inTrouble.length ? (
              <Insight className="mt-4" tone="attention" headline="Gone quiet" figure={inTrouble.length} source={{ kind: "rule", label: "No meeting or service for 45 days" }} action={{ label: "See why", href: "/officer/committees" }}>
                {inTrouble.map((a) => a.row.name.replace(/ Student Committee$/, "")).join(", ")}. A call to the chair now is easier than a missing report later. Open a committee to see who to talk to.
              </Insight>
            ) : null}
            <Section id="taking-part" title="Member engagement" description="Judged by recent meetings and service. Open a committee to see who.">
              <SegmentBar
                label="Members by engagement"
                segments={[
                  { label: "Active", value: parted("taking_part"), color: "var(--pos)" },
                  { label: "At risk", value: parted("slipping"), color: "var(--warn)" },
                  { label: "Inactive", value: parted("fallen"), color: "var(--neg)" },
                  { label: "Away, new or too early", value: parted("away") + parted("not_judged"), color: "var(--line-strong)" },
                ]}
              />
            </Section>
            <Section id="standing" title="How they are doing">
              <SegmentBar
                label="Committees by standing"
                segments={[
                  { label: "Going well", value: count("well"), color: "var(--pos)" },
                  { label: "Needs a word", value: count("watch"), color: "var(--warn)" },
                  { label: "Gone quiet", value: count("quiet"), color: "var(--neg)" },
                ]}
              />
            </Section>
            {cycle ? (
              <Section id="awareness" title={cycle.title} description={cycle.deadline ? `Reports close ${shortDate(cycle.deadline)}` : undefined}>
                <SegmentBar
                  label="Where the reports have got to"
                  segments={[
                    { label: "Accepted", value: reports.filter((r) => r.status === "accepted").length, color: "var(--pos)" },
                    { label: "To decide", value: toDecide.length, color: "var(--chart-1)" },
                    { label: "Sent back", value: reports.filter((r) => r.status === "returned").length, color: "var(--warn)" },
                    { label: "Being written", value: reports.filter((r) => r.status === "draft").length, color: "var(--line-strong)" },
                  ]}
                />
              </Section>
            ) : null}
          </>
        }
      />
    </>
  );
}
