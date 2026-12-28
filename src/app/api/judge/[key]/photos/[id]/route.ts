import { NextResponse } from "next/server";
import { photoForJudge, resolveJudge } from "@/lib/awareness/judge-access";
import { readDocumentBytes } from "@/lib/documents";

/** A photo in a report the judge is scoring. Judges with a link have no session, so the link itself is checked. */
export async function GET(_: Request, ctx: RouteContext<"/api/judge/[key]/photos/[id]">) {
  const { key, id } = await ctx.params;
  const session = await resolveJudge(key);
  const doc = session ? await photoForJudge(session, id) : null;
  if (!doc) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const bytes = await readDocumentBytes(doc);
  if (!bytes) return NextResponse.json({ message: "The photo is unavailable right now." }, { status: 502 });
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": doc.mime, "Content-Disposition": "inline", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
