import { redirect } from "next/navigation";
import { ClipboardList, Download, Plus } from "lucide-react";
import { AddEvidence } from "@/components/activities/add-evidence";
import { RemoveLog } from "@/components/activities/remove-log";
import { Alert } from "@/components/ui/alert";
import { HistoryButton } from "@/components/audit/history-button";
import { Bullet, ButtonLink, DataList, DataRow, EmptyState, PageHeader, Section, Segmented, StatusChip } from "@/components/workspace";
import { getMySemesterStats } from "@/lib/data";
import { hours, monthName, plural, shortDate } from "@/lib/dates";
import { myLogs } from "@/lib/home";
import { SEMESTER_TARGET } from "@/content/hours-guide";
import { STAGE, STAGE_ORDER } from "@/lib/log-stages";
import { requireProfile } from "@/lib/profile";

export const metadata = { title: "My logbook | SCOS" };

const FROM = { meeting: "Added from the register", rep_meeting: "Added from check-in", event: "Added from the event", visit: "Added from the visit", activity: "Added by a teammate" } as const;

const SHOW = [
  { key: "all", label: "All" },
  { key: "missing", label: "Evidence missing" },
  { key: "sent", label: "With IOU" },
] as const;

export default async function ActivitiesPage({ searchParams }: PageProps<"/activities">) {
  const profile = await requireProfile();
  if (!profile) redirect("/login");
  const [params, stats, logs] = await Promise.all([searchParams, getMySemesterStats(), myLogs(profile.id)]);
  const show = SHOW.find((s) => s.key === params.show)?.key ?? "all";
  const target = SEMESTER_TARGET;
  const programme = Number(profile.target_hours) || 0;
  const inAll = logs.reduce((n, l) => n + l.minutes, 0) / 60;
  const claimed = Number(stats.total_hours);
  const canAdd = (stage: string) => stage === "draft" || stage === "logged";

  const list = logs.filter((l) => (show === "missing" ? !l.hasEvidence && canAdd(l.stage) : show === "sent" ? ["submitted_to_iou", "iou_reviewed"].includes(l.stage) : true));
  const byMonth = new Map<string, typeof list>();
  for (const l of list) byMonth.set(l.date.slice(0, 7), [...(byMonth.get(l.date.slice(0, 7)) ?? []), l]);
  const thisYear = new Date().getUTCFullYear();

  return (
    <>
      <PageHeader
        title="My logbook"
        description="Everything you have done for the committee. When you are marked present, SCOS adds the hours for you."
        actions={
          <>
            <ButtonLink href={`/api/reports/${profile.id}`} variant="secondary" target="_blank">
              <Download className="size-4" aria-hidden /> Logbook PDF
            </ButtonLink>
            <ButtonLink href="/service-forms/new" variant="secondary">Send for signature</ButtonLink>
            <ButtonLink href="/activities/new">
              <Plus className="size-4" aria-hidden /> Log an activity
            </ButtonLink>
          </>
        }
      />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}

      <Section id="progress" title="This semester">
        <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Bullet label="Hours claimed" value={claimed} max={Math.max(target, claimed)} target={target} format={(n) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} tone={claimed >= target ? "pos" : "brand"} />
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-[0.8125rem]">
            {STAGE_ORDER.filter((s) => logs.some((l) => l.stage === s)).map((s) => (
              <div key={s} className="grid">
                <dt className="text-ink-3">{STAGE[s]!.label}</dt>
                <dd className="num text-[1.375rem] tracking-[-0.02em] text-ink">{logs.filter((l) => l.stage === s).length}</dd>
              </div>
            ))}
          </dl>
        </div>
        {programme ? (
          <div className="border-t border-line pt-4">
            <Bullet label={`Towards your ${profile.program_type ?? "programme"}, all semesters`} value={inAll} max={Math.max(programme, inAll)} target={programme} format={(n) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 })} tone={inAll >= programme ? "pos" : "brand"} />
          </div>
        ) : null}
      </Section>

      <Section
        id="entries"
        title="Entries"
        description={plural(list.length, "entry", "entries")}
        actions={<Segmented label="Show" items={SHOW.map((s) => ({ href: s.key === "all" ? "/activities" : `/activities?show=${s.key}`, label: s.label, current: s.key === show }))} />}
      >
        {list.length ? (
          [...byMonth].map(([month, items]) => (
            <div key={month} className="grid gap-1">
              <h3 className="flex items-baseline justify-between px-3 text-[0.8125rem] text-ink-3">
                <span>
                  {monthName(`${month}-01`)}
                  {Number(month.slice(0, 4)) === thisYear ? "" : ` ${month.slice(0, 4)}`}
                </span>
                <span className="num">{hours(items.reduce((n, l) => n + l.minutes, 0))} h</span>
              </h3>
              <DataList label={`Entries in ${monthName(`${month}-01`)}`} metrics={[{ label: "Hours" }]} showHeader={false}>
                {items.map((l) => (
                  <DataRow
                    key={l.id}
                    id={l.id}
                    title={l.title}
                    meta={[shortDate(l.date), l.category, l.source ? FROM[l.source] : null, l.source === "meeting" || l.source === "rep_meeting" ? null : l.hasEvidence ? "Evidence attached" : "No evidence yet"].filter((m): m is string => Boolean(m))}
                    columns={[{ label: "Hours" }]}
                    metrics={[{ value: `${hours(l.minutes)} h` }]}
                    status={<StatusChip label={STAGE[l.stage]?.label ?? "Logged"} tone={STAGE[l.stage]?.tone ?? "neutral"} />}
                    trailing={
                      <>
                        {!l.hasEvidence && canAdd(l.stage) ? <AddEvidence id={l.id} title={l.title} /> : null}
                        <HistoryButton id={l.id} title={l.title} />
                        {l.mine && canAdd(l.stage) ? <RemoveLog id={l.id} title={l.title} added={Boolean(l.source)} /> : null}
                      </>
                    }
                  />
                ))}
              </DataList>
            </div>
          ))
        ) : show === "all" ? (
          <EmptyState icon={<ClipboardList />} title="Your logbook is empty" action={<ButtonLink href="/activities/new" size="sm">Log your first activity</ButtonLink>}>
            Log what you did while it is fresh. It takes about a minute, and a photo is enough evidence.
          </EmptyState>
        ) : (
          <EmptyState icon={<ClipboardList />} title={show === "missing" ? "Every entry has its evidence" : "Nothing has gone to IOU yet"}>
            {show === "missing" ? "Nothing to add." : "Your committee sends logs to IOU in batches. They will show here when they go."}
          </EmptyState>
        )}
      </Section>
    </>
  );
}
