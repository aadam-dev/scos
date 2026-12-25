import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { readDocumentBytes } from "@/lib/documents";
import { createClient } from "@/lib/supabase/server";

/**
 * Serves one document. The row is read as the signed-in person, so RLS
 * (`can_read_document`) decides access; the file itself is fetched with the service
 * role only after that. Every download is audited; images shown inline are not,
 * so a report with forty photos doesn't write forty audit rows per view.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in to open this file." }, { status: 401 });

  const { data: doc } = await supabase
    .from("documents")
    .select("id, committee_id, name, mime, storage_bucket, storage_ref, downloadable, entity_type, entity_id")
    .eq("id", id)
    .maybeSingle();
  if (!doc) return NextResponse.json({ message: "Not found" }, { status: 404 });

  const wantsDownload = new URL(request.url).searchParams.get("download") === "1";
  if (wantsDownload && !doc.downloadable) {
    return NextResponse.json({ message: "This file can be viewed but not downloaded." }, { status: 403 });
  }

  const bytes = await readDocumentBytes(doc);
  if (!bytes) return NextResponse.json({ message: "The file is unavailable right now." }, { status: 502 });

  const inlineImage = doc.mime.startsWith("image/") && !wantsDownload;
  if (!inlineImage) {
    await recordAudit({
      actorId: user.id,
      action: "document.download",
      entityType: "document",
      entityId: doc.id,
      committeeId: doc.committee_id,
      parent: doc.entity_id ? { type: doc.entity_type, id: doc.entity_id } : null,
      meta: { name: doc.name, entity_type: doc.entity_type, entity_id: doc.entity_id },
    });
  }

  const safeName = doc.name.replace(/[^\w .()-]+/g, "_");
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `${wantsDownload ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
