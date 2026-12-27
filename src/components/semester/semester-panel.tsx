import { Check, Download, FileText } from "lucide-react";
import { closeSemester, fileSemesterRecord, reopenSemester, setSemester } from "@/actions/semester";
import { HistoryButton } from "@/components/audit/history-button";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, Metric, MetricGroup, Section, SectionError, StatusChip } from "@/components/workspace";
import { hours, plainDate, plural } from "@/lib/dates";
import { looseEnds, nextSemester, reached, semesterStage, type ClosedSemester, type SemesterFigures } from "@/lib/semester";
import { createClient } from "@/lib/supabase/server";

const STAGE = {
  upcoming: { label: "Not started", tone: "neutral" },
  running: { label: "Running", tone: "pos" },
  over: { label: "Over, still open", tone: "warn" },
  closed: { label: "Closed", tone: "neutral" },
} as const;

/** One committee's semester: how it stands, closing it, starting the next, and what was filed before. */
export async function SemesterPanel({ committeeId, officer }: { committeeId: string; officer: boolean }) {
  const supabase = await createClient();
  const [{ data: c }, { data: past }] = await Promise.all([
    supabase.from("committees").select("semester_start, semester_end").eq("id", committeeId).single(),
    supabase.from("committee_semesters").select("*").eq("committee_id", committeeId).order("starts_on", { ascending: false }).order("closed_at", { ascending: false }),
  ]);
  if (!c?.semester_start || !c.semester_end) return <SectionError what="the semester" className="mt-4" />;
  const semesters = (past ?? []) as ClosedSemester[];
  const [{ data }, { data: files }] = await Promise.all([
    supabase.rpc("semester_record", { p_committee: committeeId, p_from: c.semester_start, p_to: c.semester_end }),
    semesters.length ? supabase.from("documents").select("id, name, entity_id, mime, created_at").eq("entity_type", "committee").in("entity_id", semesters.map((s) => s.id)).is("deleted_at", null).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
  ]);
  const figures = data as SemesterFigures | null;
  const today = new Date().toISOString().slice(0, 10);
  const stage = semesterStage(c, semesters, today);
  const chip = STAGE[stage];
  const loose = figures ? looseEnds(figures) : [];
  const next = nextSemester(c.semester_end);

  const dateForm = (from: string, to: string, label: string) => (
    <ActionForm action={setSemester} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="committeeId" value={committeeId} />
      <Field id="from" label="First day"><Input id="from" name="from" type="date" required defaultValue={from} key={from} /></Field>
      <Field id="to" label="Last day"><Input id="to" name="to" type="date" required defaultValue={to} key={to} /></Field>
      <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">{label}</FormSubmitButton>
    </ActionForm>
  );

  return (
    <>
      <Section id="now" title={`${plainDate(c.semester_start)} to ${plainDate(c.semester_end)}`} description="The semester your logbook, attendance and certificates count towards." actions={<StatusChip label={chip.label} tone={chip.tone} />}>
        {figures ? (
          <MetricGroup>
            <Metric label="Hours claimed" value={hours(figures.claimed)} context={`${hours(figures.reviewed)} h reviewed by IOU`} />
            <Metric label="Reached both minimums" value={`${figures.people.filter(reached).length}/${figures.people.length}`} context="10 hours and 60% attendance" />
            <Metric label="Meetings held" value={figures.meetings} />
            <Metric label="Logs" value={figures.logs} context={`${figures.logs_with_evidence} with evidence`} />
          </MetricGroup>
        ) : (
          <p className="text-sm text-neg">The figures could not be read. Reload the page to try again.</p>
        )}
      </Section>

      {stage === "running" || stage === "over" ? (
        <Section id="close" title="Close the semester" description="Logs, hours and attendance become final, and a record is filed for the committee. IOU can still review what you sent.">
          {loose.length ? (
            <div className="grid gap-2">
              <h3 className="text-sm font-medium">Worth finishing first</h3>
              <ul role="list" className="flex flex-wrap gap-2">
                {loose.map((l) => (
                  <li key={l.label}>
                    {officer ? <StatusChip label={l.label} tone="warn" /> : <ButtonLink href={l.href} variant="secondary" size="sm">{l.label}</ButtonLink>}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Check className="size-4 text-pos" aria-hidden /> Everything is sent, reviewed and written up.</p>
          )}
          <ActionForm action={closeSemester} className="grid gap-4">
            <input type="hidden" name="committeeId" value={committeeId} />
            <Field id="note" label="A note for the record" hint="Optional. Printed on the semester record.">
              <Textarea id="note" name="note" rows={3} maxLength={2000} />
            </Field>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" required className="mt-0.5 size-4 accent-[var(--brand)]" />
              <span>
                {stage === "running" ? `This semester runs until ${plainDate(c.semester_end)}. I understand nobody can log anything for it after I close it.` : "I understand nobody can log anything for this semester after I close it."} Only an officer can reopen it.
              </span>
            </label>
            <FormSubmitButton pendingLabel="Closing and filing..." className="justify-self-start">Close the semester</FormSubmitButton>
          </ActionForm>
        </Section>
      ) : null}

      {stage === "closed" ? (
        <Section id="next" title="Start the next semester" description="Members can log again once these dates are set.">
          {dateForm(next.from, next.to, "Start semester")}
        </Section>
      ) : officer ? (
        <Section id="dates" title="Correct the dates" description="Only officers can change a semester that is running.">
          {dateForm(c.semester_start, c.semester_end, "Save dates")}
        </Section>
      ) : null}

      {semesters.length ? (
        <Section id="filed" title="Closed semesters" description={plural(semesters.length, "record")}>
          <ul role="list" className="grid divide-y divide-line">
            {semesters.map((s) => {
              const mine = (files ?? []).filter((f) => f.entity_id === s.id);
              return (
                <li key={s.id} className="grid gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="grid gap-0.5">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {s.name} {s.reopened_at ? <StatusChip label="Reopened" tone="warn" /> : null}
                      </span>
                      <span className="text-xs text-ink-3">Closed on {plainDate(s.closed_at)}{s.reopened_at ? `, reopened on ${plainDate(s.reopened_at)}: ${s.reopen_reason}` : ""}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {mine.slice(0, 2).map((f) => (
                        <ButtonLink key={f.id} href={`/api/documents/${f.id}?download=1`} prefetch={false} variant="secondary" size="sm" aria-label={`Download ${f.name}`}>
                          {f.mime === "application/pdf" ? <FileText aria-hidden /> : <Download aria-hidden />} {f.mime === "application/pdf" ? "Record" : "Logbook"}
                        </ButtonLink>
                      ))}
                      {!mine.length && !s.reopened_at ? (
                        <ActionForm action={fileSemesterRecord}>
                          <input type="hidden" name="semesterId" value={s.id} />
                          <FormSubmitButton size="sm" variant="outline" pendingLabel="Filing...">File the record</FormSubmitButton>
                        </ActionForm>
                      ) : null}
                      <HistoryButton id={s.id} title={s.name} />
                    </div>
                  </div>
                  {officer && !s.reopened_at ? (
                    <details className="group">
                      <summary className="w-fit cursor-pointer text-[0.8125rem] text-brand">Reopen it</summary>
                      <ActionForm action={reopenSemester} className="step-in mt-3 grid gap-3 sm:max-w-md">
                        <input type="hidden" name="semesterId" value={s.id} />
                        <Field id={`reason-${s.id}`} label="Why"><Input id={`reason-${s.id}`} name="reason" required minLength={5} /></Field>
                        <FormSubmitButton size="sm" variant="outline" pendingLabel="Reopening..." className="justify-self-start">Reopen</FormSubmitButton>
                      </ActionForm>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
