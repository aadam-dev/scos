import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/notify";
import { reminderDue } from "@/lib/awareness/deadline";

/**
 * Daily Awareness Month reminders.
 * - Each committee that hasn't submitted hears 14, 7 and 2 days out, on the day, and
 *   once the day after it is late. Committees already submitted or accepted hear nothing.
 * - During deadline week the officers get one digest of where every committee stands.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.SCOS_CRON_SECRET) {
    return NextResponse.json({ message: "Set CRON_SECRET to run reminders." }, { status: 503 });
  }
  if (!cronAuthorized(request)) return NextResponse.json({ message: "Forbidden" }, { status: 403 });

  const supabase = createAdminClient();
  const { data: cycle } = await supabase
    .from("awareness_cycles")
    .select("id, title, deadline")
    .is("sandbox_owner", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!cycle?.deadline) return NextResponse.json({ ok: true, sent: 0, note: "No open cycle." });

  const { data: rows, error } = await supabase.rpc("awareness_progress", { p_cycle: cycle.id });
  if (error) return NextResponse.json({ message: "Progress unavailable." }, { status: 500 });

  type Row = { committee_id: string; status: string; internal_status: string | null; entries: number; deadline: string | null };
  const progress = (rows ?? []) as Row[];
  let sent = 0;
  for (const r of progress) {
    if (["submitted", "accepted"].includes(r.status)) continue;
    const deadline = r.deadline ?? cycle.deadline;
    const due = reminderDue(deadline);
    if (due === null) continue;
    const result = await notify(supabase, { kind: "awareness.due", committeeId: r.committee_id, title: cycle.title, daysLeft: due });
    if (result.ok) sent += 1;
  }

  // Officer digest: daily from 7 days before the cycle deadline until 3 days after.
  const daysToDeadline = Math.round((new Date(cycle.deadline).getTime() - Date.now()) / 86_400_000);
  let digest = false;
  if (daysToDeadline <= 7 && daysToDeadline >= -3 && progress.length) {
    const count = (fn: (r: Row) => boolean) => progress.filter(fn).length;
    const submitted = count((r) => r.status === "submitted" || r.status === "accepted");
    const working = count((r) => !["submitted", "accepted"].includes(r.status) && r.entries > 0);
    const notStarted = count((r) => r.status === "missing" || (r.status === "draft" && r.entries === 0));
    const returned = count((r) => r.status === "returned");
    const body = [
      `${submitted} of ${progress.length} submitted`,
      `${working} in progress`,
      `${notStarted} not started`,
      returned ? `${returned} returned for changes` : null,
    ]
      .filter(Boolean)
      .join(", ");
    const result = await notify(supabase, { kind: "awareness.officer_digest", title: `${cycle.title}: ${submitted} of ${progress.length} in`, body: `${body}.` });
    digest = result.ok;
  }

  return NextResponse.json({ ok: true, sent, digest });
}
