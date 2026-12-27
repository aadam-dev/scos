import { NextResponse } from "next/server";
import { issueCertificate } from "@/lib/certificate";
import { certificateFileName, renderCertificatePdf } from "@/lib/pdf/certificate";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const SAY = {
  none: ["You can get a certificate once IOU has reviewed some of your hours this semester.", 400],
  withdrawn: ["Your certificate was withdrawn. Ask your chair about it.", 409],
  failed: ["The certificate could not be made. Try again.", 500],
} as const;

/** The signed-in member's own certificate. The database records it, and audits it, before the PDF is made. */
export async function GET() {
  await requireProfile();
  const issued = await issueCertificate(await createClient());
  if (!issued.ok) {
    const [message, status] = SAY[issued.why];
    return NextResponse.json({ message }, { status });
  }
  const pdf = await renderCertificatePdf(issued.certificate);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${certificateFileName(issued.certificate)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
