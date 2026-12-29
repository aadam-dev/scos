import Link from "@/components/workspace/link";
import { Bell, CalendarPlus, FileSpreadsheet, HeartHandshake, Scale } from "lucide-react";
import { extendAwarenessDeadline, nudgeAwarenessCommittee, openAwarenessCycle } from "@/actions/awareness";
import { AwarenessLive } from "@/components/awareness/awareness-live";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { ago, formatDeadline, isLateReport, relativeDays, reportStage } from "@/lib/awareness/labels";
import type { CycleRow } from "@/lib/awareness/load";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Awareness Month - Officer console" };

type Props = { searchParams: Promise<{ cycle?: string; show?: string }> };

export interface ProgressRow {
  committee_id: string;
  committee_name: string;
  report_id: string | null;
  status: string;
  internal_status: string | null;
  entries: number;
  ready_entries: number;
  images: number;
  contributors: number;
  sections_done: number;
  sections_total: number;
  open_comments: number;
  last_activity_at: string | null;
  submitted_at: string | null;
  deadline: string | null;
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "waiting", label: "Not in yet" },
  { key: "review", label: "To review" },
  { key: "done", label: "Accepted" },
] as const;

export default async function OfficerAwarenessPage({ searchParams }: Props) {
  const officer = await requireOfficerProfile();
  const isOfficer = officer.platform_role === "officer";
  const { cycle: cycleParam, show = "all" } = await searchParams;
  const supabase = await createClient();

  const { data: cycleRows } = await supabase.from("awareness_cycles").select("*").order("created_at", { ascending: false });
  const cycles = (cycleRows ?? []) as CycleRow[];
  const current = cycles.find((c) => c.id === cycleParam) ?? cycles[0];

  const { data: progressRows } = current ? await supabase.rpc("awareness_progress", { p_cycle: current.id }) : { data: [] };
  const rows = (progressRows ?? []) as ProgressRow[];

  const late = (r: ProgressRow) => isLateReport(r);
  const stageOf = (r: ProgressRow) => reportStage(r.status, r.internal_status, r.entries);
  const counts = {
    total: rows.length,
    in: rows.filter((r) => ["submitted", "accepted"].includes(r.status)).length,
    accepted: rows.filter((r) => r.status === "accepted").length,
    review: rows.filter((r) => r.status === "submitted").length,
    working: rows.filter((r) => ["working", "chair_review", "returned"].includes(stageOf(r).key)).length,
    notStarted: rows.filter((r) => stageOf(r).key === "not_started").length,
    late: rows.filter(late).length,
  };
  const shown = rows.filter((r) => {
    if (show === "waiting") return !["submitted", "accepted"].includes(r.status);
    if (show === "review") return r.status === "submitted";
    if (show === "done") return r.status === "accepted";
    return true;
  });
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(current ? { cycle: current.id } : {}), show, ...extra });
    return `/officer/awareness?${p}`;
  };

  return (
    <>
      {current ? <AwarenessLive cycleId={current.id} /> : null}
      <PageHeader
        title="Awareness Month"
        description="Every committee's progress, live. See who is working on their report, who hasn't started, and review what comes in."
        actions={
          current && isOfficer ? (
            <>
              <ButtonLink href={`/officer/awareness/judging?cycle=${current.id}`} variant="secondary">
                <Scale aria-hidden /> Judging
              </ButtonLink>
              <ButtonLink href={`/api/awareness/programme?cycle=${current.id}`} variant="secondary" prefetch={false}>
                <FileSpreadsheet aria-hidden /> Programme summary
              </ButtonLink>
            </>
          ) : null
        }
      />

      {!current ? (
        <Section>
          <EmptyState icon={<HeartHandshake />} title="No cycles yet">
            Open the first Awareness Month below. Every chair is notified.
          </EmptyState>
        </Section>
      ) : (
        <>
          {cycles.length > 1 ? (
            <div className="mt-4 flex flex-wrap gap-2" role="navigation" aria-label="Cycles">
              {cycles.map((c) => (
                <Link
                  key={c.id}
                  href={`/officer/awareness?cycle=${c.id}`}
                  aria-current={c.id === current.id ? "page" : undefined}
                  className={cn("rounded-full border px-3 py-1 text-[0.8125rem]", c.id === current.id ? "border-brand bg-brand-soft text-ink" : "border-line text-ink-2 hover:border-line-strong")}
                >
                  {c.title}
                </Link>
              ))}
            </div>
          ) : null}

          <div className="mt-4 rounded-panel bg-panel p-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-2 pb-2.5">
              <h2 className="text-[1.0625rem] font-medium text-ink">{current.title}</h2>
              <p className="text-[0.8125rem] text-ink-3">
                Due {formatDeadline(current.deadline)}
                {relativeDays(current.deadline) ? ` · ${relativeDays(current.deadline)}` : ""}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {[
                { label: "Submitted", value: `${counts.in} of ${counts.total}` },
                { label: "To review", value: counts.review },
                { label: "Working on it", value: counts.working },
                { label: "Not started", value: counts.notStarted },
                { label: "Late", value: counts.late },
              ].map((m) => (
                <div key={m.label} className="rounded-card bg-surface px-4 py-3 shadow-card">
                  <dt className="text-[0.75rem] text-ink-3">{m.label}</dt>
                  <dd className="num text-[1.5rem] leading-tight text-ink">{m.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <Section
            id="committees"
            title="Committees"
            description="Updates live as committees add evidence and write their reports. Draft content stays private to the committee until they submit."
            actions={
              <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter">
                {FILTERS.map((f) => (
                  <Link key={f.key} href={qs({ show: f.key })} role="tab" aria-selected={show === f.key} className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-[0.8125rem]", show === f.key ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink")}>
                    {f.label}
                  </Link>
                ))}
              </div>
            }
          >
            {shown.length ? (
              <ul className="grid gap-1.5">
                {shown.map((r) => {
                  const stage = stageOf(r);
                  const isLate = late(r);
                  const open = !["submitted", "accepted"].includes(r.status);
                  return (
                    <li key={r.committee_id} className="grid gap-3 rounded-card bg-surface p-4 shadow-card md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:items-center">
                      <div className="grid gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-ink">{r.committee_name}</p>
                          <StatusChip label={stage.label} tone={stage.tone} />
                          {isLate ? <StatusChip label="Late" tone="neg" /> : null}
                        </div>
                        <p className="text-[0.8125rem] text-ink-3">
                          {r.submitted_at ? `Submitted ${new Date(r.submitted_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : r.last_activity_at ? `Last activity ${ago(r.last_activity_at)}` : "No activity yet"}
                          {r.deadline && current.deadline && r.deadline !== current.deadline ? ` · extended to ${formatDeadline(r.deadline)}` : ""}
                        </p>
                      </div>
                      <dl className="grid grid-cols-4 gap-2 text-[0.8125rem]">
                        <Stat label="Entries" value={r.entries} />
                        <Stat label="People" value={r.contributors} />
                        <Stat label="Photos" value={r.images} />
                        <Stat label="Required" value={r.sections_total ? `${r.sections_done}/${r.sections_total}` : "0"} />
                      </dl>
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        {r.report_id && !open ? (
                          <ButtonLink href={`/officer/awareness/${r.report_id}`} size="sm" variant={r.status === "submitted" ? "primary" : "secondary"}>
                            {r.status === "submitted" ? "Review" : "Open"}
                          </ButtonLink>
                        ) : r.report_id && r.status === "returned" ? (
                          <ButtonLink href={`/officer/awareness/${r.report_id}`} size="sm" variant="secondary">
                            Open
                          </ButtonLink>
                        ) : null}
                        {open && isOfficer ? (
                          <>
                            <ActionForm action={nudgeAwarenessCommittee}>
                              <input type="hidden" name="committeeId" value={r.committee_id} />
                              <input type="hidden" name="cycleId" value={current.id} />
                              <WButton size="sm" variant="secondary" type="submit" title="Remind the chair and secretary">
                                <Bell aria-hidden /> Nudge
                              </WButton>
                            </ActionForm>
                            <details className="relative">
                              <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-control px-3 text-[0.8125rem] text-ink-2 hover:bg-surface-2">
                                <CalendarPlus className="size-3.5" aria-hidden /> Extend
                              </summary>
                              <ActionForm action={extendAwarenessDeadline} className="absolute right-0 z-10 mt-1 grid w-60 gap-2 rounded-card border border-line bg-surface p-3 shadow-pop">
                                <input type="hidden" name="committeeId" value={r.committee_id} />
                                <input type="hidden" name="cycleId" value={current.id} />
                                <Label htmlFor={`ext-${r.committee_id}`}>New deadline for {r.committee_name}</Label>
                                <Input id={`ext-${r.committee_id}`} name="deadline" type="date" required className="h-9" />
                                <WButton size="sm" type="submit">
                                  Extend
                                </WButton>
                              </ActionForm>
                            </details>
                          </>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="Nothing here">No committees match this filter.</EmptyState>
            )}
          </Section>
        </>
      )}

      {isOfficer ? (
        <Section id="open" title="Open a new cycle" description="Awareness Month runs twice a year. Every chair is notified when it opens.">
          <ActionForm action={openAwarenessCycle} className="grid gap-3 rounded-card bg-surface p-4 shadow-card sm:grid-cols-3 sm:p-5">
            <div className="sm:col-span-2">
              <Label htmlFor="title">Title</Label>
              <Input id="title" name="title" required placeholder="Awareness Month 2027 (Semester 1)" />
            </div>
            <div>
              <Label htmlFor="theme">Theme (optional)</Label>
              <Input id="theme" name="theme" maxLength={160} />
            </div>
            <div>
              <Label htmlFor="startsOn">Starts</Label>
              <Input id="startsOn" name="startsOn" type="date" required />
            </div>
            <div>
              <Label htmlFor="endsOn">Ends</Label>
              <Input id="endsOn" name="endsOn" type="date" required />
            </div>
            <div>
              <Label htmlFor="deadline">Report deadline</Label>
              <Input id="deadline" name="deadline" type="datetime-local" required />
            </div>
            <fieldset className="grid gap-1.5 text-[0.875rem] text-ink-2 sm:col-span-3">
              <legend className="sr-only">Options</legend>
              <label className="flex items-center gap-2">
                <input type="hidden" name="allowIndividual" value="off" />
                <input type="checkbox" name="allowIndividual" value="on" defaultChecked className="size-4 accent-[var(--brand)]" />
                Members can add individual outreach as well as team activities
              </label>
              <label className="flex items-center gap-2">
                <input type="hidden" name="photoConsentRequired" value="off" />
                <input type="checkbox" name="photoConsentRequired" value="on" defaultChecked className="size-4 accent-[var(--brand)]" />
                Photos of people need confirmed consent before they appear in a report
              </label>
              {cycles[0] ? (
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="copyFrom" value={cycles[0].id} defaultChecked className="size-4 accent-[var(--brand)]" />
                  Use the same report sections as {cycles[0].title}
                </label>
              ) : null}
            </fieldset>
            <div className="sm:col-span-3">
              <WButton type="submit">Open cycle</WButton>
            </div>
          </ActionForm>
        </Section>
      ) : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[0.6875rem] text-ink-3">{label}</dt>
      <dd className="num text-ink">{value}</dd>
    </div>
  );
}
