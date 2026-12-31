import { DataTable, StatusChip } from "@/components/workspace";
import { hours, whenText } from "@/lib/dates";
import { fallingText, type PartCounts } from "@/lib/taking-part";
import { pct, type Standing, type StandingRow } from "@/lib/standing";

const short = (n: string) => n.replace(/ Student Committee$/, "");
const percent = (v: number | null) => (v === null ? "No record" : `${v}%`);

/** Every committee side by side, those who need help first. Each status says why. */
export function CommitteeTable({ items, reports, parts }: { parts?: Map<string, PartCounts>; items: { row: StandingRow; standing: Standing }[]; reports: Map<string, string> }) {
  const label: Record<string, string> = { draft: "Being written", submitted: "To decide", returned: "Sent back", accepted: "Accepted" };
  const total = (f: (r: StandingRow) => number) => items.reduce((n, i) => n + Number(f(i.row)), 0);
  const falling = (k: "slipping" | "fallen") => items.reduce((n, i) => n + (parts?.get(i.row.committee_id)?.[k] ?? 0), 0);
  return (
    <DataTable
      caption="Committees compared"
      minWidth="58rem"
      columns={[{ label: "Committee" }, { label: "How it is going" }, { label: "Members", align: "right" }, ...(parts ? [{ label: "Engagement", align: "right" as const }] : []), { label: "Hours claimed", align: "right" }, { label: "Attendance", align: "right" }, { label: "With evidence", align: "right", hideBelow: "lg" }, { label: "Last meeting", align: "right" }, { label: "Awareness report", align: "right", hideBelow: "lg" }]}
      rows={items.map(({ row, standing }) => ({
        key: row.committee_id,
        href: `/officer/committees?c=${row.slug ?? row.committee_id}#committee`,
        cells: [
          <span key="n" className="grid">
            {short(row.name)}
            <span className="text-xs font-normal text-ink-3">{row.country}</span>
          </span>,
          <span key="s" className="grid min-w-0 justify-items-end gap-1 [overflow-wrap:anywhere] sm:justify-items-start">
            <StatusChip label={standing.label} tone={standing.tone} />
            {standing.reasons.length ? <span className="text-xs text-ink-3">{standing.reasons.slice(0, 2).map((r, i) => (i ? r.charAt(0).toLowerCase() + r.slice(1) : r)).join(", ")}</span> : null}
          </span>,
          row.members,
          ...(parts ? [<span key="f" className={fallingText(parts.get(row.committee_id)) ? "text-ink" : "text-ink-3"}>{fallingText(parts.get(row.committee_id)) ?? "No concerns"}</span>] : []),
          hours(Number(row.minutes_claimed)),
          percent(pct(Number(row.attendance_present), Number(row.attendance_expected))),
          percent(pct(Number(row.logs_with_evidence), Number(row.logs))),
          row.last_meeting_on ? whenText(row.last_meeting_on) : "None yet",
          label[reports.get(row.committee_id) ?? ""] ?? "Not started",
        ],
      }))}
      footer={["All committees", "", total((r) => r.members), ...(parts ? [fallingText({ slipping: falling("slipping"), fallen: falling("fallen") }) ?? "No concerns"] : []), hours(total((r) => r.minutes_claimed)), percent(pct(total((r) => r.attendance_present), total((r) => r.attendance_expected))), percent(pct(total((r) => r.logs_with_evidence), total((r) => r.logs))), "", ""]}
    />
  );
}
