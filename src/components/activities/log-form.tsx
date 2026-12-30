"use client";

import { typedWords, useUnsaved } from "@/lib/use-unsaved";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createActivity, type LogResult } from "@/actions/activities";
import { PhotoConsent } from "@/components/activities/photo-consent";
import { WhoWasThere } from "@/components/activities/who-was-there";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace/button";
import { kindOf, longestLog, SERVICE_KINDS } from "@/content/hours-guide";
import type { Mate } from "@/lib/outreach-data";
import { NOT_SENT, send } from "@/lib/attempt";
import { countQueuedActivities, FLUSHED, queueOfflineActivity } from "@/lib/offline-queue";

/**
 * Writing a log. What was typed stays put when something is wrong, and with no
 * connection it is kept on the phone and sent when the connection returns.
 */
export function LogForm({ userId, today, mates, cycle }: { userId: string; today: string; mates: Mate[]; cycle: { title: string; allow_individual: boolean } | null }) {
  const router = useRouter();
  const [image, setImage] = useState(false);
  const [kind, setKind] = useState(SERVICE_KINDS[0]!.name);
  const [spent, setSpent] = useState("1");
  const guide = kindOf(kind);
  const [saved, setSaved] = useState(0);
  const [round, setRound] = useState(0);
  // Writing for IOU is one person's work, and a committee of one has nobody to add.
  const alone = longestLog(kind) > 24 || !mates.length;
  const formRef = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const unsavedRef = useUnsaved();
  const [state, submit, pending] = useActionState<LogResult | null, FormData>(async (_, form) => {
    if (!navigator.onLine) {
      try {
        await queueOfflineActivity({
          title: String(form.get("title")),
          date: String(form.get("date")),
          category: String(form.get("category")),
          description: String(form.get("description")),
          durationMinutes: Number(form.get("hours") || 0) * 60 + Number(form.get("minutes") || 0),
          location: String(form.get("location")),
          participationType: form.get("participationType") === "virtual" ? "virtual" : "on_ground",
          queuedAt: new Date().toISOString(),
          owner: userId,
          key: crypto.randomUUID(),
          people: form.get("who") === "others" ? form.getAll("people").map(String) : undefined,
          awareness: form.get("countForAwareness") === "on" ? (form.get("awarenessKind") === "individual_outreach" ? "individual_outreach" : "team_activity") : undefined,
        });
        formRef.current?.reset();
        setRound((n) => n + 1);
        unsavedRef.current = false;
        setSpent("1");
        setImage(false);
        setSaved(await countQueuedActivities());
        return { ok: true, message: "You're offline, so this is kept on this device. It goes to your logbook when you're back online. Add the photo then." };
      } catch {
        return { ok: false, message: "You're offline and this device can't keep the log. Leave the page open and try again when you're connected." };
      }
    }
    try {
      const result: LogResult = await send(createActivity, form);
      if (result.ok) unsavedRef.current = false;
      if (result.ok && result.where) router.push(result.where);
      return result;
    } catch {
      return { ok: false, message: NOT_SENT };
    }
  }, null);
  // One press, one log: the next press counts once this one is answered.
  useEffect(() => {
    if (!pending) busy.current = false;
  }, [pending, state]);
  useEffect(() => {
    const count = () => void countQueuedActivities().then(setSaved, () => undefined);
    count();
    window.addEventListener(FLUSHED, count);
    return () => window.removeEventListener(FLUSHED, count);
  }, []);

  return (
    <form
      ref={formRef}
      className="grid gap-5 sm:grid-cols-2"
      onInput={(e) => {
        if (typedWords(e)) unsavedRef.current = true;
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy.current) return;
        busy.current = true;
        const form = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => submit(form));
      }}
    >
      {saved ? <Alert className="sm:col-span-2">{saved === 1 ? "One log is" : `${saved} logs are`} kept on this device, waiting for a connection.</Alert> : null}
      <Field id="title" label="In a few words" className="sm:col-span-2">
        <Input id="title" name="title" required minLength={3} placeholder="Info booth at the Friday prayer" />
      </Field>
      <div className="grid content-start gap-2 sm:col-span-2">
        <Field id="category" label="Kind">
          <Select id="category" name="category" value={kind} onChange={(e) => setKind(e.target.value)}>
            {SERVICE_KINDS.map((k) => (
              <option key={k.name}>{k.name}</option>
            ))}
          </Select>
        </Field>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-ink-3" aria-live="polite">
          {guide?.guide}
          {guide?.hours && spent !== String(guide.hours) ? <button type="button" onClick={() => setSpent(String(guide.hours))} className="-my-1 py-1 font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Use {guide.hours} hours</button> : null}
        </p>
      </div>
      <Field id="date" label="Date">
        <Input id="date" name="date" type="date" required max={today} defaultValue={today} />
      </Field>
      <fieldset className="grid content-start gap-1.5">
        <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">How long</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            { name: "hours", unit: "h", max: longestLog(kind) },
            { name: "minutes", unit: "min", max: 59 },
          ].map((f) => (
            <label key={f.name} className="relative block">
              <span className="sr-only">{f.name === "hours" ? "Hours" : "Minutes"}</span>
              <Input id={f.name} name={f.name} type="number" inputMode="numeric" min={0} max={f.max} {...(f.name === "hours" ? { value: spent, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setSpent(e.target.value) } : { defaultValue: 0 })} required className="pr-11" />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-[0.8125rem] text-ink-3">{f.unit}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="location" label="Where">
        <Input id="location" name="location" required minLength={2} />
      </Field>
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1.5 text-[0.8125rem] font-medium text-ink-2">How did you take part?</legend>
        <div className="grid grid-cols-2 gap-2">
          {[["on_ground", "In person"], ["virtual", "Online"]].map(([value, label], i) => (
            <label key={value} className="press flex min-h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong px-3 text-sm has-checked:border-brand has-checked:bg-brand-tint">
              <input type="radio" name="participationType" value={value} defaultChecked={i === 0} className="accent-[var(--brand)]" /> {label}
            </label>
          ))}
        </div>
      </fieldset>
      {alone ? <input type="hidden" name="who" value="me" /> : <WhoWasThere key={round} mates={mates} />}
      <Field id="description" label="What happened" className="sm:col-span-2">
        <Textarea id="description" name="description" required minLength={10} rows={4} />
      </Field>
      <div className="grid gap-3 sm:col-span-2">
        <Field id="file" label="Photo or file" hint="IOU asks for proof. You can add it later from My logs.">
          <Input id="file" name="file" type="file" accept="image/*,.pdf" onChange={(e) => setImage(Boolean(e.currentTarget.files?.[0]?.type.startsWith("image/")))} />
        </Field>
        {image ? <PhotoConsent /> : null}
      </div>
      {cycle ? (
        <fieldset className="grid gap-3 rounded-[16px] bg-brand-tint p-4 sm:col-span-2">
          <legend className="sr-only">{cycle.title}</legend>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="countForAwareness" className="mt-0.5 size-4 accent-[var(--brand)]" />
            <span className="grid">
              <span className="font-medium">Use this for {cycle.title} too</span>
              <span className="text-[0.8125rem] text-ink-2">It is added to your evidence with the photo, so you write it once.</span>
            </span>
          </label>
          {cycle.allow_individual ? (
            <Select name="awarenessKind" defaultValue="team_activity" aria-label="Kind of evidence">
              <option value="team_activity">Something we did as a team</option>
              <option value="individual_outreach">My own outreach</option>
            </Select>
          ) : null}
        </fieldset>
      ) : null}
      {state ? <Alert variant={state.ok ? "success" : state.same ? "warning" : "error"} className="step-in sm:col-span-2">{state.message}</Alert> : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {state?.same ? (
          <WButton type="submit" size="lg" name="sameIsFine" value="yes" disabled={pending}>{pending ? "Saving..." : "It's different, save it"}</WButton>
        ) : (
          <WButton type="submit" size="lg" disabled={pending || Boolean(state?.ok && state.where)}>{pending ? "Saving..." : "Save to my logbook"}</WButton>
        )}
      </div>
    </form>
  );
}
