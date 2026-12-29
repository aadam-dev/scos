import { NextResponse } from "next/server";
import { getMemberActivities } from "@/lib/data";
import { requireProfile } from "@/lib/profile";
import { fileSlug } from "@/lib/utils";
import { buildIndividualLogbook } from "@/lib/export/logbook";

export async function GET() {
  const profile = await requireProfile();
  const activities = await getMemberActivities(profile.id);
  const workbook = await buildIndividualLogbook({ profile, activities });

  return new NextResponse(new Uint8Array(workbook as ArrayBuffer), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileSlug("scos-logbook", profile.full_name)}.xlsx"`,
    },
  });
}
