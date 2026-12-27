import { NextResponse } from "next/server";
import { notify } from "@/lib/notify";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";
import { weeklyNote } from "@/lib/weekly";

/** Monday morning: one note to each committee's chair and secretary on what is waiting and what is coming. */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.SCOS_CRON_SECRET) return NextResponse.json({ message: "Set CRON_SECRET to run reminders." }, { status: 503 });
  if (!cronAuthorized(request)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const supabase = createAdminClient();
  const now = Date.now();
  const iso = (days: number) => new Date(now + days * 86_400_000).toISOString();

  const { data: committees, error } = await supabase.from("committees").select("id").eq("is_active", true);
  if (error) return NextResponse.json({ message: "Committees unavailable." }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const { id } of committees ?? []) {
    // A run that is retried the same day must not write twice.
    const { count: already } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("type", "committee.weekly").eq("committee_id", id).gte("created_at", iso(-5));
    if (already) continue;
    const [logs, held, requests, ahead] = await Promise.all([
      supabase.from("activities").select("id, activity_media(id)").eq("committee_id", id).in("lifecycle_status", ["logged", "exported"]).limit(1000),
      supabase.from("meetings").select("id, meeting_minutes(status)").eq("committee_id", id).eq("status", "completed").gte("scheduled_at", iso(-60)),
      supabase.from("membership_requests").select("id", { count: "exact", head: true }).eq("committee_id", id).eq("status", "pending"),
      supabase.from("meetings").select("id", { count: "exact", head: true }).eq("committee_id", id).eq("status", "scheduled").gte("scheduled_at", iso(0)).lt("scheduled_at", iso(7)),
    ]);
    const firstError = logs.error ?? held.error ?? requests.error ?? ahead.error;
    if (firstError) {
      console.error("[weekly]", id, firstError.message);
      failed += 1;
      continue;
    }
    const bareIds = (logs.data ?? []).filter((l) => !(l.activity_media as unknown[] | null)?.length).map((l) => l.id);
    const documented = new Set<string>();
    // In parts: a very long list of ids does not fit in one request.
    for (let i = 0; i < bareIds.length; i += 100) {
      const { data } = await supabase.from("documents").select("entity_id").eq("entity_type", "activity").is("deleted_at", null).in("entity_id", bareIds.slice(i, i + 100));
      for (const d of data ?? []) if (d.entity_id) documented.add(d.entity_id);
    }
    const published = (m: unknown) => (Array.isArray(m) ? m : m ? [m] : []).some((x: { status?: string }) => x.status === "published");
    const note = weeklyNote({
      toSend: logs.data?.length ?? 0,
      bare: bareIds.filter((x) => !documented.has(x)).length,
      minutes: (held.data ?? []).filter((m) => !published(m.meeting_minutes)).length,
      requests: requests.count ?? 0,
      meetings: ahead.count ?? 0,
    });
    if (!note) continue;
    const result = await notify(supabase, { kind: "committee.weekly", committeeId: id, ...note });
    if (result.ok) sent += 1;
    else failed += 1;
  }
  return NextResponse.json({ ok: failed === 0, sent, failed }, { status: failed ? 500 : 200 });
}
