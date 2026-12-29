import Link from "next/link";
import { ArrowRight, ChevronRight, LinkIcon, Lock, type LucideIcon } from "lucide-react";
import { Levels } from "@/components/judging/criterion-field";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { reportsFor, resolveJudge } from "@/lib/awareness/judge-access";
import { countsText, maxTotal, sheetTotal } from "@/lib/awareness/judging";
import { longDate } from "@/lib/dates";

export default async function JudgeHome({ params }: PageProps<"/judge/[key]">) {
  const { key } = await params;
  const s = await resolveJudge(key);
  if (!s) return <Closed icon={LinkIcon} title="This link doesn't work" text="It may have been replaced, or part of it may be missing. Ask the SC officer who sent it for a new one. If you are an officer, sign in first." />;
  if (s.judging.status === "setup") return <Closed icon={Lock} title={`Welcome, ${s.judge.name}`} text={`Judging for ${s.cycle.title} hasn't opened yet. Keep this link: it will work as soon as it does.`} />;
  if (!s.open) return <Closed icon={Lock} title="Judging has closed" text={`Thank you, ${s.judge.name}. The scores you gave for ${s.cycle.title} are kept. The officers will share the results after the all-rep meeting.`} />;

  const reports = await reportsFor(s);
  const done = reports.filter((r) => r.complete).length;
  const next = reports.find((r) => !r.complete);
  const out = maxTotal(s.judging.criteria);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={done === reports.length && done > 0 ? "All scored. Thank you" : `Welcome, ${s.judge.name}`}
        meta={<span>{s.cycle.title}</span>}
        description={
          done === reports.length && done > 0
            ? `You can change your scores until the end of ${longDate(s.judging.closes_at!)}.`
            : `Read each report, then give each of the ${s.judging.criteria.length} criteria a score from 0 to 5. Everything saves as you go, so you can stop and come back. Scoring closes at the end of ${longDate(s.judging.closes_at!)}.`
        }
        actions={next ? <ButtonLink size="lg" href={`/judge/${key}/${next.id}`}>{done ? "Continue" : "Start scoring"} <ArrowRight aria-hidden /></ButtonLink> : null}
      />

      <Section id="reports" title="Reports" description={`${done} of ${reports.length} scored`} bodyClassName="gap-0 p-0 sm:p-0 overflow-hidden">
        {reports.length ? (
          <>
            <div className="h-1 bg-surface-2" role="progressbar" aria-label="Reports scored" aria-valuemin={0} aria-valuemax={reports.length} aria-valuenow={done}>
              <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${(done / reports.length) * 100}%` }} />
            </div>
            <ul className="divide-y divide-line">
              {reports.map((r) => {
                const given = Object.keys(r.scores).length;
                return (
                  <li key={r.id}>
                    <Link href={`/judge/${key}/${r.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)] sm:px-5">
                      <span className="min-w-0 flex-1 font-medium text-ink">{r.committee}</span>
                      {r.complete ? (
                        <>
                          <span className="num text-sm text-ink">{sheetTotal(s.judging.criteria, r.scores)} <span className="text-ink-3">/ {out}</span></span>
                          <StatusChip label="Scored" tone="pos" />
                        </>
                      ) : (
                        <StatusChip label={given ? `${given} of ${s.judging.criteria.length}` : "Not scored"} tone={given ? "warn" : "neutral"} />
                      )}
                      <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <EmptyState className="m-4" title="Nothing to score yet">Reports appear here once the officers accept them.</EmptyState>
        )}
      </Section>
      {s.skipName ? <p className="mt-3 px-4 text-[0.8125rem] text-ink-3">You belong to {s.skipName}, so its report isn&apos;t in your list.</p> : null}

      <Section id="criteria" title="What you score" description={`${s.judging.criteria.length} criteria, ${out} marks in all. Other judges can't see your scores, and you can't see theirs.`} bodyClassName="gap-0 divide-y divide-line py-0 sm:py-0">
        {s.judging.criteria.map((c) => (
          <details key={c.key} className="group py-3.5">
            <summary className="flex cursor-pointer list-none items-start gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] [&::-webkit-details-marker]:hidden">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-medium text-ink">{c.title}{countsText(c.weight) ? <span className="ml-2 text-[0.8125rem] font-normal text-brand">{countsText(c.weight)}</span> : null}</span>
                <span className="text-[0.8125rem] text-ink-3">{c.about}</span>
              </span>
              <ChevronRight className="mt-1 size-4 text-ink-3 transition-transform duration-150 group-open:rotate-90" aria-hidden />
            </summary>
            <Levels levels={c.levels} className="mt-3" />
          </details>
        ))}
      </Section>
    </div>
  );
}

function Closed({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="mx-auto grid max-w-xl justify-items-start gap-4 pt-[12vh]">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-ink-2" aria-hidden><Icon className="size-5" /></span>
      <h1 className="text-[1.875rem] leading-tight tracking-[-0.03em] text-ink sm:text-[2.25rem]">{title}</h1>
      <p className="max-w-[52ch] text-ink-2">{text}</p>
    </div>
  );
}
