import Link from "@/components/workspace/link";
import { HeartHandshake, Tag } from "lucide-react";
import { answerAwarenessTag, deleteAwarenessEntry } from "@/actions/awareness-builder";
import { AwarenessLive } from "@/components/awareness/awareness-live";
import { EvidenceForm, type EntryDraft } from "@/components/awareness/evidence-form";
import { ActionForm } from "@/components/ui/action-form";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { ENTRY_STATUS, formatDeadline, relativeDays, reportStage } from "@/lib/awareness/labels";
import { currentCycle, loadReportContext, personName, type EntryRow, type ReportContext } from "@/lib/awareness/load";
import { ENTRY_KINDS } from "@/lib/awareness/template";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Awareness Month - SCOS" };

export default async function AwarenessPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const cycle = await currentCycle(supabase);

  if (!cycle) {
    return (
      <>
        <PageHeader title="Awareness Month" description="Collect the committee's outreach and promotion evidence, then build the report together." />
        <Section>
          <EmptyState icon={<HeartHandshake />} title="No Awareness Month is open">
            The IOU SC Officers open a cycle twice a year. You&apos;ll be notified when it starts.
          </EmptyState>
        </Section>
      </>
    );
  }

  const ctx = await loadReportContext(supabase, cycle, profile.committee_id);
  if (!ctx) return null;
  const deadline = ctx.report?.deadline_override ?? cycle.deadline;
  const editable = !ctx.report || ["draft", "returned"].includes(ctx.report.status);
  const stage = reportStage(ctx.report?.status, ctx.report?.internal_status, ctx.entries.length);
  const teammates = ctx.members.map((m) => ({ id: m.id, name: m.full_name }));

  const mine = ctx.entries.filter((e) => e.author_id === profile.id);
  const taggedIn = ctx.entries.filter((e) => e.author_id !== profile.id && ctx.tags.some((t) => t.entry_id === e.id && t.profile_id === profile.id));

  return (
    <>
      <AwarenessLive cycleId={cycle.id} committeeId={profile.committee_id} />
      <PageHeader
        title="Awareness Month"
        meta={<span>{cycle.title}</span>}
        description="Add what you did: team activities, your own outreach, and promotion posts, with photos or screenshots as proof. It all flows into the committee's report."
        actions={
          <ButtonLink href="/awareness/report" variant="secondary">
            Open the report
          </ButtonLink>
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel bg-panel px-4 py-3 text-[0.875rem]">
        <StatusChip label={stage.label} tone={stage.tone} />
        <span className="text-ink-2">
          Due {formatDeadline(deadline)}
          {relativeDays(deadline) ? <span className="text-ink-3"> · {relativeDays(deadline)}</span> : null}
        </span>
        <span className="text-ink-3">
          {ctx.entries.length} entr{ctx.entries.length === 1 ? "y" : "ies"} from {new Set(ctx.entries.map((e) => e.author_id)).size} member
          {new Set(ctx.entries.map((e) => e.author_id)).size === 1 ? "" : "s"} so far
        </span>
        {cycle.theme ? <span className="text-ink-3">Theme: {cycle.theme}</span> : null}
      </div>

      {editable ? (
        <Section id="add" title="Add evidence" description="One entry per activity or post. Add as many photos as you need.">
          <div className="rounded-card bg-surface p-4 shadow-card sm:p-5">
            <EvidenceForm
              cycleId={cycle.id}
              teammates={teammates}
              meId={profile.id}
              allowIndividual={cycle.allow_individual}
              consentRequired={cycle.photo_consent_required}
            />
          </div>
        </Section>
      ) : (
        <Section>
          <EmptyState title={ctx.report?.status === "accepted" ? "The report was accepted" : "The report is with the IOU SC Officers"}>
            Evidence can&apos;t be added while it&apos;s with them. If they return it for changes, you can add more.
          </EmptyState>
        </Section>
      )}

      <Section id="mine" title="My contributions" description="What you've added, and whether it's in the report.">
        {mine.length ? (
          <ul className="grid gap-2">
            {mine.map((e) => (
              <EntryCard key={e.id} entry={e} ctx={ctx} editable={editable} meId={profile.id} teammates={teammates} />
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing added yet">Your entries appear here once you save them.</EmptyState>
        )}
      </Section>

      <Section id="tagged" title="Tagged by teammates" description="Confirm you took part so you're credited, or ask to be taken off.">
        {taggedIn.length ? (
          <ul className="grid gap-2">
            {taggedIn.map((e) => {
              const tag = ctx.tags.find((t) => t.entry_id === e.id && t.profile_id === profile.id);
              return (
                <li key={e.id} id={`entry-${e.id.slice(0, 8)}`} className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4 shadow-card">
                  <div className="grid gap-0.5">
                    <p className="font-medium text-ink">{e.title}</p>
                    <p className="text-[0.8125rem] text-ink-3">
                      Added by {personName(ctx, e.author_id)} · {ENTRY_KINDS[e.kind].label}
                    </p>
                  </div>
                  {tag?.confirmed === true ? (
                    <StatusChip label="You confirmed" tone="pos" />
                  ) : tag?.confirmed === false ? (
                    <StatusChip label="You declined" tone="neutral" />
                  ) : (
                    <div className="flex gap-2">
                      <ActionForm action={answerAwarenessTag}>
                        <input type="hidden" name="entryId" value={e.id} />
                        <input type="hidden" name="answer" value="confirm" />
                        <WButton size="sm" type="submit">
                          I took part
                        </WButton>
                      </ActionForm>
                      <ActionForm action={answerAwarenessTag}>
                        <input type="hidden" name="entryId" value={e.id} />
                        <input type="hidden" name="answer" value="decline" />
                        <WButton size="sm" variant="secondary" type="submit">
                          Not me
                        </WButton>
                      </ActionForm>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<Tag />} title="No tags yet">
            When a teammate tags you in their evidence, it shows up here.
          </EmptyState>
        )}
      </Section>

      <p className="mt-6 text-[0.8125rem] text-ink-3">
        The chair or secretary curates the report. See it on <Link href="/awareness/report" className="text-brand hover:underline">Our report</Link>.
      </p>
    </>
  );
}

function EntryCard({
  entry,
  ctx,
  editable,
  meId,
  teammates,
}: {
  entry: EntryRow;
  ctx: ReportContext;
  editable: boolean;
  meId: string;
  teammates: { id: string; name: string }[];
}) {
  const status = ENTRY_STATUS[entry.status];
  const images = ctx.images.filter((d) => d.entity_id === entry.id);
  const tags = ctx.tags.filter((t) => t.entry_id === entry.id);
  const draft: EntryDraft = {
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    happenedOn: entry.happened_on,
    description: entry.description,
    place: entry.place,
    platform: entry.platform,
    reachEstimate: entry.reach_estimate,
    status: entry.status,
    tags: tags.map((t) => t.profile_id),
    images: images.map((d) => ({ id: d.id, caption: d.caption, showsPeople: d.shows_people, consentConfirmed: d.consent_confirmed })),
  };
  return (
    <li id={`entry-${entry.id.slice(0, 8)}`} className="scroll-mt-20 rounded-card bg-surface shadow-card">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4">
          <div className="grid gap-0.5">
            <p className="font-medium text-ink">{entry.title}</p>
            <p className="text-[0.8125rem] text-ink-3">
              {ENTRY_KINDS[entry.kind].label} · {images.length} photo{images.length === 1 ? "" : "s"}
              {tags.length ? ` · with ${tags.map((t) => personName(ctx, t.profile_id)).join(", ")}` : ""}
            </p>
            {entry.status === "excluded" && entry.exclude_reason ? (
              <p className="text-[0.8125rem] text-warn">Left out: {entry.exclude_reason}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <StatusChip label={status.label} tone={status.tone} />
            {editable ? <span className="text-[0.8125rem] text-brand group-open:hidden">Edit</span> : null}
          </div>
        </summary>
        {editable ? (
          <div className="grid gap-4 border-t border-line p-4">
            <EvidenceForm
              cycleId={ctx.cycle.id}
              teammates={teammates}
              meId={meId}
              allowIndividual={ctx.cycle.allow_individual}
              consentRequired={ctx.cycle.photo_consent_required}
              initial={draft}
            />
            {entry.status !== "included" ? (
              <ActionForm action={deleteAwarenessEntry} className="border-t border-line pt-3">
                <input type="hidden" name="id" value={entry.id} />
                <WButton size="sm" variant="quiet" type="submit" className="text-neg">
                  Delete this entry
                </WButton>
              </ActionForm>
            ) : null}
          </div>
        ) : null}
      </details>
    </li>
  );
}
