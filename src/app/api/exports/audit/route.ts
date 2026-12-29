import { text } from "@/lib/export/semester-record";
import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { collectAudit, readFilters } from "@/lib/audit-log";
import { AREAS } from "@/lib/audit-text";
import { getOfficerProfile } from "@/lib/officer";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** The audit trail as a spreadsheet, with the filters on screen. The export is itself recorded. */
export async function GET(request: Request) {
  const profile = await getOfficerProfile();
  if (!profile) return NextResponse.json({ message: "Only SC officers and chairs can export the audit trail." }, { status: 403 });
  const filters = readFilters(Object.fromEntries(new URL(request.url).searchParams));
  const supabase = await createClient();

  let found: Awaited<ReturnType<typeof collectAudit>>;
  try {
    found = await collectAudit(supabase, filters);
  } catch (error) {
    console.error("[export audit]", error);
    return NextResponse.json({ message: "The audit trail could not be read. Try again." }, { status: 500 });
  }
  const { data: committees } = await supabase.from("committees").select("id, name");
  const nameOf = new Map((committees ?? []).map((c) => [c.id, c.name]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "SCOS";
  const ws = wb.addWorksheet("Audit trail", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "When (Accra time)", key: "at", width: 20, style: { numFmt: "d mmm yyyy hh:mm" } },
    { header: "Who", key: "who", width: 26 },
    { header: "What they did", key: "did", width: 40 },
    { header: "Record", key: "record", width: 42 },
    { header: "Details", key: "details", width: 70, style: { alignment: { wrapText: true, vertical: "top" } } },
    { header: "Area", key: "area", width: 18 },
    { header: "Committee", key: "committee", width: 32 },
  ];
  for (const l of found.lines) {
    ws.addRow({
      at: new Date(l.at),
      who: l.officer ? `${l.actor} (IOU officer)` : l.actor,
      did: text(l.did.replace(/:$/, "")),
      record: text(l.record ?? ""),
      details: text(l.details.join("\n")),
      area: AREAS[l.area].label,
      committee: l.committeeId ? (nameOf.get(l.committeeId) ?? "") : "Whole programme",
    });
  }
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: "A1", to: "G1" };
  if (found.cut) ws.addRow({ did: "Only the latest entries are here. Choose a shorter period to export the rest." });

  const buffer = await wb.xlsx.writeBuffer();
  const recorded = await recordAudit({
    actorId: profile.id,
    action: "export.audit",
    entityType: "audit",
    committeeId: profile.platform_role === "officer" ? filters.committee : profile.committee_id,
    meta: { rows: found.lines.length, filters: { ...filters } },
  });
  // The trail leaves SCOS only if its leaving is on the trail.
  if (!recorded) return NextResponse.json({ message: "The export could not be recorded, so it was not made. Try again." }, { status: 500 });

  return new NextResponse(Buffer.from(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SCOS audit trail ${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
