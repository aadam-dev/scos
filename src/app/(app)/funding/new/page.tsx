import { BudgetEditor } from "@/components/funding/budget-editor";
import { PageHeader } from "@/components/workspace";
import { CURRENCY } from "@/lib/money";
import { requireFinanceProfile } from "@/lib/profile";
import { committeeRates } from "@/lib/rates";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "New budget | SCOS" };

export default async function NewBudgetPage() {
  const profile = await requireFinanceProfile();
  const rates = await committeeRates(await createClient(), profile.committee_id);
  return (
    <>
      <PageHeader back={{ href: "/funding", label: "Funding" }} title="New budget" description="Say what you are planning and what each part costs." />
      <BudgetEditor rates={rates} today={new Date().toISOString().slice(0, 10)} start={{ id: null, title: "", programme_on: "", place: "", audience: "", goal: "", needed_by: "", price_currency: CURRENCY, rate: "", own_share: "", lines: [] }} />
    </>
  );
}
