import { redirect } from "next/navigation";
import { BudgetEditor } from "@/components/funding/budget-editor";
import { PageHeader } from "@/components/workspace";
import { fundingRecord } from "@/lib/funding-data";
import { requireFinanceProfile } from "@/lib/profile";
import { committeeRates } from "@/lib/rates";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Change the budget | SCOS" };

export default async function EditBudgetPage({ params }: PageProps<"/funding/[id]/edit">) {
  const [profile, { id }] = await Promise.all([requireFinanceProfile(), params]);
  const { request: r, lines } = await fundingRecord(id);
  if (r.committee_id !== profile.committee_id || !["draft", "question"].includes(r.status)) redirect(`/funding/${id}`);
  const rates = await committeeRates(await createClient(), profile.committee_id);
  return (
    <>
      <PageHeader back={{ href: `/funding/${id}`, label: r.title }} title="Change the budget" />
      <BudgetEditor
        rates={rates}
        today={new Date().toISOString().slice(0, 10)}
        start={{ id, seen: r.updated_at, title: r.title, programme_on: r.programme_on, place: r.place, audience: r.audience, goal: r.goal, needed_by: r.needed_by ?? "", price_currency: r.price_currency, rate: String(r.rate), own_share: r.own_share ? String(r.own_share) : "", lines: lines.map((l) => ({ item: l.item, quantity: String(l.quantity), cost: String(l.unit_cost) })) }}
      />
    </>
  );
}
