import { NextResponse } from "next/server";
import {
  buildCertificatePdf,
  certificateFileName,
  certificateReference,
} from "@/lib/certificates";
import { getMySemesterStats } from "@/lib/data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const profile = await requireProfile();
  const stats = await getMySemesterStats();
  const hours = Number(stats.total_hours ?? 0);

  if (hours <= 0) {
    return NextResponse.json(
      { error: "No approved hours yet. Log and get hours approved first." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { data: committee } = await supabase
    .from("committees")
    .select("name")
    .eq("id", profile.committee_id!)
    .maybeSingle();

  const issuedOn = new Date().toISOString().slice(0, 10);
  const data = {
    memberName: profile.full_name,
    committeeName: committee?.name ?? "Student Committee",
    hours,
    issuedOn,
    reference: certificateReference(profile.id, issuedOn, hours),
  };

  const pdf = await buildCertificatePdf(data);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${certificateFileName(data)}"`,
      "Cache-Control": "no-store",
    },
  });
}
