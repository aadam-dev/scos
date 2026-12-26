import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { longDate } from "@/lib/dates";
import { buildReportPackWorkbook } from "@/lib/export/report-pack";
import { getOfficerProfile } from "@/lib/officer";
import { renderReportPackPdf } from "@/lib/pdf/report-pack";
import { loadPack } from "@/lib/report-pack";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/** The semester report pack, as a PDF or a spreadsheet. Making one is itself recorded. */
export async function GET(request: Request) {
  const profile = await getOfficerProfile();
  if (profile?.platform_role !== "officer") return NextResponse.json({ message: "Only SC officers can make the report pack." }, { status: 403 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const format = params.format === "xlsx" ? "xlsx" : "pdf";

  let file: Buffer;
  let period: { from: string; to: string };
  try {
    const { pack, problem } = await loadPack(await createClient(), params);
    if (problem) return NextResponse.json({ message: problem }, { status: 400 });
    period = pack.period;
    const input = { pack, preparedBy: profile.full_name, generatedAt: longDate(new Date()) };
    file = format === "xlsx" ? await buildReportPackWorkbook(input) : await renderReportPackPdf(input);
  } catch (error) {
    console.error("[export report pack]", error);
    return NextResponse.json({ message: "The report pack could not be made. Try again." }, { status: 500 });
  }

  const recorded = await recordAudit({ actorId: profile.id, action: "export.report_pack", entityType: "report_pack", meta: { ...period, format } });
  if (!recorded) return NextResponse.json({ message: "The export could not be recorded, so it was not made. Try again." }, { status: 500 });

  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `attachment; filename="SCOS semester report ${period.from} to ${period.to}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
