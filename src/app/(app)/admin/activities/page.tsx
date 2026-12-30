import { ClipboardList, Download } from "lucide-react";
import { LogBatch, type BatchLog } from "@/components/activities/log-batch";
import { ButtonLink, EmptyState, PageHeader, Section, Segmented } from "@/components/workspace";
import { getCommitteeActivityLogs, getCommitteeMembers } from "@/lib/data";
import { hours, plural, shortDate } from "@/lib/dates";
import { evidencedLogs, evidenceFiles } from "@/lib/home";
import { STAGE } from "@/lib/log-stages";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Review logs | SCOS" };

const one = <T,>(v: T | T[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
const SHOW = [
  { key: "send", label: "To send" },
  { key: "missing", label: "No evidence" },
  { key: "sent", label: "With IOU" },
  { key: "reviewed", label: "Reviewed" },
  { key: "all", label: "All" },
];

export default async function ReviewLogsPage({ searchParams }: PageProps<"/admin/activities">) {
  const [rows, params, me, members] = await Promise.all([getCommitteeActivityLogs(), searchParams, requireAdminProfile(), getCommitteeMembers()]);
  const show = SHOW.find((s) => s.key === params.show)?.key ?? "send";
  const ids = [...new Set(rows.flatMap((r) => one(r.activities)?.id ?? []))];
  const [files, evidenced] = await Promise.all([evidenceFiles(ids), evidencedLogs(ids)]);

  // One line per log: a team activity lists everyone who took part.
  const logs = new Map<string, BatchLog & { minutes: number; date: string }>();
  const sameDay = new Map<string, string[]>();
  for (const r of rows) {
    const a = one(r.activities);
    if (!a) continue;
    const who = one(r.profiles)?.full_name ?? "Member";
    const minutes = Number(r.claimed_minutes ?? r.submitted_minutes ?? 0);
    const seen = logs.get(a.id);
    const stage = a.lifecycle_status ?? "logged";
    logs.set(a.id, {
      id: a.id,
      title: a.title,
      date: a.date,
      who: seen ? `${seen.who}, ${who}` : who,
      minutes: (seen?.minutes ?? 0) + minutes,
      hours: hours((seen?.minutes ?? 0) + minutes),
      meta: `${shortDate(a.date)}, ${a.category}`,
      stage: STAGE[stage]?.label ?? "Logged",
      tone: STAGE[stage]?.tone ?? "neutral",
      evidence: evidenced.has(a.id),
      about: a.description ?? "",
      place: a.location ?? "",
      files: files.get(a.id) ?? [],
      back: stage === "submitted_to_iou" ? "unsent" : stage === "iou_reviewed" ? "unreviewed" : null,
      twin: false,
      // Nobody confirms their own hours. The database refuses it too.
      own: stage === "submitted_to_iou" && (Boolean(seen?.own) || r.member_id === me.id || a.created_by === me.id),
      next: stage === "logged" || stage === "exported" ? "send" : stage === "submitted_to_iou" ? "review" : null,
    });
    const day = `${who}|${a.date}|${a.category}`;
    if (!seen) sameDay.set(day, [...(sameDay.get(day) ?? []), a.id]);
  }
  for (const ids of sameDay.values()) if (ids.length > 1) for (const id of ids) logs.get(id)!.twin = true;
  const all = [...logs.values()].sort((a, b) => b.date.localeCompare(a.date));
  const inView = (l: BatchLog, key: string) =>
    key === "send" ? l.next === "send" : key === "missing" ? l.next === "send" && !l.evidence : key === "sent" ? l.next === "review" : key === "reviewed" ? l.next === null : true;
  const list = all.filter((l) => inView(l, show));
  const other = me.role === "chair" ? "secretary" : "chair";
  const hasOther = members.some((m) => m.role === other && m.id !== me.id);
  const ownNote = hasOther ? `Your ${other} marks your own logs as reviewed.` : `Someone else has to mark your own logs as reviewed. Your committee has no ${other} yet, so name one first.`;

  return (
    <>
      <PageHeader
        title="Review logs"
        description="Check that each log has its evidence, download the logbook for IOU, mark what you sent, then mark what IOU has reviewed. IOU decides on the hours."
        actions={
          <ButtonLink href="/api/exports/committee-logbook" variant="secondary" prefetch={false}>
            <Download className="size-4" aria-hidden /> Logbook for IOU
          </ButtonLink>
        }
      />
      <Section
        id="logs"
        title={SHOW.find((s) => s.key === show)!.label}
        description={`${plural(list.length, "log")}, ${hours(list.reduce((n, l) => n + l.minutes, 0))} hours`}
        actions={<Segmented label="Show" items={SHOW.map((s) => ({ href: s.key === "send" ? "/admin/activities" : `/admin/activities?show=${s.key}`, label: s.label, current: s.key === show }))} />}
      >
        {list.length ? (
          <LogBatch key={show} logs={list} ownNote={ownNote} />
        ) : (
          <EmptyState icon={<ClipboardList />} title={show === "missing" ? "Every log has its evidence" : show === "sent" ? "Nothing is waiting for IOU" : show === "reviewed" ? "Nothing reviewed yet" : "Nothing waiting to be sent"}>
            {show === "reviewed" ? "When IOU answers, mark those logs under With IOU. Certificates count only these hours." : "New logs from members appear here as they write them."}
          </EmptyState>
        )}
      </Section>
    </>
  );
}
