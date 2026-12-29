/**
 * What happens when a report goes to the officers: a version snapshot is kept, and
 * the PDF is rendered once and filed as a document, so the record copy never
 * changes afterwards even if photos or members later change.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { composeReport } from "./compose";
import { currentCycle, loadReportContext, personName, toReportInput, type CycleRow } from "./load";
import { readDocumentBytes, storeGeneratedDocument } from "@/lib/documents";
import { renderAwarenessReportPdf, type PdfImage } from "@/lib/pdf/awareness-report";

/** Load photo bytes for the PDF. react-pdf draws JPEG and PNG only; others get a placeholder. */
async function loadPdfImages(supabase: SupabaseClient, ids: string[]): Promise<Map<string, PdfImage>> {
  const out = new Map<string, PdfImage>();
  if (!ids.length) return out;
  const { data } = await supabase.from("documents").select("id, mime, storage_bucket, storage_ref").in("id", ids);
  for (const row of data ?? []) {
    const format = row.mime === "image/jpeg" ? "jpg" : row.mime === "image/png" ? "png" : null;
    if (!format) continue;
    const bytes = await readDocumentBytes(row);
    if (bytes) out.set(row.id, { data: Buffer.from(bytes), format });
  }
  return out;
}

export async function buildReportPdf(supabase: SupabaseClient, cycle: CycleRow, committeeId: string, statusLabel: string) {
  const ctx = await loadReportContext(supabase, cycle, committeeId);
  if (!ctx) return null;
  const model = composeReport(toReportInput(ctx));
  const imageIds = model.sections.flatMap((s) => s.entries.flatMap((e) => e.images.map((i) => i.id)));
  const images = await loadPdfImages(supabase, imageIds);
  const pdf = await renderAwarenessReportPdf({
    model,
    status: statusLabel,
    generatedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    approvedBy: ctx.report?.chair_approved_by ? personName(ctx, ctx.report.chair_approved_by) : null,
    images,
  });
  return { ctx, model, pdf };
}

export async function finaliseSubmission(
  supabase: SupabaseClient,
  reportId: string,
  actorId: string,
): Promise<{ ok: boolean; message: string }> {
  // The version was bumped in the same update that submitted the report: a submitted
  // report is read-only to the committee, so nothing here writes to it again.
  const { data: report } = await supabase.from("awareness_reports").select("id, cycle_id, committee_id, version").eq("id", reportId).maybeSingle();
  if (!report) return { ok: false, message: "The report wasn't found." };
  const cycle = (await supabase.from("awareness_cycles").select("*").eq("id", report.cycle_id).maybeSingle()).data as CycleRow | null;
  if (!cycle) return { ok: false, message: "The cycle wasn't found." };

  try {
    const built = await buildReportPdf(supabase, cycle, report.committee_id, "Submitted to the IOU SC Officers");
    if (!built) return { ok: false, message: "The PDF couldn't be built." };
    const version = report.version ?? 1;

    await createAdminClient().from("awareness_report_versions").insert({
      report_id: reportId,
      version,
      status: "submitted",
      created_by: actorId,
      snapshot: {
        sections: built.ctx.sections.map((s) => ({ key: s.key, title: s.title, body: s.body })),
        entries: built.ctx.entries.map((e) => ({ id: e.id, title: e.title, status: e.status, kind: e.kind, updated_at: e.updated_at })),
        figures: built.model.figures,
      },
    });

    const stored = await storeGeneratedDocument({
      supabase,
      ownerId: actorId,
      committeeId: report.committee_id,
      entityType: "awareness_report",
      entityId: reportId,
      name: `${built.model.committeeName} - ${cycle.title} (v${version}).pdf`,
      mime: "application/pdf",
      bytes: new Uint8Array(built.pdf),
      docKind: "report_pdf",
    });
    return stored.ok ? { ok: true, message: "Filed." } : { ok: false, message: "The PDF copy couldn't be filed; officers can still read it online." };
  } catch (error) {
    console.error("[awareness] finalise failed", error);
    return { ok: false, message: "The PDF copy couldn't be filed; officers can still read it online." };
  }
}

export { currentCycle };

/** The filed PDF for a report: the latest `report_pdf` document recorded against it. */
export async function latestReportPdf(supabase: SupabaseClient, reportId: string): Promise<{ id: string; name: string } | null> {
  const { data } = await supabase
    .from("documents")
    .select("id, name")
    .eq("entity_type", "awareness_report")
    .eq("entity_id", reportId)
    .eq("kind", "report_pdf")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}
