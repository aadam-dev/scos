import { HandCoins, Plus } from "lucide-react";
import { ButtonLink, DataList, DataRow, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { amount } from "@/lib/money";
import { FUNDING_STATUS, reportDue, reportIsLate } from "@/lib/funding";
import { fundingList } from "@/lib/funding-data";
import { requireFinanceProfile } from "@/lib/profile";

export const metadata = { title: "Funding | SCOS" };

export default async function FundingPage() {
  const profile = await requireFinanceProfile();
  const list = await fundingList(profile.committee_id!);
  const late = list.filter((r) => reportIsLate(r));
  const open = list.filter((r) => !["declined", "withdrawn", "closed"].includes(r.status));
  const past = list.filter((r) => !open.includes(r));
  const columns = [{ label: "Amount, USD" }];
  const rows = (items: typeof list, label: string) => (
    <DataList label={label} metrics={columns}>
      {items.map((r) => (
        <DataRow key={r.id} id={r.id} href={`/funding/${r.id}`} title={r.title} meta={[shortDate(r.programme_on), r.place, r.status === "received" ? `report due ${shortDate(reportDue(r))}` : null]} columns={columns} metrics={[{ value: amount(r.approved ?? r.asked), sub: r.approved !== null && r.approved < r.asked ? `of ${amount(r.asked)}` : undefined }]} status={reportIsLate(r) ? <StatusChip label="Report late" tone="neg" /> : <StatusChip {...FUNDING_STATUS[r.status]} />} />
      ))}
    </DataList>
  );
  return (
    <>
      <PageHeader title="Funding" description="Ask IOU to pay for a programme. Draw up the budget, and the SC Officers approve it, reduce it or decline it." actions={<ButtonLink href="/funding/new"><Plus aria-hidden /> New budget</ButtonLink>} />
      {late.length ? <p role="note" className="mt-4 rounded-card border border-warn/30 bg-warn-tint px-4 py-3 text-[0.875rem] text-ink">{`${plural(late.length, "report is", "reports are")} late. The officers see this when you ask again.`}</p> : null}
      <Section id="open" title="Open requests">
        {open.length ? rows(open, "Open funding requests") : <EmptyState icon={<HandCoins />} title="Nothing open">Start a budget before you spend anything. IOU approves money first.</EmptyState>}
      </Section>
      {past.length ? <Section id="past" title="Earlier requests">{rows(past, "Earlier funding requests")}</Section> : null}
    </>
  );
}
