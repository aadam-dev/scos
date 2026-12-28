"use client";

import { useActionState, useState } from "react";
import { Check, Copy, MessageCircle, UserPlus } from "lucide-react";
import { addJudge, renewLink, type LinkResult } from "@/actions/judging";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { buttonClass, WButton } from "@/components/workspace/button";

export const selectClass =
  "h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus)] sm:text-sm";

/** The one time a link is shown. SCOS keeps no copy, so this says so and makes sending it easy. */
function NewLink({ link, name, cycle }: { link: string; name: string; cycle: string }) {
  const [copied, setCopied] = useState(false);
  const message = `Hello ${name}. This is your private link to read and score the ${cycle} reports. Please don't forward it, because scores given through it are recorded as yours: ${link}`;
  return (
    <div role="status" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-card border border-brand/30 bg-brand-soft/60 p-4">
      <div>
        <p className="font-medium text-ink">{name}&apos;s private link</p>
        <p className="text-[0.8125rem] text-ink-2">Send it now. It is shown only once, and anyone who has it can score as {name}.</p>
      </div>
      <input readOnly value={link} aria-label={`${name}'s link`} onFocus={(e) => e.target.select()} className="h-9 w-full min-w-0 rounded-control border border-line bg-surface px-3 font-mono text-[0.75rem] text-ink-2" />
      <div className="flex flex-wrap gap-2">
        <WButton
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy link"}
        </WButton>
        <a className={buttonClass("secondary")} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          <MessageCircle aria-hidden /> Send on WhatsApp
        </a>
      </div>
    </div>
  );
}

const Problem = ({ state }: { state: LinkResult | null }) => (state && !state.ok ? <p role="alert" className="text-sm text-neg">{state.message}</p> : null);

export function AddJudge({ judgingId, cycle, committees }: { judgingId: string; cycle: string; committees: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(addJudge, null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <form action={action} className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <input type="hidden" name="judgingId" value={judgingId} />
        <Field id="judge-name" label="Judge's name">
          <Input id="judge-name" name="name" required minLength={2} maxLength={80} autoComplete="off" />
        </Field>
        <Field id="judge-committee" label="Their committee" hint="They won't be shown its report.">
          <select id="judge-committee" name="committeeId" defaultValue="" className={selectClass}>
            <option value="">Not in a committee</option>
            {committees.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <WButton type="submit" disabled={pending} className="h-10 sm:mt-[1.6rem]">
          <UserPlus aria-hidden /> {pending ? "Adding…" : "Add and get link"}
        </WButton>
      </form>
      <Problem state={state} />
      {state?.ok && state.link ? <NewLink key={state.link} link={state.link} name={state.name ?? "The judge"} cycle={cycle} /> : null}
    </div>
  );
}

export function RenewLink({ judgeId, name, cycle }: { judgeId: string; name: string; cycle: string }) {
  const [state, action, pending] = useActionState(renewLink, null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <form action={action} className="grid justify-items-start gap-2">
        <input type="hidden" name="judgeId" value={judgeId} />
        <input type="hidden" name="name" value={name} />
        <p className="text-[0.8125rem] text-ink-2">Lost, or sent to the wrong person? A new link stops the old one at once. Scores already given are kept.</p>
        <WButton type="submit" size="sm" variant="secondary" disabled={pending}>
          {pending ? "Making…" : "Make a new link"}
        </WButton>
      </form>
      <Problem state={state} />
      {state?.ok && state.link ? <NewLink key={state.link} link={state.link} name={name} cycle={cycle} /> : null}
    </div>
  );
}
