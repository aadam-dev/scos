import { Field } from "@/components/ui/field";
import { EntryKind } from "@/components/money/entry-kind";
import { CURRENCY } from "@/lib/money";
import { committeeRates } from "@/lib/rates";
import { MoneyFields } from "@/components/money/money-fields";
import { ReceiptText } from "lucide-react";
import { addFinanceEntry, addReceipt } from "@/actions/finance";
import { HistoryButton } from "@/components/audit/history-button";
import { RemoveEntry } from "@/components/finance/remove-entry";
import { ActionForm } from "@/components/ui/action-form";
import { AttachFile } from "@/components/ui/attach-file";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { buttonClass } from "@/components/workspace/button";
import { ColumnChart, DataList, DataRow, EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, TwoColumn } from "@/components/workspace";
import { monthName, plural, shortDate } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { requireFinanceProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { FinanceEntry } from "@/lib/types";

export const metadata = { title: "Ledger | SCOS" };

const AMOUNT = [{ name: "amount", label: "Amount", required: true }];
const amount = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  const profile = await requireFinanceProfile();
  const [supabase, params] = await Promise.all([createClient(), searchParams]);
  const entries = await safeRows<FinanceEntry>(() => supabase.from("finance_entries").select("*").eq("committee_id", profile.committee_id).order("created_at", { ascending: false }).limit(500));
  const receipts = entries.length
    ? await safeRows<{ id: string; entity_id: string }>(() => supabase.from("documents").select("id, entity_id").eq("entity_type", "finance_entry").is("deleted_at", null).in("entity_id", entries.map((e) => e.id)))
    : [];
  const [rates, budgets] = await Promise.all([
    committeeRates(supabase, profile.committee_id),
    safeRows<{ id: string; title: string; funding_lines: { id: string; item: string; sort: number; approved: number | null }[] }>(() =>
      supabase.from("funding_requests").select("id, title, funding_lines(id, item, sort, approved)").eq("committee_id", profile.committee_id).in("status", ["approved", "received"]).order("programme_on"),
    ),
  ]);
  const receiptOf = new Map(receipts.map((r) => [r.entity_id, r.id]));
  const missing = (e: FinanceEntry) => e.entry_type === "out" && !(e.funding_id && !e.funding_line_id) && !e.receipt_path && !receiptOf.has(e.id);

  // Totals are per currency, so a mixed ledger is never added together.
  const currencies = [...new Set(entries.map((e) => e.currency))];
  const main = currencies.includes(CURRENCY) ? CURRENCY : (currencies[0] ?? CURRENCY);
  const sum = (list: FinanceEntry[], type: "in" | "out") => list.filter((e) => e.entry_type === type).reduce((n, e) => n + Number(e.amount), 0);
  const months = [...new Set(entries.filter((e) => e.currency === main).map((e) => e.created_at.slice(0, 7)))].sort().slice(-6);
  const withoutReceipt = entries.filter(missing);
  // Money from and back to IOU stays with its request, and so does spending once its report is sent.
  const open = (e: FinanceEntry) => !e.funding_id || (Boolean(e.funding_line_id) && budgets.some((b) => b.id === e.funding_id));
  const only = params.show === "missing";
  const list = only ? withoutReceipt : entries;

  return (
    <>
      <PageHeader title="Ledger" description="Money in and out of the committee, with a receipt for every expense. The treasurer, chair and secretary add to it; officers can read it." actions={<a href="#add-entry" className={buttonClass("secondary", "sm", "lg:hidden")}>Add an entry</a>} />

      <TwoColumn
        main={
          <>
            {entries.length ? (
              <Section id="balance" title="Where we stand">
                {currencies.map((currency) => {
                  const rows = entries.filter((e) => e.currency === currency);
                  const [income, spent] = [sum(rows, "in"), sum(rows, "out")];
                  return (
                    <MetricGroup key={currency}>
                      <Metric label="Balance" value={amount(income - spent)} unit={currency} size={currency === main ? "lg" : "md"} className="col-span-2" />
                      <Metric label="Money in" value={amount(income)} />
                      <Metric label="Money out" value={amount(spent)} />
                    </MetricGroup>
                  );
                })}
                {months.length > 1 ? (
                  <ColumnChart
                    caption={`Money in and out each month, in ${main}`}
                    groups={months.map((m) => {
                      const rows = entries.filter((e) => e.currency === main && e.created_at.startsWith(m));
                      return { label: monthName(`${m}-01`), values: { in: sum(rows, "in"), out: sum(rows, "out") } };
                    })}
                    series={[
                      { key: "in", label: "In", color: "var(--chart-1)" },
                      { key: "out", label: "Out", color: "var(--chart-2)" },
                    ]}
                  />
                ) : null}
              </Section>
            ) : null}
            <Section
              id="entries"
              title="Entries"
              description={plural(list.length, "entry", "entries")}
              actions={
                <Segmented
                  label="Show"
                  items={[
                    { href: "/finance", label: "All", current: !only },
                    { href: "/finance?show=missing", label: `Receipt missing${withoutReceipt.length ? ` (${withoutReceipt.length})` : ""}`, current: only },
                  ]}
                />
              }
            >
              {list.length ? (
                <DataList label="Ledger entries" metrics={[{ label: "Amount" }]}>
                  {list.map((e) => (
                    <DataRow
                      key={e.id}
                      title={e.note || (e.entry_type === "in" ? "Income" : "Expense")}
                      meta={[e.campaign, shortDate(e.created_at)]}
                      columns={[{ label: "Amount" }]}
                      metrics={[{ value: `${e.entry_type === "out" ? "−" : "+"}${amount(Number(e.amount))}`, sub: e.local_amount ? `${e.local_currency} ${amount(Number(e.local_amount))}` : e.currency }]}
                      trailing={
                        <>
                        {missing(e) ? (
                          <AttachFile action={addReceipt} name="entryId" value={e.id} label="Add receipt" describe={`for ${e.note ?? e.campaign ?? "this expense"}`} />
                        ) : receiptOf.has(e.id) ? (
                          <a href={`/api/documents/${receiptOf.get(e.id)}`} target="_blank" className="inline-flex items-center gap-1.5 text-[0.8125rem] text-ink-2 hover:text-ink">
                            <ReceiptText className="size-4" aria-hidden /> Receipt
                          </a>
                        ) : null}
                        {open(e) ? <RemoveEntry id={e.id} title={e.note || (e.entry_type === "in" ? "Income" : "Expense")} amount={`${e.currency} ${amount(Number(e.amount))}`} /> : null}
                        <HistoryButton id={e.id} title={e.note || (e.entry_type === "in" ? "Income" : "Expense")} />
                        </>
                      }
                    />
                  ))}
                </DataList>
              ) : (
                <EmptyState icon={<ReceiptText />} title={only ? "Every expense has its receipt" : "Nothing in the ledger yet"}>
                  {only ? "Nothing to add." : "Post the first entry with the form. Totals and a chart appear as you go."}
                </EmptyState>
              )}
            </Section>
          </>
        }
        side={
          <Section id="add-entry" title="Add an entry">
            <ActionForm action={addFinanceEntry} className="grid gap-4">
              <EntryKind>
                {budgets.length ? (
                  <Field id="fundingLine" label="Paid from IOU funding?" hint="Pick the budget line, so it shows in your report to the officers.">
                    <Select id="fundingLine" name="fundingLine" defaultValue={typeof params.line === "string" ? params.line : ""}>
                      <option value="">No, from our own money</option>
                      {budgets.map((b) => (
                        <optgroup key={b.id} label={b.title}>
                          {[...b.funding_lines].sort((x, y) => x.sort - y.sort).map((l) => <option key={l.id} value={l.id}>{l.item}</option>)}
                        </optgroup>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </EntryKind>
              <MoneyFields rates={rates} fields={AMOUNT} />
              <Field id="on" label="Day it was paid"><Input id="on" name="on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
              <div className="grid gap-1.5">
                <Label htmlFor="note">What was it?</Label>
                <Input id="note" name="note" placeholder="Poster printing" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="campaign">For which project</Label>
                <Input id="campaign" name="campaign" list="campaigns" placeholder="Awareness Month" defaultValue={budgets.find((b) => b.funding_lines.some((l) => l.id === params.line))?.title} required />
                <datalist id="campaigns">
                  {[...new Set(entries.map((e) => e.campaign).filter(Boolean))].map((c) => (
                    <option key={c} value={c ?? ""} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="receipt">Receipt</Label>
                <Input id="receipt" name="receipt" type="file" accept="image/*,application/pdf" />
                <p className="text-xs text-ink-3">A photo or PDF. You can add it later.</p>
              </div>
              <FormSubmitButton pendingLabel="Adding..." className="justify-self-start">
                Add to the ledger
              </FormSubmitButton>
            </ActionForm>
          </Section>
        }
      />
    </>
  );
}
