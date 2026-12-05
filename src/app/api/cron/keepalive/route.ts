import { NextResponse } from "next/server";

/**
 * Daily ping so the Supabase free project does not pause after a week of inactivity.
 * Vercel Cron calls this with GET. Set CRON_SECRET (or SCOS_CRON_SECRET) in production;
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET || process.env.SCOS_CRON_SECRET;
  if (!secret) {
    return request.headers.get("x-vercel-cron") === "1";
  }
  const header = request.headers.get("x-scos-cron-secret");
  const bearer = request.headers.get("authorization");
  return header === secret || bearer === `Bearer ${secret}`;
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
