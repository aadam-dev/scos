import { noteContact, setAway } from "@/actions/taking-part";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusChip } from "@/components/workspace";
import { shortDate } from "@/lib/dates";
import { partReasons, PARTS, recentlyCalled, type PersonPart } from "@/lib/taking-part";

const summary = "w-fit cursor-pointer text-[0.8125rem] font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]";

/** People with the reasons beside their name. `manage` adds what a chair or secretary can do about it. */
export function PartList({ people, manage, reach, label }: { people: PersonPart[]; manage?: { me: string; tomorrow: string; latest: string }; reach?: Map<string, { phone: string | null; email: string | null }>; label: string }) {
  return (
    <ul aria-label={label} className="grid divide-y divide-line">
      {people.map((p) => {
        const contact = reach?.get(p.profile_id);
        return (
          <li key={p.profile_id} className="grid gap-2 py-3.5 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <div className="grid min-w-0 gap-0.5">
                <span className="font-medium text-ink">{p.full_name}</span>
                <span className="text-[0.8125rem] text-ink-2">{partReasons(p).join(". ")}.</span>
                {p.away_reason ? <span className="text-[0.8125rem] text-ink-3">Reason (only the chair and secretary see this): {p.away_reason}</span> : null}
                {p.contacted_at ? <span className="text-[0.8125rem] text-ink-3">{p.contacted_by ?? "Someone"} got in touch on {shortDate(p.contacted_at)}{p.contact_note ? `: ${p.contact_note}` : "."}</span> : null}
              </div>
              <StatusChip label={recentlyCalled(p) && p.status !== "away" ? `${PARTS[p.status].label}, contacted` : PARTS[p.status].label} tone={PARTS[p.status].tone} />
            </div>
            {contact?.phone || contact?.email ? (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem]">
                {contact.phone ? <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`} className="text-brand hover:underline">{contact.phone}</a> : null}
                {contact.email ? <a href={`mailto:${contact.email}`} className="max-w-full truncate text-brand hover:underline">{contact.email}</a> : null}
              </p>
            ) : null}
            {manage && p.profile_id !== manage.me ? (
              <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {p.status !== "away" ? (
                  <details>
                    <summary className={summary}>I&apos;ve been in touch<span className="sr-only"> with {p.full_name}</span></summary>
                    <ActionForm action={noteContact} className="mt-2.5 grid gap-2.5">
                      <input type="hidden" name="personId" value={p.profile_id} />
                      <div className="grid gap-1.5">
                        <Label htmlFor={`note-${p.profile_id}`}>What did they say? (optional)</Label>
                        <Input id={`note-${p.profile_id}`} name="note" maxLength={300} />
                        <p className="text-[0.8125rem] text-ink-3">Only the chair and secretary can read it.</p>
                      </div>
                      <FormSubmitButton size="sm" pendingLabel="Saving..." className="justify-self-start">Save</FormSubmitButton>
                    </ActionForm>
                  </details>
                ) : null}
                <details>
                  <summary className={summary}>{p.status === "away" ? "Change when they're back" : "They're away"}<span className="sr-only">: {p.full_name}</span></summary>
                  <ActionForm action={setAway} className="mt-2.5 grid gap-2.5">
                    <input type="hidden" name="personId" value={p.profile_id} />
                    <div className="grid gap-1.5">
                      <Label htmlFor={`until-${p.profile_id}`}>Away until</Label>
                      <Input id={`until-${p.profile_id}`} name="until" type="date" min={manage.tomorrow} max={manage.latest} defaultValue={p.away_until ?? undefined} required />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`why-${p.profile_id}`}>Reason (optional)</Label>
                      <Input id={`why-${p.profile_id}`} name="reason" maxLength={300} defaultValue={p.away_reason ?? undefined} />
                    </div>
                    <FormSubmitButton size="sm" pendingLabel="Saving..." className="justify-self-start">Save</FormSubmitButton>
                  </ActionForm>
                  {p.status === "away" ? (
                    <ActionForm action={setAway} className="mt-2.5">
                      <input type="hidden" name="personId" value={p.profile_id} />
                      <input type="hidden" name="back" value="1" />
                      <FormSubmitButton size="sm" variant="secondary" pendingLabel="Saving...">They&apos;re back</FormSubmitButton>
                    </ActionForm>
                  ) : null}
                </details>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
