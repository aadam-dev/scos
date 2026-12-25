import { NextResponse } from "next/server";
import { isUuid, loadHistory } from "@/lib/audit-log";
import { createClient } from "@/lib/supabase/server";

/** One record's history. Read as the signed-in person, so they get only the entries they may see. */
export async function GET(_request: Request, ctx: RouteContext<"/api/history/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ message: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  try {
    return NextResponse.json({ lines: await loadHistory(supabase, id) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[history]", error);
    return NextResponse.json({ message: "The history could not be read." }, { status: 500 });
  }
}
