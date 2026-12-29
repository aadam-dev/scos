import { FileText, ReceiptText } from "lucide-react";
import type { ReactNode } from "react";
import { Conversation } from "@/components/requests/conversation";
import { Metric, Section, Timeline, TwoColumn, type TimelineStep } from "@/components/workspace";
import { longDate, plural, shortDate } from "@/lib/dates";
import { FUNDING_STATUS, reportDue, type FundingRequest } from "@/lib/funding";
import type { FundingRecordData } from "@/lib/funding-data";
import { amount, CURRENCY } from "@/lib/money";
import { cn } from "@/lib/utils";

function steps(r: FundingRequest): TimelineStep[] {
  if (r.status === "withdrawn") return [{ label: "Sent", date: r.sent_at ? shortDate(r.sent_at) : undefined }, { label: "Taken back", current: true }];
  const at = { draft: 0, sent: 1, question: 1, declined: 2, approved: 2, received: 3, reported: 4, closed: 5, withdrawn: 0 }[r.status];
  const list: TimelineStep[] = [
    { label: "Draft", date: shortDate(r.created_at) },
    { label: "Sent to the officers", date: r.sent_at ? shortDate(r.sent_at) : undefined, detail: r.status === "question" ? "They have asked a question" : undefined },
    { label: r.status === "declined" ? "Declined" : "Approved", date: r.decided_at ? shortDate(r.decided_at) : undefined, tone: r.status === "declined" ? "neg" : undefined },
  ];
  if (r.status !== "declined")
    list.push(
      { label: "Money received", date: r.received_on ? shortDate(r.received_on) : undefined },
      { label: "Report sent", date: r.reported_at ? shortDate(r.reported_at) : undefined, detail: r.reported_at ? undefined : `Due ${shortDate(reportDue(r))}` },
      { label: "Finished", date: r.closed_at ? shortDate(r.closed_at) : undefined },
    );
  return list.map((s, i) => ({ ...s, current: i === at, tone: s.tone ?? (i === at ? "brand" : i < at ? "pos" : undefined) }));
}

/** One funding request, the same for the committee and the officers. `next` is what this reader can do now. */
export function FundingRecord({ data, officer, me, next, side, addFile }: { data: FundingRecordData; officer: boolean; me: string; next: ReactNode; side?: ReactNode; addFile?: ReactNode }) {
  const { request: r, lines, messages, files, spending } = data;
  const decided = r.approved !== null;
  const spentOn = (id: string) => spending.filter((s) => s.funding_line_id === id).reduce((n, s) => n + s.amount, 0);
  const spent = spending.reduce((n, s) => n + s.amount, 0);
  const showSpent = ["received", "reported", "closed"].includes(r.status) || spent > 0;
  const total = lines.reduce((n, l) => n + l.usd, 0);
  const noReceipt = spending.filter((s) => !s.receipt).length;
  const cell = "num py-2.5 pl-3 text-right align-top";
  return (
    <TwoColumn
      main={
        <>
          {next}
          {messages.length ? <Section id="conversation" title="Conversation"><Conversation messages={messages} officer={officer} me={me} /></Section> : null}
          <Section id="budget" title="Budget" description={r.price_currency === CURRENCY ? "In US dollars" : `In US dollars. Prices were in ${r.price_currency}, at ${Number(r.rate).toLocaleString("en-GB", { maximumFractionDigits: 6 })} to the dollar on ${shortDate(r.rate_on)}.`}>
            <div className="-mx-1 overflow-x-auto px-1">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line text-xs text-ink-3"><th scope="col" className="pb-2 text-left font-normal">Item</th><th scope="col" className="pb-2 pl-3 text-right font-normal">Asked</th>{decided ? <th scope="col" className="pb-2 pl-3 text-right font-normal">Approved</th> : null}{showSpent ? <th scope="col" className="pb-2 pl-3 text-right font-normal">Spent</th> : null}</tr></thead>
                <tbody className="divide-y divide-line">
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <th scope="row" className="py-2.5 text-left font-normal"><span className="block break-words text-ink">{l.item}</span><span className="num block text-xs text-ink-3">{`${l.quantity.toLocaleString("en-GB")} × ${r.price_currency} ${amount(l.unit_cost)}`}</span></th>
                      <td className={cn(cell, "text-ink-2")}>{amount(l.usd)}</td>
                      {decided ? <td className={cn(cell, (l.approved ?? 0) < l.usd ? "text-warn" : "text-ink")}>{amount(l.approved ?? 0)}</td> : null}
                      {showSpent ? <td className={cn(cell, spentOn(l.id) > (l.approved ?? 0) ? "text-neg" : "text-ink")}>{amount(spentOn(l.id))}</td> : null}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-line-strong font-medium text-ink">
                  <tr><th scope="row" className="py-2.5 text-left font-medium">Whole budget</th><td className={cell}>{amount(total)}</td>{decided ? <td className={cell}>{amount(lines.reduce((n, l) => n + (l.approved ?? 0), 0))}</td> : null}{showSpent ? <td className={cell}>{amount(spent)}</td> : null}</tr>
                  {r.own_share ? <tr className="font-normal text-ink-2"><th scope="row" className="pb-2.5 text-left font-normal">Paid by the committee itself</th><td className={cn(cell, "pt-0")}>−{amount(r.own_share)}</td>{decided ? <td className={cn(cell, "pt-0")}>−{amount(r.own_share)}</td> : null}{showSpent ? <td /> : null}</tr> : null}
                </tfoot>
              </table>
            </div>
            {spending.length ? <p className="flex items-center gap-1.5 text-[0.8125rem] text-ink-3"><ReceiptText className="size-4" aria-hidden />{`${plural(spending.length, "ledger entry", "ledger entries")}, ${noReceipt ? `${noReceipt} without a receipt` : "each with its receipt"}`}</p> : null}
            {spending.length ? (
              <ul aria-label="Spending" className="divide-y divide-line">
                {spending.map((s) => (
                  <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0"><span className="block break-words text-ink">{s.note || lines.find((l) => l.id === s.funding_line_id)?.item || "Expense"}</span><span className="text-xs text-ink-3">{shortDate(s.created_at)}</span></span>
                    <span className="num text-ink">{amount(s.amount)}</span>
                    {s.receiptId ? <a href={`/api/documents/${s.receiptId}`} target="_blank" aria-label={`Receipt for ${s.note || "this expense"}`} className="text-[0.8125rem] text-ink-2 underline underline-offset-2 hover:text-ink">Receipt</a> : <span className="text-[0.8125rem] text-ink-3">{s.receipt ? "On file" : "No receipt"}</span>}
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
          <Section id="programme" title="The programme">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
              {[["Day", longDate(r.programme_on)], ["Place", r.place], ["Who it is for", r.audience], ["What it should achieve", r.goal], ...(r.needed_by ? [["Answer needed by", longDate(r.needed_by)]] : [])].map(([k, v]) => <div key={k} className="contents"><dt className="text-ink-3">{k}</dt><dd className="break-words whitespace-pre-wrap text-ink">{v}</dd></div>)}
            </dl>
          </Section>
          {r.report ? (
            <Section id="report" title="Report" description={[r.reported_at ? `Sent ${shortDate(r.reported_at)}` : null, r.report_people !== null ? `${r.report_people.toLocaleString("en-GB")} people came` : null].filter(Boolean).join(" · ")}>
              <p className="max-w-[72ch] text-[0.9375rem] whitespace-pre-wrap text-ink-2">{r.report}</p>
            </Section>
          ) : null}
        </>
      }
      side={
        <>
          <Section id="stage" title="Where it stands">
            <Metric label={decided ? "Approved" : "Asked for"} value={amount(r.approved ?? r.asked)} unit={CURRENCY} context={decided && r.approved! < r.asked ? `Asked for ${amount(r.asked)}` : FUNDING_STATUS[r.status].label} />
            {r.received_amount !== null && r.received_amount < (r.approved ?? 0) ? <p className="text-[0.8125rem] text-warn">{`${CURRENCY} ${amount(r.received_amount)} of it arrived.`}</p> : null}
            {r.returned ? <p className="text-[0.8125rem] text-ink-2">{`${CURRENCY} ${amount(r.returned)} went back to the fund.`}</p> : null}
            <Timeline label="Stages of this request" steps={steps(r)} orientation="vertical" />
          </Section>
          {side}
          {files.length || addFile ? (
            <Section id="files" title="Quotes and files">
              {files.length ? <ul className="divide-y divide-line">{files.map((f) => <li key={f.id}><a href={`/api/documents/${f.id}`} target="_blank" className="flex min-h-11 items-center gap-2.5 text-sm text-ink hover:text-brand"><FileText className="size-4 shrink-0 text-ink-3" aria-hidden /><span className="min-w-0 truncate">{f.name}</span></a></li>)}</ul> : <p className="text-[0.8125rem] text-ink-3">A quote helps the officers decide.</p>}
              {addFile}
            </Section>
          ) : null}
        </>
      }
    />
  );
}
