import { Gift } from "lucide-react";
import { moveReward } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { EmptyState, Metric, MetricGroup, PageHeader, Section, Segmented, StatusChip, WButton } from "@/components/workspace";
import { plural, shortDate } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";
import { CLAIM_STATUS, rewardTitle, type ClaimStatus } from "@/lib/rewards";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Rewards - Officer console" };
interface Claim { id: string; profile_id: string | null; person_name: string; reward: string; status: ClaimStatus; note: string | null; claimed_at: string; committees: { name: string } | null }
const SHOW = [{ key: "waiting", label: "To confirm", status: ["claimed"] }, { key: "sending", label: "With IOU", status: ["confirmed", "sent"] }, { key: "done", label: "Finished", status: ["given", "declined"] }] as const;

function Move({ claim, to, label, variant }: { claim: Claim; to: string; label: string; variant?: "secondary" }) {
  return <ActionForm action={moveReward}><input type="hidden" name="claimId" value={claim.id} /><input type="hidden" name="to" value={to} /><WButton type="submit" size="sm" variant={variant} aria-label={`${label}: ${claim.person_name}, ${rewardTitle(claim.reward)}`}>{label}</WButton></ActionForm>;
}

export default async function OfficerRewardsPage({ searchParams }: PageProps<"/officer/rewards">) {
  const [officer, params] = await Promise.all([requireOfficerProfile(), searchParams]);
  const show = SHOW.find((s) => s.key === params.show) ?? SHOW[0];
  const db = await createClient();
  const [claims, places] = await Promise.all([
    db.from("reward_claims").select("id, profile_id, person_name, reward, status, note, claimed_at, committees(name)").in("status", [...show.status]).order("claimed_at", { ascending: show.key !== "done" }).limit(300),
    db.rpc("reward_places"),
  ]);
  if (claims.error || places.error) throw new Error("The rewards could not be read.");
  const list = claims.data as unknown as Claim[];
  const left = places.data as { semester_or_course: number; darussalam: number };
  const isOfficer = officer.platform_role === "officer";
  return (
    <>
      <PageHeader title="Member rewards" description="SCOS checks each person against IOU's list before they can ask. You confirm, then record when it went to IOU and when it was given." />
      <Section id="places" title="Places left this half-year">
        <MetricGroup>
          <Metric label="25% off or $50 course" value={left.semester_or_course} context="of 50" />
          <Metric label="Darussalam access" value={left.darussalam} context="of 150" />
        </MetricGroup>
      </Section>
      <Section id="claims" title={show.label} description={plural(list.length, "reward")} actions={<Segmented label="Show" items={SHOW.map((s) => ({ href: s.key === "waiting" ? "/officer/rewards" : `/officer/rewards?show=${s.key}`, label: s.label, current: s === show }))} />}>
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3.5 first:pt-0 last:pb-0">
                <span className="grid min-w-0 flex-1 basis-56"><span className="font-medium text-ink">{c.person_name}</span><span className="text-[0.8125rem] text-ink-3">{[rewardTitle(c.reward), c.committees?.name, `asked ${shortDate(c.claimed_at)}`].filter(Boolean).join(" · ")}</span>{c.note ? <span className="text-[0.8125rem] text-ink-2">{c.note}</span> : null}</span>
                <StatusChip label={c.status === "claimed" ? "To confirm" : CLAIM_STATUS[c.status].label} tone={CLAIM_STATUS[c.status].tone} />
                {!isOfficer ? null : c.profile_id === officer.id ? <span className="text-[0.75rem] text-ink-3">Yours, so another officer handles it</span> : (
                  <span className="flex flex-wrap items-start gap-2">
                    {c.status === "claimed" ? (
                      <>
                        <Move claim={c} to="confirmed" label="Confirm" />
                        <details><summary className="inline-flex h-8 cursor-pointer items-center px-2 text-[0.8125rem] text-ink-2 hover:text-ink">Decline</summary>
                          <ActionForm action={moveReward} className="mt-2 flex flex-wrap gap-2"><input type="hidden" name="claimId" value={c.id} /><input type="hidden" name="to" value="declined" /><Input name="note" required maxLength={500} placeholder="Why" aria-label={`Why ${c.person_name}'s reward is declined`} className="w-56" /><WButton type="submit" size="sm" variant="secondary" className="h-10">Decline</WButton></ActionForm>
                        </details>
                      </>
                    ) : c.status === "confirmed" ? <Move claim={c} to="sent" label="Mark as sent to IOU" variant="secondary" /> : c.status === "sent" ? <Move claim={c} to="given" label="Mark as given" variant="secondary" /> : null}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<Gift />} title="Nothing here">{show.key === "waiting" ? "Rewards appear here when members ask for them." : "Rewards move here as you deal with them."}</EmptyState>}
      </Section>
    </>
  );
}
