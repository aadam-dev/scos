import { choosePrize, movePrize, namePrizeMember } from "@/actions/prizes";
import { selectClass } from "@/components/judging/judge-link";
import { ActionForm } from "@/components/ui/action-form";
import { StatusChip, WButton } from "@/components/workspace";
import { AWARD_STATUS, optionsText, optionText, type AwardStatus } from "@/lib/awareness/prizes";

export interface Award {
  id: string;
  committee_id: string;
  place: number;
  part: "chair" | "member";
  slot: number;
  options: string[];
  profile_id: string | null;
  person_name: string | null;
  choice: string | null;
  status: AwardStatus;
}
export const AWARD_COLUMNS = "id, committee_id, place, part, slot, options, profile_id, person_name, choice, status";

const order = (a: Award, b: Award) => a.place - b.place || (a.part === b.part ? a.slot - b.slot : a.part === "chair" ? -1 : 1);
const NEXT = { named: ["confirmed", "Confirm"], confirmed: ["sent", "Mark as sent to IOU"], sent: ["given", "Mark as given"], given: null } as const;

function state(a: Award) {
  if (!a.person_name) return { label: "Nobody named", tone: "neutral" as const };
  if (!a.choice) return { label: "Choosing", tone: "warn" as const };
  return AWARD_STATUS[a.status];
}

/** The officers' list: confirm each prize, then record when it went to IOU and when it was given. */
export function OfficerAwards({ awards, committees, me }: { awards: Award[]; committees: Map<string, string>; me: string }) {
  return (
    <ul className="divide-y divide-line">
      {[...awards].sort(order).map((a) => {
        const next = NEXT[a.status];
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0">
            <span className="num w-7 text-[1.25rem] leading-none font-light text-ink">{a.place}</span>
            <span className="grid min-w-0 flex-1 basis-52">
              <span className="font-medium text-ink">{a.person_name ?? (a.part === "chair" ? "The chair" : `Member ${a.slot}`)}</span>
              <span className="text-[0.8125rem] text-ink-3">{committees.get(a.committee_id) ?? "Committee"}{a.part === "chair" ? ", chair" : ""} · {a.choice ? optionText(a.choice) : optionsText(a.options)}</span>
            </span>
            <StatusChip {...state(a)} />
            {a.choice && next && a.profile_id !== me ? (
              <span className="flex gap-1.5">
                <ActionForm action={movePrize}><input type="hidden" name="awardId" value={a.id} /><input type="hidden" name="to" value={next[0]} /><WButton type="submit" size="sm" variant={a.status === "named" ? "primary" : "secondary"} aria-label={`${next[1]}: ${a.person_name}`}>{next[1]}</WButton></ActionForm>
                {a.status === "confirmed" ? <ActionForm action={movePrize}><input type="hidden" name="awardId" value={a.id} /><input type="hidden" name="to" value="named" /><WButton type="submit" size="sm" variant="quiet" aria-label={`Change the prize of ${a.person_name}`}>Change</WButton></ActionForm> : null}
              </span>
            ) : a.profile_id === me && next ? <span className="text-[0.75rem] text-ink-3">Yours, so another officer handles it</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** One committee's prizes: the chair names the members, and each person picks their own. */
export function CommitteeAwards({ awards, me, naming, members }: { awards: Award[]; me: string; naming: boolean; members: { id: string; full_name: string }[] }) {
  const taken = new Set(awards.map((a) => a.profile_id));
  return (
    <ul className="divide-y divide-line">
      {[...awards].sort(order).map((a) => {
        const mine = a.profile_id === me;
        return (
          <li key={a.id} className="grid gap-2.5 py-3.5 first:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-ink">{mine ? "You" : (a.person_name ?? (a.part === "chair" ? "The chair" : `Active member ${a.slot}`))}</span>
              <StatusChip {...state(a)} />
            </div>
            {mine && a.status === "named" && a.options.length > 1 ? (
              <ActionForm action={choosePrize} className="grid gap-2">
                <input type="hidden" name="awardId" value={a.id} />
                <fieldset className="grid gap-2">
                  <legend className="sr-only">Pick your prize</legend>
                  {a.options.map((o) => (
                    <label key={o} className="press flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 text-sm has-checked:border-brand has-checked:bg-brand-tint">
                      <input type="radio" name="choice" value={o} required defaultChecked={a.choice === o} className="accent-[var(--brand)]" /> {optionText(o)}
                    </label>
                  ))}
                </fieldset>
                <WButton type="submit" size="sm" className="w-fit">{a.choice ? "Change my choice" : "Choose this prize"}</WButton>
              </ActionForm>
            ) : <p className="text-[0.875rem] text-ink-2">{a.choice ? optionText(a.choice) : optionsText(a.options)}</p>}
            {naming && a.part === "member" && a.status === "named" ? (
              <ActionForm action={namePrizeMember} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="awardId" value={a.id} />
                <select name="profileId" aria-label={`Who gets this prize, active member ${a.slot}`} defaultValue={a.profile_id ?? ""} key={a.profile_id ?? "none"} className={`${selectClass} min-w-0 flex-1 basis-44`}>
                  <option value="">Nobody yet</option>
                  {members.filter((m) => m.id === a.profile_id || !taken.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                </select>
                <WButton type="submit" size="sm" variant="secondary" className="h-10">Save</WButton>
              </ActionForm>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
