import { notFound } from "next/navigation";
import { BudgetEditor } from "@/components/funding/budget-editor";
import { PageHeader } from "@/components/workspace";
import { fundingRecord } from "@/lib/funding-data";
import { CURRENCY } from "@/lib/money";
import { requireFinanceProfile } from "@/lib/profile";
import { committeeRates } from "@/lib/rates";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New budget | SCOS" };

export default async function NewBudgetPage({ searchParams }: PageProps<"/funding/new">) {
  const [profile, { from }] = await Promise.all([requireFinanceProfile(), searchParams]);
  const old = typeof from === "string" ? await fundingRecord(from) : null;
  if (old && old.request.committee_id !== profile.committee_id) notFound();
  const r = old?.request;
  const rates = await committeeRates(await createClient(), profile.committee_id);
  return (
    <>
      <PageHeader back={{ href: "/funding", label: "Funding" }} title="New budget" description="Say what you are planning and what each part costs." />
      <BudgetEditor rates={rates} today={new Date().toISOString().slice(0, 10)} start={{
          id: null, seen: null, programme_on: "", needed_by: "",
          title: r?.title ?? "", place: r?.place ?? "", audience: r?.audience ?? "", goal: r?.goal ?? "",
          price_currency: r?.price_currency ?? CURRENCY, rate: String(rates.find((x) => x.currency === r?.price_currency)?.per_usd ?? r?.rate ?? ""), own_share: r?.own_share ? String(r.own_share) : "",
          lines: old?.lines.map((l) => ({ item: l.item, quantity: String(l.quantity), cost: String(l.unit_cost) })) ?? [],
        }}
      />
    </>
  );
}
