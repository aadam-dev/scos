import { ArrowRight, Check, Scale, Trophy } from "lucide-react";
import { addOfficerJudge, moveJudging, removeJudge, saveJudgingSetup, startJudging } from "@/actions/judging";
import { CriteriaEditor } from "@/components/judging/criteria-editor";
import { AddJudge, RenewLink, selectClass } from "@/components/judging/judge-link";
import { AWARD_COLUMNS, OfficerAwards, type Award } from "@/components/judging/awards";
import { PrizeEditor } from "@/components/judging/prize-editor";
import { PrizeTable } from "@/components/judging/prize-table";
import { Ranking, type Sheet } from "@/components/judging/ranking";
import { Levels } from "@/components/judging/criterion-field";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ButtonLink, EmptyState, PageHeader, Section, Segmented, StatusChip, WButton } from "@/components/workspace";
import { countsText, ENOUGH_JUDGES, maxTotal, mentionIdeas, type Criterion, type Standing } from "@/lib/awareness/judging";
import type { PlacePrize } from "@/lib/awareness/prizes";
import { ago } from "@/lib/awareness/labels";
import { longDate, plural } from "@/lib/dates";
import { requireOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Judging - Officer console" };

type Status = "setup" | "open" | "review" | "published";
interface Judging { id: string; cycle_id: string; status: Status; criteria: Criterion[]; winners: number; prizes: PlacePrize[]; closes_at: string | null; published_at: string | null }
interface Judge { id: string; name: string; profile_id: string | null; committee_id: string | null; last_seen_at: string | null }
interface Progress { judges: Record<string, { done: number; of: number; started: boolean }>; reports: { id: string; committee: string; scored: number }[]; started: boolean }

const STEPS: { key: Status; label: string }[] = [
  { key: "setup", label: "Set up" },
  { key: "open", label: "Score" },
  { key: "review", label: "Agree the ranking" },
  { key: "published", label: "Published" },
];

export default async function JudgingPage({ searchParams }: PageProps<"/officer/awareness/judging">) {
  const officer = await requireOfficerProfile();
  const header = { title: "Judging", back: { href: "/officer/awareness", label: "All committees" } };
  if (officer.platform_role !== "officer" || officer.sandbox_view === "officer") {
    return (
      <>
        <PageHeader {...header} />
        <Section><EmptyState icon={<Scale />} title="SC officers run the judging">{officer.sandbox_view === "officer" ? "Judging belongs to the live programme. Practice reports can still be read under All committees." : "You'll find your committee's scores under Results once they are published."}</EmptyState></Section>
      </>
    );
  }

  const asked = (await searchParams).cycle;
  const supabase = await createClient();
  const [cycleRows, judgingRows] = await Promise.all([
    supabase.from("awareness_cycles").select("id, title").order("created_at", { ascending: false }),
    supabase.from("awareness_judging").select("id, cycle_id, status, criteria, winners, prizes, closes_at, published_at"),
  ]);
  if (cycleRows.error || judgingRows.error) throw new Error("The judging could not be read.");
  const cycles = cycleRows.data as { id: string; title: string }[];
  const all = judgingRows.data as Judging[];
  // What was asked for, else the judging under way, else the latest Awareness Month.
  const cycle = cycles.find((c) => c.id === asked) ?? cycles.find((c) => all.some((g) => g.cycle_id === c.id && g.status !== "published")) ?? cycles[0];
  if (!cycle) {
    return (
      <>
        <PageHeader {...header} />
        <Section><EmptyState icon={<Scale />} title="No Awareness Month yet">Open one first, under All committees.</EmptyState></Section>
      </>
    );
  }
  const g = all.find((x) => x.cycle_id === cycle.id);
  const picker = cycles.length > 1 ? <Segmented label="Awareness Month" items={cycles.slice(0, 6).map((c) => ({ href: `/officer/awareness/judging?cycle=${c.id}`, label: c.title, current: c.id === cycle.id }))} /> : null;

  if (!g) {
    const { count } = await supabase.from("awareness_reports").select("id", { count: "exact", head: true }).eq("cycle_id", cycle.id).eq("status", "accepted");
    return (
      <>
        <PageHeader {...header} meta={<span>{cycle.title}</span>} description="A panel scores every accepted report on the same points. SCOS works out the ranking, and you settle it together at the all-rep meeting." actions={picker} />
        <Section>
          <EmptyState
            icon={<Scale />}
            title="Judging isn't set up for this Awareness Month"
            action={<ActionForm action={startJudging}><input type="hidden" name="cycleId" value={cycle.id} /><WButton type="submit">Set up judging</WButton></ActionForm>}
          >
            {count ? `${plural(count, "report")} accepted so far.` : "No report is accepted yet."} You choose the judges and what they score first. Nothing is sent to anyone.
          </EmptyState>
        </Section>
      </>
    );
  }

  const closed = g.status === "review" || g.status === "published";
  const [judgeRows, progressRow, committeeRows, officerRows, standingRows, sheetRows, honourRows, awardRows] = await Promise.all([
    supabase.from("awareness_judges").select("id, name, profile_id, committee_id, last_seen_at").eq("judging_id", g.id).is("removed_at", null).order("created_at"),
    supabase.rpc("judging_progress", { p_judging: g.id }),
    supabase.from("committees").select("id, name").eq("is_active", true).order("name"),
    supabase.from("profiles").select("id, full_name").eq("platform_role", "officer").eq("membership_status", "active").order("full_name"),
    closed ? supabase.rpc("judging_standings", { p_judging: g.id }) : Promise.resolve({ data: [], error: null }),
    closed ? supabase.from("awareness_scores").select("judge_id, report_id, scores, comment, complete, changes").eq("judging_id", g.id) : Promise.resolve({ data: [], error: null }),
    closed ? supabase.from("awareness_honours").select("report_id, citation").eq("judging_id", g.id) : Promise.resolve({ data: [], error: null }),
    g.status === "published" ? supabase.from("prize_awards").select(AWARD_COLUMNS).eq("judging_id", g.id) : Promise.resolve({ data: [], error: null }),
  ]);
  if ([judgeRows, progressRow, committeeRows, officerRows, standingRows, sheetRows, honourRows, awardRows].some((r) => r.error)) throw new Error("The judging could not be read.");
  const judges = judgeRows.data as Judge[];
  const progress = progressRow.data as Progress;
  const committees = committeeRows.data as { id: string; name: string }[];
  const committeeName = new Map(committees.map((c) => [c.id, c.name]));
  const freeOfficers = (officerRows.data as { id: string; full_name: string }[]).filter((o) => !judges.some((j) => j.profile_id === o.id));
  const standings = standingRows.data as Standing[];
  const honours = new Map((honourRows.data as { report_id: string; citation: string }[]).map((h) => [h.report_id, h.citation]));
  const awards = awardRows.data as unknown as Award[];
  const undecided = standings.filter((s) => s.undecided && s.level! <= g.winners);
  const unscored = standings.filter((s) => s.judges === 0);
  const me = judges.find((j) => j.profile_id === officer.id);
  const timeUp = g.status === "open" && g.closes_at !== null && new Date(g.closes_at) <= new Date();
  const at = STEPS.findIndex((s) => s.key === g.status);
  const waiting = judges.filter((j) => (progress.judges[j.id]?.done ?? 0) < (progress.judges[j.id]?.of ?? 0)).length;
  const hidden = <input type="hidden" name="judgingId" value={g.id} />;

  return (
    <>
      <PageHeader
        {...header}
        meta={<span>{cycle.title}</span>}
        description={
          g.status === "setup" ? "Choose the judges, check what they score, then open judging."
          : g.status === "open" ? (timeUp ? "The last day to score has passed. Close judging to see the ranking, or give the judges more time." : `Judges can score until the end of ${longDate(g.closes_at!)}. Scores stay hidden from everyone until you close.`)
          : g.status === "review" ? "Go through the ranking together. Open a row to see each judge's scores, settle a tie or give a mention."
          : `Published on ${longDate(g.published_at!)}. Every committee can see its own scores.`
        }
        actions={
          <>
            {picker}
            {me && g.status === "open" && !timeUp ? <ButtonLink href={`/judge/${me.id}`}>Score the reports <ArrowRight aria-hidden /></ButtonLink> : null}
            {g.status === "published" ? <ButtonLink href={`/awareness/results?cycle=${cycle.id}`} variant="secondary"><Trophy aria-hidden /> See the results page</ButtonLink> : null}
          </>
        }
      />

      <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.key} aria-current={i === at ? "step" : undefined} className="grid content-start gap-1.5">
            <span className={cn("h-1 rounded-full", i <= at ? "bg-brand" : "bg-line")} aria-hidden />
            <span className={cn("flex items-center gap-1 text-[0.75rem] sm:text-[0.8125rem]", i === at ? "font-medium text-ink" : "text-ink-3")}>
              {i < at ? <Check className="size-3.5 shrink-0" aria-label="Done:" /> : null}{s.label}
            </span>
          </li>
        ))}
      </ol>

      {closed ? (
        <Section id="ranking" title="Ranking" description={`The judges' average, out of ${maxTotal(g.criteria)}. The top ${g.winners} are above the line.`} bodyClassName="gap-0 p-0 sm:p-0 overflow-hidden">
          <Ranking
            judgingId={g.id}
            standings={standings}
            sheets={sheetRows.data as Sheet[]}
            judges={new Map(judges.map((j) => [j.id, j.name]))}
            criteria={g.criteria}
            winners={g.winners}
            honours={honours}
            ideas={mentionIdeas(standings, g.winners, g.criteria)}
            editable={g.status === "review"}
          />
        </Section>
      ) : null}

      {g.status === "review" ? (
        <Section id="publish" title="Publish the results" description="Everyone in SCOS is told. They see the top reports and the mentions; each committee also sees its own scores and the judges' comments, without names.">
          {unscored.length || undecided.length ? (
            <ul className="grid gap-1.5 text-[0.875rem] text-ink-2">
              {unscored.length ? <li><StatusChip label="Not scored" tone="warn" /> {unscored.map((s) => s.committee_name).join(", ")}. Reopen judging so a judge can finish.</li> : null}
              {undecided.length ? <li><StatusChip label="Exactly level" tone="warn" /> {undecided.map((s) => s.committee_name).join(", ")}. Open the one that should come first and place it.</li> : null}
            </ul>
          ) : (
            <div className="grid justify-items-start gap-3">
              <p className="text-[0.9375rem] text-ink">
                {plural(Math.min(g.winners, standings.length), "top report")}, {plural([...honours.keys()].filter((r) => standings.some((s) => s.report_id === r && s.place! > g.winners)).length, "honourable mention")}.
              </p>
              <ActionForm action={moveJudging}>{hidden}<input type="hidden" name="to" value="published" /><WButton type="submit" size="lg"><Trophy aria-hidden /> Publish the results</WButton></ActionForm>
            </div>
          )}
        </Section>
      ) : null}

      {awards.length ? (
        <Section id="awards" title="Prizes" description="Each chair names their members, and each person picks what they want. Confirm it, then record when it went to IOU and when it was given. IOU grants the prizes.">
          <OfficerAwards awards={awards} committees={committeeName} me={officer.id} />
        </Section>
      ) : null}

      {!closed ? (
        <Section id="judges" title="Judges" description="Judges with a link need no account. Officers can score with their own.">
          {judges.length ? (
            <ul className="divide-y divide-line">
              {judges.map((j) => {
                const p = progress.judges[j.id] ?? { done: 0, of: 0, started: false };
                return (
                  <li key={j.id} className="grid gap-2 py-3 first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="grid min-w-0 flex-1 basis-48">
                        <p className="font-medium text-ink">{j.name}</p>
                        <p className="text-[0.75rem] text-ink-3">
                          {[j.profile_id ? "Own account" : "Private link", j.committee_id ? `skips ${committeeName.get(j.committee_id) ?? "their committee"}` : null, j.last_seen_at ? `last opened ${ago(j.last_seen_at)}` : "not opened yet"].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <StatusChip label={`${p.done} of ${p.of} scored`} tone={p.of > 0 && p.done === p.of ? "pos" : p.started ? "brand" : "neutral"} />
                    </div>
                    <details>
                      <summary aria-label={`Manage ${j.name}`} className="w-fit cursor-pointer text-[0.8125rem] text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Manage</summary>
                      <div className="mt-3 grid gap-5 rounded-card bg-surface-2/60 p-4 sm:grid-cols-2">
                        {j.profile_id ? null : <RenewLink judgeId={j.id} name={j.name} cycle={cycle.title} />}
                        <ActionForm action={removeJudge} className="grid content-start justify-items-start gap-2">
                          <input type="hidden" name="judgeId" value={j.id} />
                          <p className="text-[0.8125rem] text-ink-2">{p.started ? "Taking them off the panel means their scores stop counting." : "Take them off the panel."}</p>
                          {p.started ? <Input name="reason" required maxLength={300} aria-label={`Why ${j.name}'s scores should not count`} placeholder="Why their scores should not count" /> : null}
                          <WButton size="sm" variant="secondary" type="submit">Remove from the panel</WButton>
                        </ActionForm>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState title="No judges yet">Three or more keeps one strict or generous judge from deciding the result.</EmptyState>}
          <div className="grid gap-4 border-t border-line pt-4">
            <AddJudge judgingId={g.id} cycle={cycle.title} committees={committees} />
            {freeOfficers.length ? (
              <ActionForm action={addOfficerJudge} className="flex flex-wrap items-end gap-2">
                {hidden}
                <Field id="officer-judge" label="Or add an SC officer" className="min-w-0 flex-1 basis-56 sm:max-w-xs">
                  <select id="officer-judge" name="profileId" className={selectClass}>{freeOfficers.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select>
                </Field>
                <WButton type="submit" variant="secondary" className="h-10">Add officer</WButton>
              </ActionForm>
            ) : null}
          </div>
        </Section>
      ) : null}

      {!closed ? (
        <Section id="reports" title="Reports to score" description={`Accepted reports only. Aim for at least ${ENOUGH_JUDGES} judges on each.`}>
          {progress.reports.length ? (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-8 sm:grid-cols-2">
              {progress.reports.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                  <span className="min-w-0 truncate text-ink">{r.committee}</span>
                  <span className={cn("num text-[0.8125rem] whitespace-nowrap", r.scored >= ENOUGH_JUDGES ? "text-pos" : "text-ink-3")}>{plural(r.scored, "judge")} so far</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No accepted reports yet" action={<ButtonLink href="/officer/awareness" size="sm" variant="secondary">Review reports</ButtonLink>}>A report joins this list when you accept it.</EmptyState>}
        </Section>
      ) : null}

      <Section id="criteria" title="What judges score" description={progress.started ? `Scoring has started, so these can no longer change. ${maxTotal(g.criteria)} marks in all.` : `Each from 0 to 5, ${maxTotal(g.criteria)} marks in all. You can change them until the first score is given.`}>
        <div className="divide-y divide-line">
          {g.criteria.map((c) => (
            <details key={c.key} className="py-2.5 first:pt-0">
              <summary className="cursor-pointer text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
                <span className="font-medium">{c.title}</span>{countsText(c.weight) ? <span className="ml-2 text-[0.8125rem] text-brand">{countsText(c.weight)}</span> : null}
                <span className="mt-0.5 block text-[0.8125rem] text-ink-3">{c.about}</span>
              </summary>
              <Levels levels={c.levels} className="mt-2" />
            </details>
          ))}
        </div>
        {!progress.started && !closed ? (
          <details className="border-t border-line pt-3">
            <summary className="w-fit cursor-pointer text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Change the criteria</summary>
            <div className="mt-3"><CriteriaEditor judgingId={g.id} initial={g.criteria} /></div>
          </details>
        ) : null}
      </Section>

      {g.status !== "published" ? (
        <Section id="prizes" title="Prizes" description="From IOU's orientation document. You can change them until the results are published. Honourable mentions carry no prize.">
          <PrizeTable prizes={g.prizes} upTo={g.winners} />
          <details className="border-t border-line pt-3">
            <summary className="w-fit cursor-pointer text-sm font-medium text-brand hover:underline focus-visible:outline-2 focus-visible:outline-[var(--focus)]">Change the prizes</summary>
            <div className="mt-3"><PrizeEditor judgingId={g.id} initial={g.prizes} /></div>
          </details>
        </Section>
      ) : null}

      {g.status !== "published" ? (
        <Section id="timing" title="Places and closing day">
          <ActionForm action={saveJudgingSetup} className="flex flex-wrap items-end gap-3">
            {hidden}
            <Field id="winners" label="Top places" className="w-28"><Input id="winners" name="winners" type="number" min={1} max={50} required defaultValue={g.winners} /></Field>
            <Field id="closesOn" label="Last day to score" className="w-44"><Input id="closesOn" name="closesOn" type="date" required defaultValue={g.closes_at?.slice(0, 10) ?? ""} /></Field>
            <WButton type="submit" variant="secondary" className="h-10">Save</WButton>
          </ActionForm>
        </Section>
      ) : null}

      {g.status === "setup" ? (
        <Section id="open" title="Open judging">
          {judges.length && progress.reports.length && g.closes_at ? (
            <ActionForm action={moveJudging} className="grid justify-items-start gap-3">
              {hidden}<input type="hidden" name="to" value="open" />
              <p className="text-[0.875rem] text-ink-2">{plural(judges.length, "judge")} can start on {plural(progress.reports.length, "report")} straight away.</p>
              <WButton type="submit" size="lg">Open judging</WButton>
            </ActionForm>
          ) : (
            <p className="text-[0.875rem] text-ink-2">Still needed: {[judges.length ? null : "a judge", progress.reports.length ? null : "an accepted report", g.closes_at ? null : "the last day to score"].filter(Boolean).join(", ")}.</p>
          )}
        </Section>
      ) : null}

      {g.status === "open" ? (
        <Section id="close" title="Close judging" description="Judges can no longer score, and the ranking appears.">
          <ActionForm action={moveJudging} className="grid justify-items-start gap-3">
            {hidden}<input type="hidden" name="to" value="review" />
            {waiting ? <p className="text-[0.875rem] text-ink-2">{waiting === 1 ? "1 judge hasn't" : `${waiting} judges haven't`} finished. A report counts only the judges who scored it on every point.</p> : null}
            <WButton type="submit" size="lg">Close judging and see the ranking</WButton>
          </ActionForm>
        </Section>
      ) : null}

      {closed ? (
        <Section id="back" title={g.status === "review" ? "Reopen judging" : "Take back the results"} description={g.status === "review" ? "For a judge who needs to finish. The last day to score must still be to come." : "They disappear from every committee's page until you publish again."}>
          <ActionForm action={moveJudging} className="flex flex-wrap items-end gap-2">
            {hidden}<input type="hidden" name="to" value={g.status === "review" ? "open" : "review"} />
            <Field id="back-reason" label="Reason" className="min-w-0 flex-1 basis-56 sm:max-w-md"><Input id="back-reason" name="reason" required maxLength={300} /></Field>
            <WButton type="submit" variant="secondary" className="h-10">{g.status === "review" ? "Reopen judging" : "Take back"}</WButton>
          </ActionForm>
        </Section>
      ) : null}
    </>
  );
}
