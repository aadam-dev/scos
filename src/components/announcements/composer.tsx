"use client";

import { CalendarCheck, CheckCheck, MessageCircleQuestion, Newspaper, Search, Send } from "lucide-react";
import { useState } from "react";
import { sendAnnouncement } from "@/actions/announcements";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, Section } from "@/components/workspace";
import { ASKS, type Ask } from "@/lib/announcements";
import { plural } from "@/lib/dates";
import { useUnsaved } from "@/lib/use-unsaved";

const ICONS = { none: Newspaper, coming: CalendarCheck, confirm: CheckCheck, answer: MessageCircleQuestion };
export interface Sizes { everyone: number; leads: number; committees: { id: string; name: string; people: number }[] }
const card = "press flex cursor-pointer items-start gap-3 rounded-card border border-line bg-surface p-3.5 transition-colors duration-150 hover:border-line-strong has-checked:border-brand has-checked:bg-brand-tint has-focus-visible:outline-2 has-focus-visible:outline-[var(--focus)]";

/** Write once: pick what you need back, who it is for, and see how many people it reaches before it goes. */
export function Composer({ scope, sizes, today }: { scope: "global" | "committee"; sizes: Sizes; today: string }) {
  const unsavedRef = useUnsaved();
  const [ask, setAsk] = useState<Ask>("none");
  const [audience, setAudience] = useState<"everyone" | "leads" | "committees">("everyone");
  const [chosen, setChosen] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [urgent, setUrgent] = useState(false);
  const reaches = audience === "everyone" ? sizes.everyone : audience === "leads" ? sizes.leads : sizes.committees.filter((c) => chosen.includes(c.id)).reduce((n, c) => n + c.people, 0);
  const empty = sizes.committees.filter((c) => !c.people);
  const needle = find.trim().toLowerCase();

  return (
    <ActionForm action={sendAnnouncement} onChange={() => { unsavedRef.current = true; }}>
      <input type="hidden" name="scope" value={scope} />
      <Section id="kind" index={1} title="What do you need back?">
        <fieldset className="grid gap-2.5 sm:grid-cols-2">
          <legend className="sr-only">What do you need back?</legend>
          {ASKS.map((a) => {
            const Icon = ICONS[a.key];
            return (
              <label key={a.key} className={card}>
                <input type="radio" name="ask" value={a.key} checked={ask === a.key} onChange={() => setAsk(a.key)} className="sr-only" />
                <Icon className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                <span className="grid gap-0.5"><span className="font-medium text-ink">{a.label}</span><span className="text-[0.8125rem] text-ink-2">{a.hint}</span></span>
              </label>
            );
          })}
        </fieldset>
      </Section>

      {scope === "global" ? (
        <Section id="who" index={2} title="Who is it for?">
          <fieldset className="grid gap-2.5 sm:grid-cols-3">
            <legend className="sr-only">Who is it for?</legend>
            {([["everyone", "Everyone", plural(sizes.everyone, "person", "people")], ["leads", "Chairs and secretaries", plural(sizes.leads, "person", "people")], ["committees", "Chosen committees", chosen.length ? `${plural(chosen.length, "committee")} chosen` : "Pick from the list"]] as const).map(([key, label, hint]) => (
              <label key={key} className={card}>
                <input type="radio" name="audience" value={key} checked={audience === key} onChange={() => setAudience(key)} className="sr-only" />
                <span className="grid gap-0.5"><span className="font-medium text-ink">{label}</span><span className="num text-[0.8125rem] text-ink-2">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          {audience === "committees" ? (
            <div className="grid gap-2">
              <div className="relative">
                <Search className="absolute top-3 left-3 size-4 text-ink-3" aria-hidden />
                <Input aria-label="Find a committee" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Find a committee" className="pl-9" />
              </div>
              <ul role="list" className="grid max-h-72 overflow-y-auto rounded-control border border-line p-1.5 sm:grid-cols-2">
                {sizes.committees.map((c) => (
                  <li key={c.id} hidden={Boolean(needle) && !c.name.toLowerCase().includes(needle)}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-control px-2.5 py-2 text-sm hover:bg-surface-2">
                      <input type="checkbox" name="committee" value={c.id} checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))} className="size-4 accent-[var(--brand)]" />
                      <span className="min-w-0 flex-1 truncate text-ink">{c.name}</span>
                      <span className="num text-xs text-ink-3">{c.people || "Nobody yet"}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {audience !== "committees" && empty.length ? <p className="text-[0.8125rem] text-ink-3">{plural(empty.length, "committee has", "committees have")} nobody on SCOS yet. After sending, share the same message on WhatsApp to reach them.</p> : null}
        </Section>
      ) : (
        <input type="hidden" name="audience" value="everyone" />
      )}

      <Section id="message" index={scope === "global" ? 3 : 2} title="The message">
        <Field id="title" label="Headline"><Input id="title" name="title" required minLength={3} maxLength={160} placeholder={{ none: "New reading list for the semester", coming: "Webinar: writing a strong Awareness report", confirm: "The evidence rules change on Monday", answer: "How many people came to your open day?" }[ask]} /></Field>
        <Field id="body" label="Message"><Textarea id="body" name="body" required minLength={10} maxLength={6000} rows={7} /></Field>
        {ask === "coming" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="date" label="Day"><Input id="date" name="date" type="date" min={today} required /></Field>
            <Field id="time" label="Time (GMT)"><Input id="time" name="time" type="time" required /></Field>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="link" label={ask === "coming" ? "Link to join" : "Link (optional)"}><Input id="link" name="link" type="url" placeholder="https://" /></Field>
          {ask !== "none" ? <Field id="reply_by" label="Reply by (optional)" hint="SCOS reminds people the day before."><Input id="reply_by" name="reply_by" type="date" min={today} /></Field> : null}
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3.5 has-checked:border-neg/40 has-checked:bg-neg-tint">
          <input type="checkbox" name="urgent" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--neg)]" />
          <span className="grid gap-0.5"><span className="font-medium text-ink">This is urgent</span><span className="text-[0.8125rem] text-ink-2">It reaches everyone, even people who switched announcements off. Keep it for things that can&apos;t wait.</span></span>
        </label>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <FormSubmitButton pendingLabel="Sending..." disabled={!reaches}><Send className="size-4" aria-hidden /> Send to {plural(reaches, "person", "people")}</FormSubmitButton>
          <p className="text-[0.8125rem] text-ink-3">You will see who opened it and who replied.</p>
        </div>
        {!reaches && audience !== "committees" ? <EmptyState title="Nobody to send to yet">Once people have joined, you can write to them here.</EmptyState> : null}
      </Section>
    </ActionForm>
  );
}
