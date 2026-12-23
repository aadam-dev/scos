import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { composeReport } from "@/lib/awareness/compose";
import { isLateReport, reportStage } from "@/lib/awareness/labels";
import { loadReportContext, toReportInput, type CycleRow } from "@/lib/awareness/load";
import { ENTRY_KINDS } from "@/lib/awareness/template";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * IOU-wide Awareness summary for the officers: one row per committee, and every
 * activity from reports that reached them. Figures come from the evidence itself,
 * never typed in twice.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("platform_role").eq("id", user.id).maybeSingle();
  if (me?.platform_role !== "officer") return NextResponse.json({ message: "Only SC officers can export the programme summary." }, { status: 403 });

  const cycleId = new URL(request.url).searchParams.get("cycle");
  if (!cycleId || !/^[0-9a-f-]{36}$/i.test(cycleId)) return NextResponse.json({ message: "Pick a cycle." }, { status: 400 });
  const { data: cycle } = await supabase.from("awareness_cycles").select("*").eq("id", cycleId).maybeSingle();
  if (!cycle) return NextResponse.json({ message: "Cycle not found." }, { status: 404 });

  const { data: progress } = await supabase.rpc("awareness_progress", { p_cycle: cycleId });
  type Row = { committee_id: string; committee_name: string; status: string; internal_status: string | null; entries: number; submitted_at: string | null; deadline: string | null };
  const rows = (progress ?? []) as Row[];

  const wb = new ExcelJS.Workbook();
  wb.creator = "SCOS";
  const summary = wb.addWorksheet("Committees", { views: [{ state: "frozen", ySplit: 1 }] });
  summary.columns = [
    { header: "Committee", key: "committee", width: 32 },
    { header: "Status", key: "status", width: 20 },
    { header: "Submitted", key: "submitted", width: 20 },
    { header: "Late", key: "late", width: 8 },
    { header: "Team activities", key: "team", width: 15 },
    { header: "Individual outreach", key: "individual", width: 18 },
    { header: "Promotion", key: "promo", width: 12 },
    { header: "People reached (est.)", key: "reach", width: 20 },
    { header: "Members involved", key: "members", width: 16 },
    { header: "Photos", key: "photos", width: 10 },
    { header: "Raised", key: "raised", width: 12 },
    { header: "Spent", key: "spent", width: 12 },
    { header: "Currency", key: "currency", width: 10 },
  ];
  const activities = wb.addWorksheet("Activities", { views: [{ state: "frozen", ySplit: 1 }] });
  activities.columns = [
    { header: "Committee", key: "committee", width: 28 },
    { header: "Type", key: "kind", width: 20 },
    { header: "Title", key: "title", width: 40 },
    { header: "Date", key: "date", width: 12 },
    { header: "Where / platform", key: "where", width: 22 },
    { header: "People reached (est.)", key: "reach", width: 18 },
    { header: "Members", key: "people", width: 40 },
    { header: "Photos", key: "photos", width: 8 },
  ];

  const totals = { team: 0, individual: 0, promo: 0, reach: 0, photos: 0 };
  for (const r of rows) {
    const stage = reportStage(r.status, r.internal_status, r.entries);
    const late = isLateReport(r);
    const reached = ["submitted", "returned", "accepted"].includes(r.status);
    let figures: ReturnType<typeof composeReport>["figures"] | null = null;
    if (reached) {
      const ctx = await loadReportContext(supabase, cycle as CycleRow, r.committee_id);
      if (ctx) {
        const model = composeReport(toReportInput(ctx));
        figures = model.figures;
        for (const s of model.sections) {
          for (const e of s.entries) {
            activities.addRow({
              committee: r.committee_name,
              kind: ENTRY_KINDS[e.kind].label,
              title: e.title,
              date: e.happenedOn ?? "",
              where: e.place ?? e.platform ?? "",
              reach: e.reachEstimate ?? "",
              people: e.people.map((p) => p.name).join(", "),
              photos: e.images.length,
            });
          }
        }
        totals.team += figures.teamActivities;
        totals.individual += figures.individualOutreach;
        totals.promo += figures.promoPosts;
        totals.reach += figures.estimatedReach;
        totals.photos += figures.images;
      }
    }
    summary.addRow({
      committee: r.committee_name,
      status: stage.label,
      submitted: r.submitted_at ? new Date(r.submitted_at) : "",
      late: late ? "Yes" : "",
      team: figures?.teamActivities ?? "",
      individual: figures?.individualOutreach ?? "",
      promo: figures?.promoPosts ?? "",
      reach: figures?.estimatedReach ?? "",
      members: figures?.membersInvolved ?? "",
      photos: figures?.images ?? "",
      raised: figures?.fundsCollected ?? "",
      spent: figures?.fundsSpent ?? "",
      currency: figures?.currency ?? "",
    });
  }
  const total = summary.addRow({ committee: "All committees", team: totals.team, individual: totals.individual, promo: totals.promo, reach: totals.reach, photos: totals.photos });
  total.font = { bold: true };
  for (const ws of [summary, activities]) ws.getRow(1).font = { bold: true };
  summary.getColumn("submitted").numFmt = "d mmm yyyy hh:mm";
  summary.addRow([]);
  summary.addRow(["Figures count only reports submitted to the officers. Reach is the committees' own estimate."]);

  const buffer = await wb.xlsx.writeBuffer();
  await recordAudit({ actorId: user.id, action: "export.awareness_report", entityType: "awareness_programme", entityId: cycleId, meta: { committees: rows.length } });

  const safe = `${(cycle as CycleRow).title} - programme summary.xlsx`.replace(/[^\w .()-]+/g, "_");
  return new NextResponse(Buffer.from(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safe}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
