import { disposition } from "@/lib/utils";
import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { readDocumentBytes } from "@/lib/documents";
import { createClient } from "@/lib/supabase/server";

/** Files kept before the documents record existed. The row is read as the signed-in person first, so their access decides. */
const SOURCES = {
  evidence: { table: "activity_media", bucket: "activity-media", columns: "storage_path, mime_type, activity_id, activities(title, committee_id)" },
  archive: { table: "committee_assets", bucket: "committee-assets", columns: "storage_path, mime_type, title, committee_id" },
} as const;

type Row = { storage_path: string; mime_type: string | null; title?: string; committee_id?: string; activity_id?: string; activities?: { title: string; committee_id: string } | null };
/** Only these open in the browser. Anything else, such as a web page or an SVG, is saved instead of run. */
const INLINE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "application/pdf"]);

export async function GET(request: Request, ctx: RouteContext<"/api/library/[source]/[id]">) {
  const { source, id } = await ctx.params;
  const from = Object.hasOwn(SOURCES, source) ? SOURCES[source as keyof typeof SOURCES] : null;
  if (!from || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in to open this file." }, { status: 401 });

  const { data } = await supabase.from(from.table).select(from.columns).eq("id", id).maybeSingle();
  const row = data as unknown as Row | null;
  if (!row) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const bytes = await readDocumentBytes({ storage_bucket: from.bucket, storage_ref: row.storage_path });
  if (!bytes) return NextResponse.json({ message: "This file is missing from storage." }, { status: 404 });

  const mime = row.mime_type ?? "application/octet-stream";
  const download = new URL(request.url).searchParams.get("download") === "1" || !INLINE.has(mime);
  const title = row.title ?? row.activities?.title ?? "File";
  if (download || !mime.startsWith("image/")) {
    await recordAudit({
      actorId: user.id,
      action: "document.download",
      entityType: "document",
      entityId: id,
      committeeId: row.committee_id ?? row.activities?.committee_id ?? null,
      parent: row.activity_id ? { type: "activity", id: row.activity_id } : null,
      meta: { name: title, entity_type: source === "archive" ? "committee" : "activity", entity_id: row.activity_id ?? null },
    });
  }
  const ext = row.storage_path.match(/\.\w{1,5}$/)?.[0] ?? "";
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": mime,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": disposition(download ? "attachment" : "inline", `${title.replace(/[\r\n/\\]+/g, " ")}${ext}`),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
