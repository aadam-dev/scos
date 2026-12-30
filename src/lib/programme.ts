import "server-only";
import { currentCycle } from "@/lib/awareness/load";
import { standings } from "@/lib/home";
import { safeRows } from "@/lib/ops";
import { standingCounts } from "@/lib/taking-part-data";
import { byNeed } from "@/lib/standing";
import { createClient } from "@/lib/supabase/server";

/** What the officer desk and the committees page both show, from one read. */
export async function loadProgramme() {
  const supabase = await createClient();
  const [all, cycle, parts] = await Promise.all([standings(), currentCycle(supabase).catch(() => null), standingCounts()]);
  const reports = cycle
    ? await safeRows<{ id: string; committee_id: string; status: string; submitted_at: string | null; committees: { name: string } | null }>(() =>
        supabase.from("awareness_reports").select("id, committee_id, status, submitted_at, committees(name)").eq("cycle_id", cycle.id).returns<{ id: string; committee_id: string; status: string; submitted_at: string | null; committees: { name: string } | null }[]>(),
      )
    : [];
  return {
    cycle,
    parts,
    reports,
    reportOf: new Map(reports.map((r) => [r.committee_id, r.status])),
    active: all.filter((s) => s.standing.key !== "not_started").sort(byNeed),
    waiting: all.filter((s) => s.standing.key === "not_started").sort((a, b) => a.row.name.localeCompare(b.row.name)),
  };
}
