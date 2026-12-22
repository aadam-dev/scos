import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { readDocumentBytes } from "@/lib/documents";
import { buildReportPdf, latestReportPdf } from "@/lib/awareness/submit";
import type { CycleRow } from "@/lib/awareness/load";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * The Awareness report as a PDF. Once submitted, the filed copy is served, so what
 * the officers received never changes; while the committee is still working, a fresh
 * preview is rendered. Access is RLS: the committee, or officers once it reached them.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/awareness/reports/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in to download the report." }, { status: 401 });

  const { data: report } = await supabase.from("awareness_reports").select("id, cycle_id, committee_id, status, version").eq("id", id).maybeSingle();
  if (!report) return NextResponse.json({ message: "Not found" }, { status: 404 });

  let bytes: Uint8Array | null = null;
  let name = "awareness-report.pdf";
  const final = report.status === "submitted" || report.status === "accepted";

  if (final) {
    const filed = await latestReportPdf(supabase, report.id);
    if (filed) {
      const { data: row } = await supabase.from("documents").select("storage_bucket, storage_ref").eq("id", filed.id).maybeSingle();
      if (row) bytes = await readDocumentBytes(row);
      name = filed.name;
    }
  }

  if (!bytes) {
    const { data: cycle } = await supabase.from("awareness_cycles").select("*").eq("id", report.cycle_id).maybeSingle();
    if (!cycle) return NextResponse.json({ message: "Not found" }, { status: 404 });
    const label = final ? "Submitted to the IOU SC Officers" : report.status === "returned" ? "Returned for changes (preview)" : "Draft preview";
    try {
      const built = await buildReportPdf(supabase, cycle as CycleRow, report.committee_id, label);
      if (!built) return NextResponse.json({ message: "Not found" }, { status: 404 });
      bytes = new Uint8Array(built.pdf);
      name = `${built.model.committeeName} - ${(cycle as CycleRow).title}${final ? "" : " (draft)"}.pdf`;
    } catch (error) {
      console.error("[awareness pdf]", error);
      return NextResponse.json({ message: "The PDF couldn't be built. Try again in a moment." }, { status: 500 });
    }
  }

  await recordAudit({
    actorId: user.id,
    action: "export.awareness_report",
    entityType: "awareness_report",
    entityId: report.id,
    committeeId: report.committee_id,
    meta: { status: report.status, version: report.version },
  });

  const safe = name.replace(/[^\w .()-]+/g, "_");
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safe}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
