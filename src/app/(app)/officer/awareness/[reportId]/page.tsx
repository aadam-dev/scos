import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { reviewAwarenessReport } from "@/actions/awareness";
import { HistorySection } from "@/components/audit/history-section";
import { CommentThread, type ThreadComment } from "@/components/awareness/comment-thread";
import { ReportReader } from "@/components/awareness/report-reader";
import { RichText } from "@/components/awareness/rich-text";
import { ActionForm } from "@/components/ui/action-form";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, StatusChip, WButton } from "@/components/workspace";
import { composeReport } from "@/lib/awareness/compose";
import { formatDeadline, reportStage } from "@/lib/awareness/labels";
import { loadReportContext, personName, toReportInput, type CycleRow } from "@/lib/awareness/load";
import { diffVersions, type VersionSnapshot } from "@/lib/awareness/versions";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Review Awareness report - Officer console" };

export default async function OfficerAwarenessReviewPage({ params }: PageProps<"/officer/awareness/[reportId]">) {
  const officer = await requireOfficerProfile();
  const { reportId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) notFound();
  const supabase = await createClient();

  const { data: report } = await supabase.from("awareness_reports").select("id, cycle_id, committee_id").eq("id", reportId).maybeSingle();
  if (!report) notFound();
  const { data: cycle } = await supabase.from("awareness_cycles").select("*").eq("id", report.cycle_id).maybeSingle();
  if (!cycle) notFound();

  const ctx = await loadReportContext(supabase, cycle as CycleRow, report.committee_id);
  if (!ctx?.report) notFound();
  const r = ctx.report;
  const model = composeReport(toReportInput(ctx));
  const stage = reportStage(r.status, r.internal_status, ctx.entries.length);
  const isOfficer = officer.platform_role === "officer";

  const { data: versionRows } = await supabase
    .from("awareness_report_versions")
    .select("version, status, snapshot, created_at, created_by")
    .eq("report_id", r.id)
    .order("version", { ascending: false })
    .limit(10);
  const versions = (versionRows ?? []) as { version: number; status: string; snapshot: VersionSnapshot; created_at: string; created_by: string | null }[];
  const diff = versions.length > 1 ? diffVersions(versions[1].snapshot, versions[0].snapshot) : null;

  const commentsFor = (key: string): ThreadComment[] =>
    ctx.comments
      .filter((c) => c.section_key === key && !c.parent_id)
      .map((c) => ({
        id: c.id,
        authorName: personName(ctx, c.author_id),
        fromOfficer: c.from_officer,
        body: c.body,
        createdAt: c.created_at,
        resolved: Boolean(c.resolved_at),
        mine: c.author_id === officer.id,
      }));
  const people = ctx.members.filter((m) => ["chair", "secretary"].includes(m.role)).map((m) => ({ id: m.id, name: m.full_name }));

  // With nothing to show beside it, the decision takes the full width.
  const besides = Boolean(diff || r.officer_notes);

  return (
    <>
      <PageHeader
        title={ctx.committee.name}
        back={{ href: `/officer/awareness?cycle=${cycle.id}`, label: "All committees" }}
        meta={<span>{cycle.title}</span>}
        description={
          r.submitted_at
            ? `Submitted ${new Date(r.submitted_at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}${r.chair_approved_by ? `, signed off by ${personName(ctx, r.chair_approved_by)}` : ""}.`
            : undefined
        }
        actions={
          <>
            <StatusChip label={stage.label} tone={stage.tone} />
            <ButtonLink href={`/api/awareness/reports/${r.id}/pdf`} variant="secondary" prefetch={false}>
              <FileDown aria-hidden /> PDF
            </ButtonLink>
          </>
        }
      />

      <div className={cn("mt-4 grid gap-3", besides && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        {besides ? (
        <div className="grid content-start gap-3">
          {diff ? (
            <div className="rounded-panel bg-panel p-1.5">
              <p className="px-3 pt-2 pb-2 text-sm font-semibold text-ink">Changed since version {versions[1].version}</p>
              <div className="grid gap-1.5 rounded-card bg-surface p-4 text-[0.875rem] text-ink-2 shadow-card">
                {diff.changedSections.length ? <p>Rewritten: {diff.changedSections.join(", ")}</p> : null}
                {diff.addedEntries.length ? <p>New evidence: {diff.addedEntries.join(", ")}</p> : null}
                {diff.updatedEntries.length ? <p>Updated evidence: {diff.updatedEntries.join(", ")}</p> : null}
                {diff.removedEntries.length ? <p>Removed: {diff.removedEntries.join(", ")}</p> : null}
                {!diff.changedSections.length && !diff.addedEntries.length && !diff.updatedEntries.length && !diff.removedEntries.length ? (
                  <p>No changes to the text or evidence.</p>
                ) : null}
              </div>
            </div>
          ) : null}
          {r.officer_notes ? (
            <div className="rounded-card border border-line bg-surface px-4 py-3 text-[0.875rem]">
              <p className="font-medium text-ink">Your last note to the committee</p>
              <p className="mt-0.5 whitespace-pre-wrap text-ink-2">{r.officer_notes}</p>
            </div>
          ) : null}
        </div>
        ) : null}

        <aside className="rounded-panel bg-panel p-1.5" aria-label="Review">
          <div className={cn("grid gap-3 rounded-card bg-surface p-4 shadow-card", !besides && "lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-6")}>
            {r.status === "submitted" && isOfficer ? (
              <ActionForm action={reviewAwarenessReport} className="grid gap-2">
                <input type="hidden" name="reportId" value={r.id} />
                <p className="text-sm font-semibold text-ink">Your decision</p>
                <Textarea name="note" rows={3} placeholder="Note for the committee (needed when returning)" aria-label="Note for the committee" />
                <div className="flex flex-wrap gap-2">
                  <WButton type="submit" name="decision" value="accept" size="sm">
                    Accept
                  </WButton>
                  <WButton type="submit" name="decision" value="return" size="sm" variant="secondary">
                    Return for changes
                  </WButton>
                </div>
                <p className="text-[0.75rem] text-ink-3">Returning sends it back to the committee; it needs a fresh sign-off from their chair.</p>
              </ActionForm>
            ) : (
              <p className="text-[0.875rem] text-ink-2">
                {r.status === "accepted" ? "Accepted." : r.status === "returned" ? "Returned to the committee. It comes back here when they resubmit." : "Not submitted yet."}
              </p>
            )}
            <div className={cn("grid content-start gap-1 border-t border-line pt-3 text-[0.8125rem]", !besides && "lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6")}>
              <p className="font-medium text-ink">Filed copies</p>
              {versions.length ? (
                <ul className="grid gap-0.5 text-ink-3">
                  {versions.map((v) => (
                    <li key={v.version}>
                      Version {v.version} · {new Date(v.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink-3">No versions filed.</p>
              )}
              <p className="text-ink-3">Deadline {formatDeadline(r.deadline_override ?? cycle.deadline)}</p>
            </div>
          </div>
        </aside>
      </div>

      <div className="mt-4">
        <ReportReader
          model={model}
          sectionExtras={(s) => (
            <div className="grid gap-3">
              <RichText body={s.body} />
              <CommentThread reportId={r.id} sectionKey={s.key} comments={commentsFor(s.key)} people={people} canComment={isOfficer} />
            </div>
          )}
        />
      </div>
      <HistorySection id={r.id} title={cycle.title} />
    </>
  );
}
