import { ChevronRight } from "lucide-react";
import { changeScore, setHonour, settleTie } from "@/actions/judging";
import { selectClass } from "@/components/judging/judge-link";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { ButtonLink, StatusChip, WButton } from "@/components/workspace";
import { ENOUGH_JUDGES, farApart, mark, maxTotal, sheetTotal, type Criterion, type Standing } from "@/lib/awareness/judging";
import { plural } from "@/lib/dates";

export interface Sheet {
  judge_id: string;
  report_id: string;
  scores: Record<string, number>;
  comment: string | null;
  complete: boolean;
  changes: { criterion: string; from: number; to: number; reason: string; at: string }[];
}

/** The ranking as the panel discusses it. Open a row for each judge's scores and what can be done about them. */
export function Ranking({
  judgingId,
  standings,
  sheets,
  judges,
  criteria,
  winners,
  honours,
  ideas,
  editable,
}: {
  judgingId: string;
  standings: Standing[];
  sheets: Sheet[];
  judges: Map<string, string>;
  criteria: Criterion[];
  winners: number;
  honours: Map<string, string>;
  ideas: Map<string, string[]>;
  editable: boolean;
}) {
  const out = maxTotal(criteria);
  return (
    <ol className="divide-y divide-line">
      {standings.map((s) => {
        const top = s.place !== null && s.place <= winners;
        const honour = honours.get(s.report_id);
        const mine = sheets.filter((x) => x.report_id === s.report_id && x.complete && judges.has(x.judge_id));
        const first = s.place === winners + 1;
        return (
          <li key={s.report_id} id={`report-${s.report_id.slice(0, 8)}`} className={first ? "border-t-2! border-t-line-strong!" : undefined}>
            <details className="group">
              <summary className="grid cursor-pointer list-none grid-cols-[2.25rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1.5 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus)] sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className={`num text-[1.5rem] leading-none font-light ${top ? "text-ink" : "text-ink-3"}`}>
                  {s.place === null ? <span aria-label="Not ranked">–</span> : <>{s.undecided ? <span aria-hidden>=</span> : null}{s.undecided ? s.level : s.place}</>}
                </span>
                <span className="grid min-w-0 gap-1">
                  <span className="font-medium text-ink">{s.committee_name}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-[0.75rem] text-ink-3">
                    {s.judges ? plural(s.judges, "judge") : "No full set of scores"}
                    {honour ? <StatusChip label="Honourable mention" tone="brass" /> : null}
                    {s.undecided ? <StatusChip label="Exactly level" tone="warn" /> : null}
                    {farApart(s.spread, criteria) ? <StatusChip label={`Judges ${mark(s.spread!)} marks apart`} tone="warn" /> : null}
                    {s.judges > 0 && s.judges < ENOUGH_JUDGES ? <StatusChip label={`Fewer than ${ENOUGH_JUDGES} judges`} tone="warn" /> : null}
                    {mine.some((x) => x.changes.length) ? <StatusChip label="Score changed" tone="brand" /> : null}
                  </span>
                </span>
                <span className="text-right text-ink">
                  {s.total === null ? null : (
                    <>
                      <span className="num text-[1.25rem]">{mark(s.total)}</span>
                      <span className="num text-[0.75rem] text-ink-3"> / {out}</span>
                    </>
                  )}
                </span>
                <ChevronRight className="size-4 text-ink-3 transition-transform duration-150 group-open:rotate-90" aria-hidden />
              </summary>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-1 pb-5 sm:px-5 sm:pl-[4.25rem]">
                {mine.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[32rem] text-[0.8125rem]">
                      <caption className="sr-only">Each judge&apos;s scores for {s.committee_name}</caption>
                      <thead>
                        <tr className="border-b border-line text-xs text-ink-3">
                          <th scope="col" className="py-2 pr-3 text-left font-normal">Judge</th>
                          {criteria.map((c) => <th key={c.key} scope="col" className="px-2 py-2 text-right font-normal">{c.title}{c.weight > 1 ? ` ×${c.weight}` : ""}</th>)}
                          <th scope="col" className="py-2 pl-2 text-right font-normal">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mine.map((x) => (
                          <tr key={x.judge_id} className="border-b border-line">
                            <th scope="row" className="py-2 pr-3 text-left font-normal text-ink">{judges.get(x.judge_id)}</th>
                            {criteria.map((c) => <td key={c.key} className="num px-2 py-2 text-right text-ink">{x.scores[c.key]}</td>)}
                            <td className="num py-2 pl-2 text-right font-medium text-ink">{sheetTotal(criteria, x.scores)}</td>
                          </tr>
                        ))}
                        <tr>
                          <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-3">Average</th>
                          {criteria.map((c) => <td key={c.key} className="num px-2 py-2 text-right text-ink-2">{mark(s.averages[c.key] ?? 0)}</td>)}
                          <td className="num py-2 pl-2 text-right font-medium text-ink">{mark(s.total ?? 0)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : <p className="text-[0.8125rem] text-ink-2">No judge has given this report a score on every point, so it can&apos;t be placed.</p>}

                {mine.some((x) => x.comment) ? (
                  <ul className="grid gap-2">
                    {mine.filter((x) => x.comment).map((x) => (
                      <li key={x.judge_id} className="text-[0.875rem] text-ink-2">
                        <span className="text-ink">{judges.get(x.judge_id)}:</span> <span className="whitespace-pre-wrap">{x.comment}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {mine.flatMap((x) => x.changes.map((c) => (
                  <p key={x.judge_id + c.at} className="text-[0.8125rem] text-ink-3">
                    {judges.get(x.judge_id)}&apos;s {c.criterion} went from {c.from} to {c.to}: {c.reason}
                  </p>
                )))}

                <div className="flex flex-wrap items-center gap-2">
                  <ButtonLink href={`/officer/awareness/${s.report_id}`} size="sm" variant="secondary">Open the report</ButtonLink>
                  {editable && s.level_size > 1 && s.level !== null ? (
                    <ActionForm action={settleTie} className="flex flex-wrap items-center gap-2 [&>p]:mt-0">
                      <input type="hidden" name="judgingId" value={judgingId} />
                      <input type="hidden" name="reportId" value={s.report_id} />
                      <WButton size="sm" variant="secondary" type="submit">Place first of the {s.level_size} level</WButton>
                    </ActionForm>
                  ) : null}
                </div>

                {editable ? (
                  <div className="grid gap-4 rounded-card bg-surface-2/60 p-4 lg:grid-cols-2">
                    {top ? null : (
                      <ActionForm action={setHonour} className="grid content-start gap-2">
                        <input type="hidden" name="judgingId" value={judgingId} />
                        <input type="hidden" name="reportId" value={s.report_id} />
                        <label htmlFor={`honour-${s.report_id}`} className="text-sm font-medium text-ink">Honourable mention for</label>
                        <Input id={`honour-${s.report_id}`} name="citation" maxLength={200} defaultValue={honour ?? ""} placeholder="Outstanding teamwork" />
                        {ideas.get(s.report_id) ? <p className="text-xs text-ink-3">Best outside the top {winners} for: {ideas.get(s.report_id)!.join(", ")}.</p> : null}
                        <div className="flex flex-wrap gap-2">
                          <WButton size="sm" type="submit">{honour ? "Save" : "Give a mention"}</WButton>
                          {honour ? <WButton size="sm" variant="quiet" type="submit" name="remove" value="1">Remove</WButton> : null}
                        </div>
                      </ActionForm>
                    )}
                    {mine.length ? (
                      <ActionForm action={changeScore} className="grid content-start gap-2">
                        <input type="hidden" name="reportId" value={s.report_id} />
                        <p className="text-sm font-medium text-ink">Change a score the panel agreed on</p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem]">
                          <select name="judgeId" aria-label="Judge" className={selectClass}>{mine.map((x) => <option key={x.judge_id} value={x.judge_id}>{judges.get(x.judge_id)}</option>)}</select>
                          <select name="criterion" aria-label="Criterion" className={selectClass}>{criteria.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}</select>
                          <select name="value" required defaultValue="" aria-label="New score" className={selectClass}><option value="" disabled>New</option>{[0, 1, 2, 3, 4, 5].map((v) => <option key={v}>{v}</option>)}</select>
                        </div>
                        <Input name="reason" required minLength={5} maxLength={300} aria-label="Why it is changing" placeholder="Why it is changing" />
                        <WButton size="sm" variant="secondary" type="submit" className="w-fit">Change the score</WButton>
                      </ActionForm>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
