import { Award, Trophy } from "lucide-react";
import { Marks } from "@/components/judging/marks";
import { EmptyState, PageHeader, Section, Segmented, TwoColumn } from "@/components/workspace";
import { mark, maxTotal, type PublishedResults } from "@/lib/awareness/judging";
import { plainDate, plural } from "@/lib/dates";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Awareness results - SCOS" };

export default async function AwarenessResultsPage({ searchParams }: PageProps<"/awareness/results">) {
  await requireProfile();
  const asked = (await searchParams).cycle;
  const cycle = typeof asked === "string" && /^[0-9a-f-]{36}$/i.test(asked) ? asked : null;
  const { data, error } = await (await createClient()).rpc("awareness_results_for_me", { p_cycle: cycle });
  if (error) throw new Error("The results could not be read.");
  const r = data as PublishedResults | null;

  if (!r) {
    return (
      <>
        <PageHeader title="Results" back={{ href: "/awareness", label: "Awareness" }} />
        <Section>
          <EmptyState icon={<Trophy />} title="No results yet">After each Awareness Month, a panel scores the reports. The top reports and your own committee&apos;s scores appear here once the officers publish them.</EmptyState>
        </Section>
      </>
    );
  }
  const out = maxTotal(r.criteria);

  return (
    <>
      <PageHeader
        title="Results"
        back={{ href: "/awareness", label: "Awareness" }}
        meta={<span>{r.title}</span>}
        description={`Scored by a panel and published by the SC officers on ${plainDate(r.published_at)}.`}
        actions={r.published.length > 1 ? <Segmented label="Awareness Month" items={r.published.slice(0, 6).map((c) => ({ href: `/awareness/results?cycle=${c.id}`, label: c.title, current: c.id === r.cycle_id }))} /> : null}
      />
      <TwoColumn
        sideFirstOnMobile
        main={
          <>
            <Section id="top" title={`Top ${r.top.length}`} bodyClassName="gap-0 p-0 sm:p-0 overflow-hidden">
              <ol className="divide-y divide-line">
                {r.top.map((t) => (
                  <li key={t.place} className={cn("flex items-center gap-4 px-4 sm:px-5", t.place <= 3 ? "py-5" : "py-3.5", t.mine && "bg-brand-soft/60")}>
                    <span className={cn("num w-10 leading-none font-light", t.place <= 3 ? "text-[2.25rem]" : "text-[1.375rem]", t.place === 1 ? "text-brass" : "text-ink")}>{t.place}</span>
                    <span className={cn("min-w-0 flex-1 text-ink", t.place <= 3 ? "text-[1.125rem] font-medium tracking-[-0.01em]" : "")}>{t.committee}</span>
                    {t.mine ? <span className="text-[0.75rem] font-medium text-brand-strong">Your committee</span> : null}
                    {t.place === 1 ? <Trophy className="size-5 text-brass" aria-hidden /> : null}
                  </li>
                ))}
              </ol>
            </Section>
            {r.honourable.length ? (
              <Section id="mentions" title="Honourable mentions">
                <ul className="grid gap-3">
                  {r.honourable.map((h) => (
                    <li key={h.committee} className="flex items-start gap-3">
                      <Award className="mt-0.5 size-4 shrink-0 text-brass" aria-hidden />
                      <span className="grid">
                        <span className="font-medium text-ink">{h.committee}{h.mine ? <span className="ml-2 text-[0.75rem] text-brand-strong">Your committee</span> : null}</span>
                        <span className="text-[0.875rem] text-ink-2">{h.citation}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
          </>
        }
        side={
          <Section id="mine" title="Your committee" description={r.mine ? "Only your committee and the officers see these scores." : undefined}>
            {r.mine ? (
              <>
                <div>
                  <p className="text-ink"><span className="num text-[3.25rem] leading-none font-light">{mark(r.mine.total)}</span><span className="num text-sm text-ink-3"> / {out}</span></p>
                  <p className="mt-1.5 text-[0.875rem] text-ink-2">
                    {r.mine.award === "top" ? `Place ${r.mine.place} of the top ${r.top.length}. ` : r.mine.award === "honourable" ? `Honourable mention: ${r.mine.citation}. ` : ""}
                    The average of {plural(r.mine.judges, "judge")}.
                  </p>
                </div>
                <Marks criteria={r.criteria} averages={r.mine.averages} />
                {r.mine.comments.length ? (
                  <div className="grid gap-2 border-t border-line pt-4">
                    <h3 className="text-sm font-semibold text-ink">From the judges</h3>
                    {r.mine.comments.map((c, i) => <p key={i} className="text-[0.9375rem] whitespace-pre-wrap text-ink-2">{c}</p>)}
                  </div>
                ) : null}
              </>
            ) : <p className="text-[0.875rem] text-ink-2">Your committee had no accepted report in this Awareness Month, so it wasn&apos;t scored.</p>}
          </Section>
        }
      />
    </>
  );
}
