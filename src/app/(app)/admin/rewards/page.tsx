import { Check, Circle, Gift } from "lucide-react";
import { confirmRewardItem } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState, PageHeader, Section, WButton } from "@/components/workspace";
import { plural } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";
import { CHAIR_ITEMS, checklist, type Stage } from "@/lib/rewards";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Member rewards | SCOS" };

export default async function AdminRewardsPage() {
  const profile = await requireAdminProfile();
  const db = await createClient();
  const { data, error } = await db.from("profiles").select("id, full_name").eq("committee_id", profile.committee_id).eq("membership_status", "active").neq("platform_role", "officer").order("full_name");
  if (error) throw new Error("The members could not be read.");
  const people = await Promise.all(
    (data as { id: string; full_name: string }[]).map(async (p) => {
      const { data: stages } = await db.rpc("reward_progress", { p_profile: p.id });
      const list = (stages ?? []) as unknown as Stage[];
      return { ...p, stage: list.find((s) => s.stage === 2 && s.facts.started) ?? list[0] };
    }),
  );
  return (
    <>
      <PageHeader title="Member rewards" description="SCOS counts meetings and hours. Tap to confirm the three things only people can judge, and tap again to take it back." />
      <Section id="members" title="Your members" description={plural(people.length, "active member")}>
        {people.length ? (
          <ul className="divide-y divide-line">
            {people.map(({ id, full_name, stage }) => {
              if (!stage) return null;
              const list = checklist(stage);
              return (
                <li key={id} className="grid gap-2.5 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-medium text-ink">{full_name}{id === profile.id ? " (you)" : ""}</span><span className="num text-[0.8125rem] text-ink-3">{stage.stage === 1 ? "First six months" : "Months seven to twelve"} · {list.filter((c) => c.done).length} of {list.length} done</span></div>
                  {id === profile.id ? <p className="text-[0.8125rem] text-ink-3">Your chair, secretary or an SC Officer confirms yours.</p> : (
                    <div className="flex flex-wrap gap-2">
                      {CHAIR_ITEMS.map((c) => {
                        const yes = stage.items[c.key] === true;
                        return (
                          <ActionForm key={c.key} action={confirmRewardItem}>
                            <input type="hidden" name="profileId" value={id} /><input type="hidden" name="stage" value={stage.stage} /><input type="hidden" name="item" value={c.key} /><input type="hidden" name="yes" value={yes ? "no" : "yes"} />
                            <WButton type="submit" size="sm" variant="secondary" className={yes ? "border-transparent bg-brand-soft text-brand-strong hover:bg-brand-soft" : undefined} aria-pressed={yes} aria-label={`${c.label}: ${full_name}`}>{yes ? <Check aria-hidden /> : <Circle aria-hidden className="text-ink-3" />}{c.label}</WButton>
                          </ActionForm>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState icon={<Gift />} title="No active members yet" />}
      </Section>
    </>
  );
}
