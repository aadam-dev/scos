import { Check, Circle } from "lucide-react";
import { claimReward } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Section, StatusChip, WButton } from "@/components/workspace";
import { longDate } from "@/lib/dates";
import { canClaim, checklist, CLAIM_STATUS, REWARDS, type ClaimStatus, type RewardKey, type Stage } from "@/lib/rewards";
import { cn } from "@/lib/utils";

export interface Claim { id: string; reward: RewardKey; status: ClaimStatus; note: string | null }

/** One stage: what is asked, where the member stands, and what they can ask for. */
export function StageCard({ stage, claims, places }: { stage: Stage; claims: Claim[]; places: Record<string, number> }) {
  const list = checklist(stage);
  const done = list.filter((c) => c.done).length;
  const { facts } = stage;
  const taken = claims.some((c) => c.status !== "declined" && (c.reward === "semester_25" || c.reward === "ilm_50"));
  return (
    <Section id={`stage-${stage.stage}`} title={stage.stage === 1 ? "Your first six months" : "Months seven to twelve"} description={`${longDate(facts.from)} to ${longDate(new Date(new Date(facts.to).getTime() - 86_400_000))}`} actions={facts.started ? <span className="num text-[0.8125rem] text-ink-3">{done} of {list.length} done</span> : <StatusChip label="Not started yet" />}>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="grid content-start gap-2">
          <h3 className="text-sm font-semibold text-ink">What IOU asks for</h3>
          <ul className="grid gap-0.5">
            {list.map((c) => (
              <li key={c.key} className="flex items-start gap-2.5 py-1.5">
                {c.done ? <Check className="mt-0.5 size-4 shrink-0 text-pos" aria-label="Done:" /> : <Circle className="mt-0.5 size-4 shrink-0 text-ink-3" aria-label="To do:" />}
                <span className="grid"><span className={cn("text-[0.9375rem]", c.done ? "text-ink-2" : "text-ink")}>{c.label}</span><span className="num text-[0.8125rem] text-ink-3">{c.have}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid content-start gap-2">
          <h3 className="text-sm font-semibold text-ink">What you can ask for</h3>
          <ul className="divide-y divide-line">
            {REWARDS.filter((r) => r.stage === stage.stage).map((r) => {
              const claim = claims.find((c) => c.reward === r.key && c.status !== "declined") ?? claims.find((c) => c.reward === r.key);
              const left = r.places ? places[r.places] : undefined;
              const other = !claim && taken && r.places === "semester_or_course";
              const open = (!claim || claim.status === "declined") && !other && canClaim(stage, r.key);
              return (
                <li key={r.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-1">
                  <span className="grid min-w-0 flex-1 basis-52">
                    <span className="text-ink">{r.title}</span>
                    <span className="text-[0.8125rem] text-ink-3">{claim?.status === "declined" && claim.note ? claim.note : [r.about, left === undefined ? null : left === 0 ? "No places left this half-year." : `${left} places left this half-year.`].filter(Boolean).join(" ")}</span>
                  </span>
                  {claim ? <StatusChip {...CLAIM_STATUS[claim.status]} /> : null}
                  {open ? <ActionForm action={claimReward}><input type="hidden" name="reward" value={r.key} /><WButton type="submit" size="sm" aria-label={`Ask for ${r.title}`}>{claim ? "Ask again" : "Ask for this"}</WButton></ActionForm> : null}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Section>
  );
}
