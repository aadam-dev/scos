import { NextResponse } from "next/server";
import { buildCalendar } from "@/lib/ics";
import { siteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";

/** A person's own calendar, for a calendar app that cannot sign in. The long token in the address is the key; `calendar_for` applies the person's access. */
export async function GET(_request: Request, ctx: RouteContext<"/api/calendar/[token]">) {
  const token = (await ctx.params).token.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{48}$/.test(token)) return new NextResponse("Not found", { status: 404 });
  const supabase = createAdminClient();
  const { data: feed } = await supabase.from("calendar_feeds").select("user_id").eq("token", token).maybeSingle();
  if (!feed) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await supabase.rpc("calendar_for", { p_token: token });
  // An error, not an empty calendar: an empty one would make every app delete what it had.
  if (error) {
    console.error("[calendar]", error.message);
    return new NextResponse("Try again later", { status: 503, headers: { "Retry-After": "3600" } });
  }
  type Row = { id: string; kind: "meeting" | "event" | "announcement"; title: string; about: string | null; starts_at: string; ends_at: string | null; location: string | null; join_url: string | null; cancelled: boolean };
  const items = ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.about ?? "",
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    location: r.location,
    join_url: r.join_url ?? siteUrl(r.kind === "meeting" ? `/meetings/${r.id}` : r.kind === "announcement" ? `/announcements/${r.id}` : "/my-events"),
    status: r.cancelled ? ("cancelled" as const) : ("scheduled" as const),
  }));
  return new NextResponse(buildCalendar(items, "Student Committee"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
  });
}
