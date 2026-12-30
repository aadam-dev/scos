import ExcelJS from "exceljs";
import { PACK_NOTES, periodText, shortName, type ReportPack } from "@/lib/report-pack-model";
import { STANDING_RULES } from "@/lib/standing";

const h = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
/** A share the spreadsheet can go on calculating with; empty when there is nothing to divide by. */
const share = (part: number, whole: number) => (whole > 0 ? part / whole : null);
const day = (v: string | null) => (v ? new Date(v) : null);

/** The report pack as a spreadsheet: the PDF's figures, as numbers. */
export async function buildReportPackWorkbook({ pack, preparedBy, generatedAt }: { pack: ReportPack; preparedBy: string; generatedAt: string }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SCOS";
  const { totals } = pack;

  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ width: 36 }, { width: 34 }];
  summary.addRow(["IOU Student Committees: semester report"]).font = { bold: true, size: 14 };
  summary.addRow(["Period", periodText(pack.period)]);
  if (pack.running) summary.addRow(["Status", "So far: this period is still running"]);
  summary.addRow(["Prepared by", preparedBy]);
  summary.addRow(["Made on", generatedAt]);
  summary.addRow([]);
  for (const [label, value, fmt] of [
    ["Active committees", pack.committees.length],
    ["Members", totals.members],
    ["Reached 10 h and 60% attendance", totals.members_on_track],
    ["Hours claimed", h(totals.minutes_claimed), "#,##0.0"],
    ["Hours sent to IOU", h(totals.minutes_sent), "#,##0.0"],
    ["Hours reviewed by IOU", h(totals.minutes_reviewed), "#,##0.0"],
    ["Service logs", totals.logs],
    ["Logs with evidence", share(totals.logs_with_evidence, totals.logs), "0%"],
    ["Meetings held", totals.meetings_held],
    ["Attendance", share(totals.attendance_present, totals.attendance_expected), "0%"],
    ["Going well", pack.counts.well],
    ["Needs a word", pack.counts.watch],
    ["Gone quiet", pack.counts.quiet],
  ] as [string, number | null, string?][]) {
    const row = summary.addRow([label, value]);
    row.getCell(2).alignment = { horizontal: "left" };
    if (fmt) row.getCell(2).numFmt = fmt;
  }

  const sheet = (name: string, columns: Partial<ExcelJS.Column>[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };
    return ws;
  };
  const hoursStyle = { style: { numFmt: "#,##0.0" } };
  const shareStyle = { style: { numFmt: "0%" } };
  const dateStyle = { style: { numFmt: "d mmm yyyy" } };

  const committees = sheet("Committees", [
    { header: "Committee", key: "name", width: 26 },
    { header: "Country", key: "country", width: 18 },
    { header: "Standing", key: "standing", width: 16 },
    { header: "Why", key: "why", width: 56 },
    { header: "Members", key: "members", width: 10 },
    ...(pack.falling ? [{ header: "Slipping today", key: "slipping", width: 14 }, { header: "Fallen away today", key: "fallen", width: 17 }] : []),
    { header: "Reached minimum", key: "reached", width: 17 },
    { header: "Hours claimed", key: "claimed", width: 14, ...hoursStyle },
    { header: "Hours sent to IOU", key: "sent", width: 17, ...hoursStyle },
    { header: "Hours reviewed by IOU", key: "reviewed", width: 21, ...hoursStyle },
    { header: "Logs", key: "logs", width: 8 },
    { header: "Logs with evidence", key: "evidence", width: 18, ...shareStyle },
    { header: "Meetings held", key: "meetings", width: 14 },
    { header: "Attendance", key: "attendance", width: 12, ...shareStyle },
    { header: "Last meeting", key: "lastMeeting", width: 14, ...dateStyle },
    { header: "Last service", key: "lastService", width: 14, ...dateStyle },
  ]);
  const cells = (r: ReportPack["totals"]) => ({
    members: r.members, reached: r.members_on_track, claimed: h(r.minutes_claimed), sent: h(r.minutes_sent), reviewed: h(r.minutes_reviewed), logs: r.logs,
    evidence: share(r.logs_with_evidence, r.logs), meetings: r.meetings_held, attendance: share(r.attendance_present, r.attendance_expected),
  });
  for (const { row, standing } of pack.committees) {
    committees.addRow({ name: shortName(row.name), country: row.country ?? "", standing: standing.label, why: standing.reasons.join("; "), ...cells(row), slipping: pack.falling?.byCommittee.get(row.committee_id)?.slipping ?? 0, fallen: pack.falling?.byCommittee.get(row.committee_id)?.fallen ?? 0, lastMeeting: day(row.last_meeting_on), lastService: day(row.last_activity_on) });
  }
  committees.addRow({ name: "All committees", ...cells(totals), slipping: pack.falling?.slipping, fallen: pack.falling?.fallen }).font = { bold: true };

  const months = sheet("Months", [
    { header: "Month", key: "month", width: 14, style: { numFmt: "mmm yyyy" } },
    { header: "Hours claimed", key: "claimed", width: 14, ...hoursStyle },
    { header: "Logs", key: "logs", width: 8 },
    { header: "Meetings held", key: "meetings", width: 14 },
    { header: "Attendance", key: "attendance", width: 12, ...shareStyle },
  ]);
  for (const m of pack.months) months.addRow({ month: day(m.month), claimed: h(m.minutes_claimed), logs: m.logs, meetings: m.meetings_held, attendance: share(m.attendance_present, m.attendance_expected) });

  const kinds = sheet("Kinds of service", [
    { header: "Kind", key: "kind", width: 26 },
    { header: "Hours claimed", key: "claimed", width: 14, ...hoursStyle },
    { header: "Logs", key: "logs", width: 8 },
  ]);
  for (const k of pack.kinds) kinds.addRow({ kind: k.label, claimed: h(k.minutes), logs: k.logs });

  const aware = sheet("Awareness Month", [
    { header: "Awareness Month", key: "cycle", width: 26 },
    { header: "Committee", key: "committee", width: 26 },
    { header: "Report", key: "stage", width: 22 },
    { header: "Late", key: "late", width: 8 },
    { header: "Sent in", key: "submitted", width: 14, ...dateStyle },
    { header: "Activities", key: "activities", width: 12 },
    { header: "Members involved", key: "people", width: 17 },
    { header: "People reached (estimate)", key: "reach", width: 25 },
  ]);
  for (const a of pack.awareness)
    for (const r of a.rows) aware.addRow({ cycle: a.title, committee: shortName(r.committee), stage: r.stage, late: r.late ? "Yes" : "", submitted: day(r.submittedAt), activities: r.activities, people: r.people, reach: r.reach });

  const notes = wb.addWorksheet("How it was counted");
  notes.columns = [{ width: 110, style: { alignment: { wrapText: true, vertical: "top" } } }];
  for (const n of PACK_NOTES) notes.addRow([n]);
  notes.addRow([]);
  notes.addRow([`Standing checks each committee against: ${STANDING_RULES.map((r) => r.toLowerCase()).join("; ")}.`]);
  if (pack.silent.length) notes.addRow([`No members or records in this period: ${pack.silent.join(", ")}.`]);

  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
