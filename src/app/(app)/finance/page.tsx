import { addFinanceEntry } from "@/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { safeRows } from "@/lib/ops";
import { requireFinanceProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { FinanceEntry } from "@/lib/types";

export const metadata = { title: "Finance ledger - SCOS" };

function money(currency: string, value: number) {
  return `${currency} ${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function FinancePage() {
  const profile = await requireFinanceProfile();
  const supabase = await createClient();

  const entries = await safeRows<FinanceEntry>(() =>
    supabase
      .from("finance_entries")
      .select("*")
      .eq("committee_id", profile.committee_id)
      .order("created_at", { ascending: false })
      .limit(200),
  );

  // Totals are per currency so mixed-currency ledgers never get summed together.
  const currencies = [...new Set(entries.map((e) => e.currency))];
  const totals = currencies.map((currency) => {
    const rows = entries.filter((e) => e.currency === currency);
    const sum = (type: "in" | "out") =>
      rows.filter((e) => e.entry_type === type).reduce((acc, e) => acc + Number(e.amount), 0);
    return { currency, income: sum("in"), spent: sum("out") };
  });

  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="heading-3 text-ink-900">Treasurer ledger</h1>
        <p className="body-small mt-1 text-ink-600">
          Record money in and out for Awareness Month and other campaigns. Officers can read every
          committee&apos;s ledger.
        </p>
      </div>

      {totals.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {totals.map((t) => (
            <div key={t.currency} className="workspace-card col-span-full grid gap-4 p-4 sm:grid-cols-3">
              <div>
                <p className="text-sm text-ink-600">In</p>
                <p className="tabular mt-1 text-2xl">{money(t.currency, t.income)}</p>
              </div>
              <div>
                <p className="text-sm text-ink-600">Out</p>
                <p className="tabular mt-1 text-2xl">{money(t.currency, t.spent)}</p>
              </div>
              <div>
                <p className="text-sm text-ink-600">Balance</p>
                <p className="tabular mt-1 text-2xl">{money(t.currency, t.income - t.spent)}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <section className="workspace-card max-w-xl p-5">
        <h2 className="text-base font-semibold text-ink-900">Add an entry</h2>
        <ActionForm action={addFinanceEntry} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="campaign">Campaign / purpose</Label>
            <Input id="campaign" name="campaign" defaultValue="Awareness Month" required />
          </div>
          <div>
            <Label htmlFor="entryType">Type</Label>
            <Select id="entryType" name="entryType" defaultValue="in">
              <option value="in">Money in</option>
              <option value="out">Money out</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="amount">Amount</Label>
            <Input id="amount" name="amount" type="number" step="0.01" min="0.01" required />
          </div>
          <div>
            <Label htmlFor="currency">Currency</Label>
            <Input id="currency" name="currency" maxLength={3} defaultValue="GHS" required />
          </div>
          <div>
            <Label htmlFor="note">Note</Label>
            <Input id="note" name="note" />
          </div>
          <div className="sm:col-span-2">
            <FormSubmitButton pendingLabel="Posting...">Post entry</FormSubmitButton>
          </div>
        </ActionForm>
      </section>

      {entries.length === 0 ? (
        <EmptyState
          title="No ledger entries"
          description="Entries you post appear here. If posting fails, the platform migration may not be applied yet."
        />
      ) : (
        <div className="workspace-card divide-y divide-[color:var(--line,#e5e7eb)]">
          {entries.map((entry) => (
            <div key={entry.id} className="flex justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-medium text-ink-900">{entry.campaign ?? "Uncategorised"}</p>
                <p className="text-ink-600">
                  {entry.note || (entry.entry_type === "in" ? "Income" : "Expense")} ·{" "}
                  {new Date(entry.created_at).toLocaleDateString("en-GB")}
                </p>
              </div>
              <p className="tabular">
                {entry.entry_type === "out" ? "−" : "+"}
                {money(entry.currency, Number(entry.amount))}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
