"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { sendServiceForm } from "@/actions/service-forms";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { SafeForm } from "@/components/ui/safe-form";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/workspace/section";
import { COMMITTEE_WORK, COMMITTEE_WORK_LIMIT } from "@/content/hours-guide";
import { plural, shortDate } from "@/lib/dates";
import { draftDescription, exactHours, type ServiceForm } from "@/lib/service-form";

export interface BuilderLog { id: string; title: string; date: string; kind: string; minutes: number; evidence: boolean }
type Details = { student_number: string; country: string; city: string };

function You({ details }: { details: Details }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field id="student_number" label="Your IOU student ID"><Input id="student_number" name="student_number" required minLength={2} maxLength={40} defaultValue={details.student_number} autoComplete="off" /></Field>
      <Field id="city" label="City"><Input id="city" name="city" required minLength={2} maxLength={80} defaultValue={details.city} /></Field>
      <Field id="country" label="Country"><Input id="country" name="country" required minLength={2} maxLength={80} defaultValue={details.country} /></Field>
    </div>
  );
}

/** Committee service: tick logs, and the form fills itself in. */
export function CommitteeForm({ logs, details, committee, old }: { logs: BuilderLog[]; details: Details; committee: string; old: ServiceForm | null }) {
  const ready = useMemo(() => logs.filter((l) => l.evidence), [logs]);
  const [picked, setPicked] = useState(() => new Set(old ? ready.filter((l) => old.activities.some((a) => a.id === l.id)).map((l) => l.id) : ready.map((l) => l.id)));
  const [words, setWords] = useState<string | null>(old?.job_description ?? null);
  const chosen = ready.filter((l) => picked.has(l.id));
  const total = chosen.reduce((n, l) => n + l.minutes, 0);
  const committeeWork = chosen.filter((l) => l.kind === COMMITTEE_WORK).reduce((n, l) => n + l.minutes, 0);
  const bare = logs.length - ready.length;
  return (
    <SafeForm action={sendServiceForm} className="grid gap-6">
      <input type="hidden" name="kind" value="committee" />
      {old ? <input type="hidden" name="formId" value={old.id} /> : null}
      <Section id="logs" title="Your logs" description="Untick any you want to leave for another form.">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p aria-live="polite"><span className="num text-[2.25rem] leading-none font-light tracking-[-0.03em]">{exactHours(total)}</span> <span className="text-sm text-ink-3">hours from {plural(chosen.length, "log")}</span></p>
          <button type="button" className="py-1 text-[0.8125rem] font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]" onClick={() => setPicked(chosen.length === ready.length ? new Set() : new Set(ready.map((l) => l.id)))}>{chosen.length === ready.length ? "Untick all" : "Tick all"}</button>
        </div>
        <ul role="list" className="grid max-h-[26rem] divide-y divide-line overflow-y-auto">
          {ready.map((l) => (
            <li key={l.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                <input type="checkbox" name="log" value={l.id} checked={picked.has(l.id)} className="size-4 shrink-0 accent-[var(--brand)]" onChange={(e) => { const next = new Set(picked); if (e.target.checked) next.add(l.id); else next.delete(l.id); setPicked(next); }} />
                <span className="grid min-w-0 flex-1"><span className="truncate text-sm text-ink">{l.title}</span><span className="text-xs text-ink-3">{shortDate(l.date)}, {l.kind}</span></span>
                <span className="num text-sm text-ink-2">{exactHours(l.minutes)} h</span>
              </label>
            </li>
          ))}
        </ul>
        {committeeWork > COMMITTEE_WORK_LIMIT * 60 ? <Alert variant="warning">{exactHours(committeeWork)} hours here are committee work. IOU gives up to {COMMITTEE_WORK_LIMIT} a semester, so untick some if they are from one semester.</Alert> : null}
        {bare ? <p className="text-[0.8125rem] text-ink-3">{plural(bare, "log is", "logs are")} missing a photo or file, so {bare === 1 ? "it can't" : "they can't"} go on a form yet. <Link href="/activities?show=missing" className="font-medium text-brand hover:underline">Add it</Link></p> : null}
      </Section>
      <Section id="details" title="Your details" description="Saved for next time.">
        <You details={details} />
        <Field id="job_description" label="Student's job description" hint="Written from your logs. Change it if you like.">
          <Textarea id="job_description" name="job_description" required minLength={20} maxLength={1200} rows={5} value={words ?? draftDescription(chosen, committee)} onChange={(e) => setWords(e.target.value)} />
        </Field>
        <FormSubmitButton size="lg" pendingLabel="Sending..." className="justify-self-start" disabled={!chosen.length}>Send to the SC Officer</FormSubmitButton>
      </Section>
    </SafeForm>
  );
}

/** Service somewhere else: SCOS emails that supervisor a private link. */
export function OutsideForm({ details, old, today }: { details: Details; old: ServiceForm | null; today: string }) {
  return (
    <SafeForm action={sendServiceForm} className="grid gap-6">
      <input type="hidden" name="kind" value="outside" />
      {old ? <input type="hidden" name="formId" value={old.id} /> : null}
      <Section id="work" title="The work">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="organisation" label="Organisation's name" className="sm:col-span-2"><Input id="organisation" name="organisation" required minLength={2} maxLength={200} defaultValue={old?.organisation} /></Field>
          <Field id="work_type" label="Type of community service"><Select id="work_type" name="work_type" required defaultValue={old?.work_type ?? "ground"}><option value="ground">Ground work</option><option value="online">Online work</option><option value="both">Both</option></Select></Field>
          <Field id="hours" label="Total hours worked"><Input id="hours" name="hours" type="number" inputMode="decimal" required min={0.25} max={1000} step={0.25} defaultValue={old ? old.minutes / 60 : undefined} /></Field>
          <Field id="starts_on" label="Starting date"><Input id="starts_on" name="starts_on" type="date" required max={today} defaultValue={old?.starts_on} /></Field>
          <Field id="ends_on" label="Ending date"><Input id="ends_on" name="ends_on" type="date" required max={today} defaultValue={old?.ends_on} /></Field>
          <Field id="job_description" label="Your job description" className="sm:col-span-2"><Textarea id="job_description" name="job_description" required minLength={20} maxLength={1200} rows={4} defaultValue={old?.job_description} /></Field>
        </div>
      </Section>
      <Section id="supervisor" title="Your supervisor" description="SCOS emails them a private link to grade and sign the form. They don't need an account, and only they get the link.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="supervisor_name" label="Supervisor's name"><Input id="supervisor_name" name="supervisor_name" required minLength={2} maxLength={120} defaultValue={old?.supervisor_name ?? ""} /></Field>
          <Field id="supervisor_email" label="Supervisor's email"><Input id="supervisor_email" name="supervisor_email" type="email" required maxLength={254} defaultValue={old?.supervisor_email ?? ""} /></Field>
        </div>
      </Section>
      <Section id="details" title="Your details" description="Saved for next time."><You details={details} /><FormSubmitButton size="lg" pendingLabel="Sending..." className="justify-self-start">Email it to my supervisor</FormSubmitButton></Section>
    </SafeForm>
  );
}
