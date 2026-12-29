import { NextResponse } from "next/server";
import { getReportContext } from "@/actions/reports";
import { titleFor } from "@/lib/shell";
import { fileSlug } from "@/lib/utils";
import { buildCommunityServiceReport } from "@/lib/pdf/community-service-report";

type RouteParams = {
  params: Promise<{ memberId: string }>;
};

export async function GET(_req: Request, { params }: RouteParams) {
  const { memberId } = await params;
  let report;

  try {
    report = await getReportContext(memberId);
  } catch {
    return NextResponse.json({ message: "Report not available." }, { status: 403 });
  }

  const { profile, committee, stats } = report;
  const from = committee?.semester_start ?? null;
  const to = committee?.semester_end ?? null;
  const activities = report.activities
    .flatMap((row) => {
      const a = Array.isArray(row.activities) ? row.activities[0] : row.activities;
      if (!a || (from && a.date < from) || (to && a.date > to)) return [];
      return [{ date: a.date, title: a.title, category: a.category, location: a.location, virtual: a.participation_type === "virtual", stage: a.lifecycle_status, minutes: Number(row.claimed_minutes ?? 0) }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const pdf = await buildCommunityServiceReport({
    memberName: profile.full_name,
    position: titleFor({ ...profile, platform_role: "member" }, null),
    joined: profile.joined_date,
    committeeName: committee?.name ?? "Student Committee",
    periodStart: from,
    periodEnd: to,
    attendanceRate: Number(stats?.attendance_rate ?? 0),
    chairName: committee?.chair_name || null,
    secretaryName: committee?.secretary_name || null,
    activities,
  });

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileSlug("scos-service-report", profile.full_name)}.pdf"`,
    },
  });
}
