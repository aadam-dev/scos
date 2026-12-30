import { NextResponse } from "next/server";
import { buildSupervisorForm } from "@/lib/pdf/supervisor-form";
import { getCurrentProfile } from "@/lib/profile";
import { FORM_COLUMNS, type ServiceForm } from "@/lib/service-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fileSlug } from "@/lib/utils";

/** The signed form as a PDF, for its student, their chair or secretary, and the officers. */
export async function GET(_req: Request, { params }: RouteContext<"/api/service-forms/[id]">) {
  const { id } = await params;
  const gone = () => NextResponse.json({ message: "That form isn't available." }, { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await getCurrentProfile())) return gone();
  // Whether they may see it is the database's answer, asked as them. Only then is the signature read.
  const { data } = await (await createClient()).from("service_forms").select(FORM_COLUMNS).eq("id", id).in("status", ["signed", "uploaded", "accepted"]).maybeSingle();
  if (!data) return gone();
  const { data: kept } = await createAdminClient().from("service_forms").select("signature").eq("id", id).single();
  if (!kept?.signature) return gone();
  const form = data as unknown as ServiceForm;
  const pdf = await buildSupervisorForm(form, kept.signature);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Cache-Control": "private, no-store", "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fileSlug("supervisor-form", form.student_name)}.pdf"` },
  });
}
