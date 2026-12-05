import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { buildEventIcs } from "@/lib/ics";
import type { ScEvent } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Published events are downloadable by anyone (they are on the public calendar).
 * Unpublished events require a signed-in user and RLS decides visibility.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return new NextResponse("Not found", { status: 404 });
  }

  let event: ScEvent | null = null;
  try {
    const { data } = await createAdminClient()
      .from("events")
      .select("id, title, summary, starts_at, ends_at, location, join_url, status")
      .eq("id", id)
      .eq("published", true)
      .maybeSingle();
    event = (data as ScEvent | null) ?? null;

    if (!event) {
      const supabase = await createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        const { data: own } = await supabase
          .from("events")
          .select("id, title, summary, starts_at, ends_at, location, join_url, status")
          .eq("id", id)
          .maybeSingle();
        event = (own as ScEvent | null) ?? null;
      }
    }
  } catch {
    event = null;
  }

  if (!event) return new NextResponse("Not found", { status: 404 });

  const slug = event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "event";
  return new NextResponse(buildEventIcs(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}.ics"`,
      "Cache-Control": "private, max-age=60",
    },
  });
}
