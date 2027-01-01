import { HandCoins } from "lucide-react";
import { setFundingPot } from "@/actions/funding";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DataList, DataRow, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, StatusChip, TwoColumn, WButton } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { givenIn, halfLabel, halfOf, nextHalf, officerStatus, reportDue, reportIsLate } from "@/lib/funding";
import { fundingList } from "@/lib/funding-data";
import { amount, CURRENCY } from "@/lib/money";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Funding - Officer console" };
const short = (n?: string | null) => (n ?? "A committee").replace(/ Student Committee$/, "");

export default async function OfficerFundingPage({ searchParams }: PageProps<"/officer/funding">) {
  const officer = await requireOfficerProfile();
  const live = officer.sandbox_view !== "officer";
  const [params, list, pots] = await Promise.all([searchParams, fundingList(), createClient().then((db) => db.from("funding_pots").select("half_year, amount, note"))]);
  const now = halfOf(new Date().toISOString());
  const half = params.half === nextHalf(now) ? nextHalf(now) : now;
  const pot = pots.data?.find((p) => p.half_year === half);
  const given = givenIn(list, half);
  const asking = list.filter((r) => r.half_year === half && ["sent", "question"].includes(r.status)).reduce((n, r) => n + r.asked, 0);
  const waiting = list.filter((r) => r.status === "sent" || r.status === "reported").sort((a, b) => ((a.reported_at ?? a.sent_at) ?? "").localeCompare((b.reported_at ?? b.sent_at) ?? ""));
  const going = list.filter((r) => ["question", "approved", "received"].includes(r.status)).sort((a, b) => a.programme_on.localeCompare(b.programme_on));
  const done = list.filter((r) => ["declined", "closed"].includes(r.status)).slice(0, 100);
  const columns = [{ label: "Amount, USD" }];
  const rows = (items: typeof list, label: string) => (
    <DataList label={label} metrics={columns}>
      {items.map((r) => <DataRow key={r.id} id={r.id} href={`/officer/funding/${r.id}`} title={r.title} meta={[short(r.committees?.name), `programme ${shortDate(r.programme_on)}`, r.status === "received" ? `report due ${shortDate(reportDue(r))}` : r.needed_by && r.status === "sent" ? `answer by ${shortDate(r.needed_by)}` : null]} columns={columns} metrics={[{ value: amount(r.approved ?? r.asked), sub: r.approved !== null && r.approved < r.asked ? `of ${amount(r.asked)}` : undefined }]} status={<StatusChip {...(reportIsLate(r) ? { label: "Report late", tone: "neg" as const } : officerStatus(r.status))} />} />)}
    </DataList>
  );
  return (
    <>
      <PageHeader title="Funding" description="Committees' budgets, the money there is to give, and what it was spent on." />
      <TwoColumn
        sideFirstOnMobile
        main={
          <>
            <Section id="waiting" title="Waiting for you" description={waiting.length ? `${plural(waiting.length, "request")}, oldest first` : undefined}>
              {waiting.length ? rows(waiting, "Waiting for an officer") : <EmptyState icon={<HandCoins />} title="Nobody is waiting">New budgets and reports appear here, and you are told about each one.</EmptyState>}
            </Section>
            {going.length ? <Section id="going" title="Under way">{rows(going, "Under way")}</Section> : null}
            {done.length ? <Section id="done" title="Finished">{rows(done, "Finished")}</Section> : null}
          </>
        }
        side={
          <Section id="funds" title="Funds to give" actions={<Segmented label="Half of the year" items={[now, nextHalf(now)].map((h) => ({ href: h === now ? "/officer/funding" : `/officer/funding?half=${h}`, label: h.endsWith("S1") ? `Jan to Jun ${h.slice(0, 4)}` : `Jul to Dec ${h.slice(0, 4)}`, current: h === half }))} />}>
            {pot ? (
              <MetricGroup className="@3xl:grid @3xl:grid-cols-2">
                <Metric label="Left to give" value={amount(Number(pot.amount) - given)} unit={CURRENCY} className="col-span-2" size="lg" />
                <Metric label="Available" value={amount(Number(pot.amount))} size="sm" />
                <Metric label="Approved" value={amount(given)} size="sm" context={asking ? `${amount(asking)} more asked for` : undefined} />
              </MetricGroup>
            ) : <EmptyState title={`No funds set for ${halfLabel(half)}`}>Set them before you approve a budget. Programmes count in the half of the year they take place.</EmptyState>}
            {live ? (
            <ActionForm action={setFundingPot} key={`${half}-${pot?.amount ?? ""}`} className="grid gap-3 border-t border-line pt-4">
              <input type="hidden" name="half" value={half} />
              <Field id="amount" label={`Funds for ${halfLabel(half)}, USD`} hint="Only SC Officers see this.">
                <div className="flex gap-2"><Input id="amount" name="amount" inputMode="decimal" autoComplete="off" required defaultValue={pot ? Number(pot.amount) : undefined} /><WButton type="submit" variant="secondary" className="h-10">{pot ? "Change" : "Set"}</WButton></div>
              </Field>
            </ActionForm>
            ) : <p className="border-t border-line pt-4 text-[0.875rem] text-ink-2">Practice budgets can be decided without setting the live funds.</p>}
          </Section>
        }
      />
    </>
  );
}
