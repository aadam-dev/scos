import { Download } from "lucide-react";
import { redirect } from "next/navigation";
import { fileReportPack } from "@/actions/semester";
import { CommitteeTable } from "@/components/officer/committee-table";
import { ActionForm } from "@/components/ui/action-form";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonLink, ColumnChart, DataTable, EmptyState, Metric, MetricGroup, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { reportStage } from "@/lib/awareness/labels";
import { hours, monthName, plural, shortDate } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";
import { loadPack } from "@/lib/report-pack";
import { PACK_NOTES, periodText, shortName } from "@/lib/report-pack-model";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Report pack | SCOS" };

const TONES = { accepted: "accepted", submitted: "submitted", returned: "returned" } as const;

export default async function OfficerReportPage({ searchParams }: PageProps<"/officer/report">) {
  const [officer, params, supabase] = await Promise.all([requireOfficerProfile(), searchParams, createClient()]);
  if (officer.platform_role !== "officer") redirect("/officer");

  const loaded = await loadPack(supabase, params).catch((error) => {
    console.error("[report pack]", error);
    return null;
  });
  if (!loaded) {
    return (
      <>
        <PageHeader title="Report pack" description="The whole semester in one document." />
        <Section title="The figures could not be read">
          <EmptyState title="Try again in a moment">Nothing is shown because some figures did not load, and a report with gaps would mislead.</EmptyState>
        </Section>
      </>
    );
  }
  const { pack, semester, problem } = loaded;
  const { totals, period } = pack;
  const isSemester = period.from === semester.from && period.to === semester.to;
  const file = (format: "pdf" | "xlsx") => `/api/exports/report-pack?${new URLSearchParams({ from: period.from, to: period.to, format })}`;
  const reports = new Map((pack.awareness.at(-1)?.rows ?? []).map((r) => [r.committeeId, r.stageKey in TONES ? r.stageKey : r.stageKey === "not_started" ? "" : "draft"]));

  return (
    <>
      <PageHeader
        title="Report pack"
        description="Every committee's semester in one document, ready to share with the university. What you see here is what goes in the file."
        actions={
          pack.committees.length ? (
            <>
              <ButtonLink href={file("xlsx")} variant="secondary" prefetch={false}>
                <Download className="size-4" aria-hidden /> Excel
              </ButtonLink>
              <ButtonLink href={file("pdf")} prefetch={false}>
                <Download className="size-4" aria-hidden /> Download PDF
              </ButtonLink>
            </>
          ) : null
        }
      />

      <Section id="period" title="Period" description={isSemester ? "The semester now running. Change the dates to report on another." : undefined}>
        <form action="/officer/report" className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[12rem_12rem_auto]">
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="from">First day</Label>
            <Input id="from" name="from" type="date" required className="min-w-0 px-2 sm:px-3" defaultValue={period.from} key={period.from} />
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="to">Last day</Label>
            <Input id="to" name="to" type="date" required className="min-w-0 px-2 sm:px-3" defaultValue={period.to} key={period.to} />
          </div>
          <div className="col-span-2 flex gap-2 sm:col-span-1">
            <WButton type="submit" variant="secondary">Show</WButton>
            {isSemester ? null : (
              <ButtonLink href="/officer/report" variant="quiet">
                This semester
              </ButtonLink>
            )}
          </div>
        </form>
        {problem ? (
          <p role="alert" className="text-[0.8125rem] text-neg">
            {problem} This semester is shown instead.
          </p>
        ) : null}
      </Section>

      {pack.committees.length === 0 ? (
        <Section title={periodText(period)}>
          <EmptyState title="No records in this period">Choose dates when committees were meeting and logging service.</EmptyState>
        </Section>
      ) : (
        <>
          <Section id="glance" title={periodText(period)} description={pack.running ? "So far: this period is still running, so the figures will move." : "This period has ended."}>
            <MetricGroup>
              <Metric label="Service hours claimed" value={hours(totals.minutes_claimed)} size="lg" className="col-span-2" context={`${hours(totals.minutes_reviewed)} h reviewed by IOU, ${hours(totals.minutes_sent - totals.minutes_reviewed)} h waiting there`} />
              <Metric label="Members" value={totals.members} context={`${totals.members_on_track} reached 10 h and 60% attendance`} />
              <Metric label="Attendance" value={pack.attendance} unit={pack.attendance === null ? undefined : "%"} context={`${plural(totals.meetings_held, "meeting")} held`} />
              <Metric label="With evidence" value={pack.evidence} unit={pack.evidence === null ? undefined : "%"} context={`of ${plural(totals.logs, "log")}`} />
            </MetricGroup>
          </Section>

          <div className="grid gap-x-4 xl:grid-cols-2">
            <Section id="months" title="Hours each month">
              <ColumnChart
                caption="Hours claimed, all committees"
                groups={pack.months.map((m) => ({ label: monthName(m.month), values: { h: Math.round(m.minutes_claimed / 60) } }))}
                series={[{ key: "h", label: "Hours claimed", color: "var(--chart-1)" }]}
                format={(n) => `${Math.round(n)} h`}
                height={210}
              />
            </Section>
            <Section id="kinds" title="What the service was">
              <ul role="list" className="grid gap-3.5">
                {pack.kinds.map((k) => (
                  <li key={k.label} className="grid gap-1.5">
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-ink-2">{k.label}</span>
                      <span className="num text-ink">
                        {hours(k.minutes)} h <span className="text-ink-3">{k.share}%</span>
                      </span>
                    </span>
                    <span className="h-2 rounded-full bg-surface-2" aria-hidden>
                      <span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(k.minutes / Math.max(1, pack.kinds[0]!.minutes)) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          <Section id="committees" title="Committees compared" description="Those who need help come first.">
            <CommitteeTable parts={pack.falling?.byCommittee} items={pack.committees} reports={reports} />
            {pack.silent.length ? <p className="text-[0.8125rem] text-ink-3">No members or records in this period: {pack.silent.join(", ")}.</p> : null}
          </Section>

          {pack.awareness.map((a) => (
            <Section key={a.title} id="awareness" title={a.title} description={a.deadline ? `Reports due ${shortDate(a.deadline)}` : undefined}>
              <DataTable
                caption={`${a.title} reports`}
                columns={[{ label: "Committee" }, { label: "Report" }, { label: "Sent in", align: "right" }, { label: "Activities", align: "right" }, { label: "Members involved", align: "right" }, { label: "People reached (estimate)", align: "right" }]}
                rows={a.rows.map((r) => ({
                  key: r.committeeId,
                  cells: [
                    shortName(r.committee),
                    <StatusChip key="s" label={r.late ? `${r.stage}, late` : r.stage} tone={r.late ? "warn" : r.stageKey in TONES ? reportStage(r.stageKey, null).tone : "neutral"} />,
                    r.submittedAt ? shortDate(r.submittedAt) : "Not sent",
                    r.activities ?? "Not given",
                    r.people ?? "Not given",
                    r.reach?.toLocaleString("en-GB") ?? "Not given",
                  ],
                }))}
              />
            </Section>
          ))}

          <Section id="file" title="Keep a copy" description="Saves the PDF and the spreadsheet as they stand today, for every officer to find in Documents.">
            <ActionForm action={fileReportPack}>
              <input type="hidden" name="from" value={period.from} />
              <input type="hidden" name="to" value={period.to} />
              <FormSubmitButton variant="outline" pendingLabel="Filing...">File a copy</FormSubmitButton>
            </ActionForm>
          </Section>

          <Section id="notes" title="How this is counted" description="Printed in every copy.">
            <ul className="grid max-w-[75ch] list-disc gap-1.5 pl-5 text-[0.8125rem] text-ink-2">
              {PACK_NOTES.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </>
  );
}
