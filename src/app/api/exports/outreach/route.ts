import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { text } from "@/lib/export/semester-record";
import { isOutreachLead, PERSON_KINDS, PERSON_STATUS, type PersonMet } from "@/lib/outreach";
import { committeeMates, nameMap } from "@/lib/outreach-data";
import { getCurrentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Everyone the committee has met, for whoever runs outreach. People's details leave SCOS here, so the export is recorded. */
export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile || profile.membership_status !== "active" || !profile.committee_id || !isOutreachLead(profile)) return NextResponse.json({ message: "Only the chair, secretary or outreach lead can export this." }, { status: 403 });
  const supabase = await createClient();
  const [{ data, error }, mates] = await Promise.all([
    supabase.from("outreach_contacts").select("*, outreach_visits(title, visited_on)").eq("committee_id", profile.committee_id).order("created_at", { ascending: false }).limit(5000),
    committeeMates(supabase),
  ]);
  if (error) return NextResponse.json({ message: "The list could not be read. Try again." }, { status: 500 });
  const people = data as (PersonMet & { outreach_visits: { title: string; visited_on: string } | null })[];
  const names = nameMap(mates);

  const wb = new ExcelJS.Workbook();
  wb.creator = "SCOS";
  const ws = wb.addWorksheet("Follow-ups", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Name", key: "name", width: 28 },
    { header: "Who they are", key: "kind", width: 18 },
    { header: "Under 18", key: "minor", width: 10 },
    { header: "Phone", key: "phone", width: 20 },
    { header: "Email", key: "email", width: 30 },
    { header: "Interested in", key: "interest", width: 36 },
    { header: "Met at", key: "visit", width: 32 },
    { header: "Day met", key: "met", width: 13, style: { numFmt: "d mmm yyyy" } },
    { header: "Status", key: "status", width: 18 },
    { header: "Next step", key: "next", width: 13, style: { numFmt: "d mmm yyyy" } },
    { header: "Following up", key: "who", width: 24 },
    { header: "Notes", key: "notes", width: 50, style: { alignment: { wrapText: true, vertical: "top" } } },
  ];
  for (const p of people) {
    ws.addRow({
      name: text(p.full_name),
      kind: PERSON_KINDS[p.kind],
      minor: p.under_18 ? "Yes" : "No",
      // A number starting with + is only escaped when it holds something other than digits.
      phone: /^\+?[\d\s()./-]*$/.test(p.phone ?? "") ? (p.phone ?? "") : text(p.phone),
      email: text(p.email ?? ""),
      interest: text(p.interest ?? ""),
      visit: text(p.outreach_visits?.title ?? ""),
      met: p.outreach_visits ? new Date(p.outreach_visits.visited_on) : null,
      status: PERSON_STATUS[p.status].label,
      next: p.next_on ? new Date(p.next_on) : null,
      who: text((p.assigned_to && names.get(p.assigned_to)) || ""),
      notes: text(p.notes ?? ""),
    });
  }
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: "A1", to: "L1" };
  const buffer = await wb.xlsx.writeBuffer();
  const recorded = await recordAudit({ actorId: profile.id, action: "export.outreach", entityType: "outreach", committeeId: profile.committee_id, meta: { rows: people.length } });
  if (!recorded) return NextResponse.json({ message: "The export could not be recorded, so it was not made. Try again." }, { status: 500 });
  return new NextResponse(Buffer.from(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="SCOS follow-ups ${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
