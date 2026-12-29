import { SafeForm } from "@/components/ui/safe-form";
import { MoneyFields } from "@/components/money/money-fields";
import { committeeRates } from "@/lib/rates";
import type { Rate } from "@/lib/money";
import { ArrowDown, ArrowUp, CheckCircle2, CircleAlert, FileDown, HeartHandshake } from "lucide-react";
import { chairDecision, curateAwarenessEntry, ensureAwarenessReport, requestChairReview, saveAwarenessFunds, takeBackReport } from "@/actions/awareness-builder";
import { AwarenessLive } from "@/components/awareness/awareness-live";
import { CommentThread, type ThreadComment } from "@/components/awareness/comment-thread";
import { PresenceBar, PresenceProvider } from "@/components/awareness/presence";
import { ReportReader } from "@/components/awareness/report-reader";
import { RichText } from "@/components/awareness/rich-text";
import { SectionEditor } from "@/components/awareness/section-editor";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { reportChecklist } from "@/lib/awareness/checklist";
import { composeReport } from "@/lib/awareness/compose";
import { formatDeadline, relativeDays, reportStage } from "@/lib/awareness/labels";
import { canSignOff, currentCycle, isCurator, loadReportContext, NOBODY_TO_SIGN, someoneElseSigns, openCommentCount, personName, toReportInput, type ReportContext } from "@/lib/awareness/load";
import { lockHolder } from "@/lib/awareness/locks";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Our Awareness report - SCOS" };

export default async function AwarenessReportPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const cycle = await currentCycle(supabase);
  if (!cycle) {
    return (
      <>
        <PageHeader title="Our Awareness report" />
        <Section>
          <EmptyState icon={<HeartHandshake />} title="No Awareness Month is open">
            The report opens when the IOU SC Officers start a cycle.
          </EmptyState>
        </Section>
      </>
    );
  }

  await ensureAwarenessReport(cycle.id);
  const ctx = await loadReportContext(supabase, cycle, profile.committee_id);
  if (!ctx?.report) {
    return (
      <>
        <PageHeader title="Our Awareness report" />
        <Section>
          <EmptyState title="The report couldn't be opened">Reload the page. If it keeps happening, tell the chair or secretary.</EmptyState>
        </Section>
      </>
    );
  }

  const report = ctx.report;
  const rates = await committeeRates(supabase, profile.committee_id);
  const model = composeReport(toReportInput(ctx));
  const openComments = openCommentCount(ctx);
  const check = reportChecklist(model, openComments);
  const curator = isCurator(profile);
  const signer = canSignOff(profile, report);
  const editable = report.status === "draft" || report.status === "returned";
  const stage = reportStage(report.status, report.internal_status, ctx.entries.length);
  const deadline = report.deadline_override ?? cycle.deadline;
  const people = ctx.members.map((m) => ({ id: m.id, name: m.full_name }));
  const sectionsByKey = new Map(ctx.sections.map((s) => [s.key, s]));
  const leftOut = ctx.entries.filter((e) => e.status === "excluded");
  const drafts = ctx.entries.filter((e) => e.status === "draft");

  const commentsFor = (key: string): ThreadComment[] =>
    ctx.comments
      .filter((c) => c.section_key === key && !c.parent_id)
      .map((c) => ({
        id: c.id,
        authorName: c.from_officer && !ctx.people.has(c.author_id) ? "IOU SC Officer" : personName(ctx, c.author_id),
        fromOfficer: c.from_officer,
        body: c.body,
        createdAt: c.created_at,
        resolved: Boolean(c.resolved_at),
        mine: c.author_id === profile.id,
      }));

  return (
    <PresenceProvider reportId={report.id} me={{ id: profile.id, name: profile.full_name }}>
      <AwarenessLive cycleId={cycle.id} committeeId={profile.committee_id} />
      <PageHeader
        title="Our Awareness report"
        back={{ href: "/awareness", label: "Evidence" }}
        meta={<span>{cycle.title}</span>}
        description="Built from everyone's evidence. Write the narrative sections together, resolve comments, then the chair signs it off and it goes to the IOU SC Officers."
        actions={
          <>
            <PresenceBar />
            <ButtonLink href={`/api/awareness/reports/${report.id}/pdf`} variant="secondary" prefetch={false}>
              <FileDown aria-hidden /> PDF
            </ButtonLink>
          </>
        }
      />

      <div className="mt-4 grid gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel bg-panel px-4 py-3 text-[0.875rem]">
          <StatusChip label={stage.label} tone={stage.tone} />
          <span className="text-ink-2">
            Due {formatDeadline(deadline)}
            {relativeDays(deadline) ? <span className="text-ink-3"> · {relativeDays(deadline)}</span> : null}
          </span>
          {report.version ? <span className="text-ink-3">Version {report.version}</span> : null}
          {openComments ? <span className="text-ink-3">{openComments} open comment{openComments === 1 ? "" : "s"}</span> : null}
        </div>
        <SignOffPanel ctx={ctx} check={check} curator={curator} signer={signer} editable={editable} meId={profile.id} />
      </div>

      {report.status === "returned" && report.officer_notes ? (
        <Notice tone="warn" title="Returned by the IOU SC Officers">
          {report.officer_notes}
        </Notice>
      ) : null}
      {report.chair_review_note && report.internal_status === "compiling" ? (
        <Notice tone="warn" title={`The chair asked for changes`}>
          {report.chair_review_note}
        </Notice>
      ) : null}

      <div className="mt-4">
        <ReportReader
          model={model}
          sectionExtras={(s) => {
            const row = sectionsByKey.get(s.key);
            if (!row) return <RichText body={s.body} />;
            const holder = lockHolder(row);
            return (
              <div className="grid gap-3">
                {s.source === "funds" && editable && (curator || profile.position === "treasurer") ? (
                  <FundsForm reportId={report.id} funds={model.figures} rates={rates} />
                ) : null}
                {editable ? (
                  <SectionEditor
                    sectionId={row.id}
                    sectionKey={row.key}
                    body={row.body}
                    hint={row.hint}
                    canEdit={editable}
                    holderName={holder && holder !== profile.id ? personName(ctx, holder) : null}
                    lockedByMe={holder === profile.id}
                    meId={profile.id}
                  />
                ) : (
                  <RichText body={row.body} />
                )}
                <CommentThread reportId={report.id} sectionKey={row.key} comments={commentsFor(row.key)} people={people} canComment />
              </div>
            );
          }}
          entryExtras={
            curator && editable
              ? (e) => (
                  <div className="flex items-center gap-1">
                    <CurateButton id={e.id} action="up" label="Move up" icon={<ArrowUp className="size-3.5" aria-hidden />} />
                    <CurateButton id={e.id} action="down" label="Move down" icon={<ArrowDown className="size-3.5" aria-hidden />} />
                    <details className="relative">
                      <summary className="cursor-pointer list-none rounded-control px-2 py-1 text-[0.8125rem] text-ink-3 hover:bg-surface-2 hover:text-ink">Leave out</summary>
                      <ActionForm action={curateAwarenessEntry} className="absolute right-0 z-10 mt-1 grid w-64 gap-2 rounded-card border border-line bg-surface p-3 shadow-pop">
                        <input type="hidden" name="id" value={e.id} />
                        <input type="hidden" name="action" value="exclude" />
                        <label className="text-[0.8125rem] text-ink-2" htmlFor={`why-${e.id}`}>
                          Why? The member sees this.
                        </label>
                        <Input id={`why-${e.id}`} name="reason" required maxLength={300} placeholder="Duplicate of the school visit" className="h-9" />
                        <WButton size="sm" type="submit">
                          Leave out
                        </WButton>
                      </ActionForm>
                    </details>
                  </div>
                )
              : undefined
          }
        />
      </div>

      {curator && (leftOut.length || drafts.length) ? (
        <Section id="curation" title="Not in the report" description="Drafts appear once their author marks them ready. Left-out evidence can be put back.">
          <ul className="grid gap-2">
            {[...leftOut, ...drafts].map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-3.5 shadow-card">
                <div className="grid gap-0.5">
                  <p className="font-medium text-ink">{e.title}</p>
                  <p className="text-[0.8125rem] text-ink-3">
                    {personName(ctx, e.author_id)} · {e.status === "draft" ? "Still a draft" : `Left out: ${e.exclude_reason ?? "no reason given"}`}
                  </p>
                </div>
                {e.status === "excluded" && editable ? (
                  <ActionForm action={curateAwarenessEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="action" value="restore" />
                    <WButton size="sm" variant="secondary" type="submit">
                      Put back
                    </WButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </PresenceProvider>
  );
}

function Notice({ tone, title, children }: { tone: "warn" | "pos"; title: string; children: React.ReactNode }) {
  return (
    <div role="note" className={`mt-3 rounded-card border px-4 py-3 text-[0.875rem] ${tone === "warn" ? "border-warn/30 bg-warn-tint" : "border-pos/30 bg-pos-tint"}`}>
      <p className="font-medium text-ink">{title}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-ink-2">{children}</p>
    </div>
  );
}

function CurateButton({ id, action, label, icon }: { id: string; action: string; label: string; icon: React.ReactNode }) {
  return (
    <SafeForm action={async (fd: FormData) => {
      "use server";
      await curateAwarenessEntry(fd);
    }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button type="submit" aria-label={label} title={label} className="grid size-7 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink">
        {icon}
      </button>
    </SafeForm>
  );
}

function FundsForm({ reportId, funds, rates }: { reportId: string; funds: { fundsCollected: number; fundsSpent: number }; rates: Rate[] }) {
  return (
    <ActionForm action={saveAwarenessFunds} className="grid gap-3 rounded-card border border-line p-3 sm:p-4">
      <input type="hidden" name="reportId" value={reportId} />
      <MoneyFields
        rates={rates}
        fields={[
          { name: "collected", label: "Raised", defaultValue: funds.fundsCollected },
          { name: "spent", label: "Spent", defaultValue: funds.fundsSpent },
        ]}
      />
      <WButton size="sm" variant="secondary" type="submit" className="justify-self-start">
        Save funds
      </WButton>
    </ActionForm>
  );
}

function SignOffPanel({
  ctx,
  check,
  curator,
  signer,
  editable,
  meId,
}: {
  meId: string;
  ctx: ReportContext;
  check: ReturnType<typeof reportChecklist>;
  curator: boolean;
  signer: boolean;
  editable: boolean;
}) {
  const report = ctx.report!;
  const blocking = check.items.filter((i) => !i.ok && i.blocking);
  const advice = check.items.filter((i) => !i.ok && !i.blocking);

  return (
    <aside className="rounded-panel bg-panel p-1.5" aria-label="Sign-off">
      <div className="grid gap-3 rounded-card bg-surface p-4 shadow-card">
        <p className="text-sm font-semibold text-ink">Before it goes to the officers</p>
        <ul className="grid gap-x-6 gap-y-1.5 text-[0.8125rem] sm:grid-cols-2 xl:grid-cols-3">
          {check.items.map((i) => (
            <li key={i.key} className="flex items-start gap-2">
              {i.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-pos" aria-hidden />
              ) : (
                <CircleAlert className={`mt-0.5 size-4 shrink-0 ${i.blocking ? "text-neg" : "text-warn"}`} aria-hidden />
              )}
              <span className={i.ok ? "text-ink-3" : "text-ink-2"}>
                <span className="sr-only">{i.ok ? "Done: " : i.blocking ? "To do: " : "Note: "}</span>
                {i.label}
                {!i.ok && i.detail ? <span className="block text-ink-3">{i.detail}</span> : null}
              </span>
            </li>
          ))}
        </ul>

        {!editable ? (
          <p className="text-[0.8125rem] text-ink-2">
            {report.status === "accepted" ? "Accepted by the IOU SC Officers." : "With the IOU SC Officers for review."}
            {report.chair_approved_by ? ` Signed off by ${personName(ctx, report.chair_approved_by)}.` : ""}
          </p>
        ) : report.internal_status === "chair_review" ? (
          signer ? (
            <ActionForm action={chairDecision} className="grid gap-2">
              <p className="text-[0.8125rem] text-ink-2">
                {personName(ctx, report.prepared_by)} sent this for your sign-off. Approving sends it to the IOU SC Officers.
              </p>
              <Textarea name="note" rows={2} placeholder="Note for the team (needed if you ask for changes)" aria-label="Note for the team" />
              <div className="flex flex-wrap gap-2">
                <WButton type="submit" name="decision" value="approve" size="sm" disabled={!check.ready}>
                  Approve and submit
                </WButton>
                <WButton type="submit" name="decision" value="return" size="sm" variant="secondary">
                  Ask for changes
                </WButton>
              </div>
            </ActionForm>
          ) : (
            <div className="text-[0.8125rem] text-ink-2">
              Waiting for the chair to sign off.
              {report.prepared_by === meId ? " You sent it, so someone else at chair level approves it." : ""}
              {curator ? (
                <ActionForm action={takeBackReport} className="mt-2">
                  <WButton type="submit" size="sm" variant="secondary">Take it back</WButton>
                </ActionForm>
              ) : null}
            </div>
          )
        ) : curator && !someoneElseSigns(meId, ctx.people) ? (
          <p className="text-[0.8125rem] text-ink-2">{NOBODY_TO_SIGN}</p>
        ) : curator ? (
          <ActionForm action={requestChairReview} className="grid gap-2">
            <WButton type="submit" size="sm" className="w-fit" disabled={!check.ready}>
              Send to the chair for sign-off
            </WButton>
            {blocking.length ? (
              <p className="text-[0.75rem] text-ink-3">Finish the items marked in red first.</p>
            ) : advice.length ? (
              <p className="text-[0.75rem] text-ink-3">The amber items won&apos;t stop you, but check them.</p>
            ) : null}
          </ActionForm>
        ) : (
          <p className="text-[0.8125rem] text-ink-3">The chair or secretary sends the report for sign-off once it&apos;s ready.</p>
        )}
      </div>
    </aside>
  );
}
