import { NextResponse } from "next/server";
import { buildEventIcs } from "@/lib/ics";
import { MEETING_COLUMNS, toMeeting } from "@/lib/meetings/load";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Calendar file for one meeting. Read through RLS, so only people who can see it get it. */
export async function GET(request: Request, ctx: RouteContext<"/api/meetings/[id]/ics">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const { data } = await supabase.from("meetings").select(MEETING_COLUMNS).eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const m = toMeeting(data as Record<string, unknown>);
  const origin = new URL(request.url).origin;
  const ics = buildEventIcs(
    {
      id: m.id,
      title: m.title,
      summary: [m.description, `${origin}/meetings/${m.id}`].filter(Boolean).join("\n\n"),
      starts_at: m.scheduled_at,
      ends_at: m.ends_at,
      location: m.location ?? (m.join_url ? "Online" : ""),
      join_url: m.join_url,
      status: m.status === "cancelled" ? "cancelled" : "published",
    } as Parameters<typeof buildEventIcs>[0],
    { origin },
  );
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="meeting-${m.id.slice(0, 8)}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
