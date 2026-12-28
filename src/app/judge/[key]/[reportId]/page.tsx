import { redirect } from "next/navigation";
import { ReportReader } from "@/components/awareness/report-reader";
import { ScoreSheet } from "@/components/judging/score-sheet";
import { PageHeader } from "@/components/workspace";
import { readForJudge, reportsFor, resolveJudge } from "@/lib/awareness/judge-access";
import { plural } from "@/lib/dates";

export default async function JudgeReportPage({ params }: PageProps<"/judge/[key]/[reportId]">) {
  const { key, reportId } = await params;
  const s = await resolveJudge(key);
  const reports = s ? await reportsFor(s) : [];
  const at = reports.findIndex((r) => r.id === reportId);
  const report = reports[at];
  // Closed, replaced or not theirs to score: the first page says which.
  if (!s || !report) redirect(`/judge/${encodeURIComponent(key)}`);
  const read = await readForJudge(s, report);
  if (!read) redirect(`/judge/${key}`);

  const next = [...reports.slice(at + 1), ...reports.slice(0, at)].find((r) => !r.complete);
  return (
    <>
      <PageHeader
        title={report.committee}
        back={{ href: `/judge/${key}`, label: "All reports" }}
        meta={<span>Report {at + 1} of {reports.length}</span>}
        description={`${plural(read.members, "active member")} in this committee.`}
      />
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        <ReportReader model={read.model} contents="top" photoHref={(id) => `/api/judge/${key}/photos/${id}`} />
        <ScoreSheet
          key={report.id}
          judgeKey={key}
          reportId={report.id}
          committee={report.committee}
          criteria={s.judging.criteria}
          initialScores={report.scores}
          initialComment={report.comment ?? ""}
          next={next ? { href: `/judge/${key}/${next.id}`, label: "Next report" } : { href: `/judge/${key}`, label: "Back to all reports" }}
        />
      </div>
    </>
  );
}
