import ExcelJS from "exceljs";
import { plainDate } from "@/lib/dates";
import { STAGE } from "@/lib/log-stages";
import { attendanceOf, reached } from "@/lib/semester";
import type { SemesterRecordInput } from "@/lib/pdf/semester-record";

const h = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
/** A cell starting with one of these would run as a formula in some spreadsheets. */
export const text = (v: string | null) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : (v ?? ""));

/** The semester record as a spreadsheet: every member, and every log behind the figures. */
export async function buildSemesterWorkbook(input: SemesterRecordInput) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SCOS";
  const f = input.figures;
  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ width: 34 }, { width: 46 }];
  summary.addRow([text(input.committee)]).font = { bold: true, size: 14 };
  summary.addRows([
    ["Semester", `${plainDate(input.from)} to ${plainDate(input.to)}`],
    ["Closed by", text(input.closedBy)],
    ["Closed on", plainDate(input.closedOn)],
    ["Hours claimed", h(f.claimed)],
    ["Hours reviewed by IOU", h(f.reviewed)],
    ["Meetings held", f.meetings],
    ["Logs", f.logs],
    ["Logs with evidence", f.logs_with_evidence],
    ["Note", text(input.note)],
    ["About these hours", "Claimed by members and recorded by the committee. IOU decides on credit."],
  ]);
  summary.getColumn(2).alignment = { horizontal: "left", wrapText: true };

  const sheet = (name: string, columns: Partial<ExcelJS.Column>[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };
    return ws;
  };
  sheet("Members", [
    { header: "Member", key: "name", width: 30 },
    { header: "Hours claimed", key: "claimed", width: 15 },
    { header: "Hours reviewed by IOU", key: "reviewed", width: 22 },
    { header: "Attendance", key: "attendance", width: 12, style: { numFmt: "0%" } },
    { header: "Reached 10 h and 60%", key: "met", width: 22 },
  ]).addRows(f.people.map((p) => ({ name: text(p.name), claimed: h(p.claimed), reviewed: h(p.reviewed), attendance: attendanceOf(p) === null ? null : attendanceOf(p)! / 100, met: reached(p) ? "Yes" : "No" })));
  sheet("Logs", [
    { header: "Date", key: "date", width: 13, style: { numFmt: "d mmm yyyy" } },
    { header: "Activity", key: "title", width: 40 },
    { header: "Member", key: "who", width: 26 },
    { header: "Kind", key: "category", width: 18 },
    { header: "Place", key: "place", width: 26 },
    { header: "Hours claimed", key: "hours", width: 15 },
    { header: "Stage", key: "stage", width: 20 },
    { header: "Evidence", key: "evidence", width: 11 },
    { header: "Why there is none", key: "reason", width: 40 },
  ]).addRows(f.rows.map((r) => ({ date: new Date(r.date), title: text(r.title), who: text(r.who), category: text(r.category), place: text(r.place), hours: h(r.minutes), stage: STAGE[r.stage]?.label ?? "Logged", evidence: r.evidence ? "Yes" : "No", reason: text(r.reason) })));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
