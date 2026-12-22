import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/compare";

/**
 * Daily ping so the Supabase free project does not pause after a week of inactivity.
 * Vercel Cron calls this with GET. Set CRON_SECRET (or SCOS_CRON_SECRET) in production;
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET || process.env.SCOS_CRON_SECRET;
  if (!secret) {
    // Keepalive only runs a harmless read, so it falls back to Vercel's cron header
    // when no secret is configured rather than letting the database pause.
    return request.headers.get("x-vercel-cron") === "1";
  }
  return cronAuthorized(request);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ message: "Supabase env is not set" }, { status: 500 });
  }

  const res = await fetch(`${url}/rest/v1/committees?select=id&limit=1`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
    cache: "no-store",
  });

  return NextResponse.json({
    ok: res.ok,
    status: res.status,
    at: new Date().toISOString(),
  });
}
