import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { composeReport, type ReportModel } from "@/lib/awareness/compose";
import { isLateReport, reportStage } from "@/lib/awareness/labels";
import { loadReportContext, toReportInput, type CycleRow } from "@/lib/awareness/load";

interface ProgressRow {
  committee_id: string;
  committee_name: string;
  status: string;
  internal_status: string | null;
  entries: number;
  submitted_at: string | null;
  deadline: string | null;
}

/**
 * Every committee's place in one Awareness Month. The report itself is composed
 * only once it has reached the officers. Throws when it cannot be read, so a
 * report never shows "nobody took part" because of an outage.
 */
export async function awarenessOutcomes(supabase: SupabaseClient, cycle: CycleRow) {
  const { data, error } = await supabase.rpc("awareness_progress", { p_cycle: cycle.id });
  if (error) throw new Error(`awareness_progress: ${error.message}`);
  return Promise.all(
    ((data ?? []) as ProgressRow[]).map(async (row) => {
      let model: ReportModel | null = null;
      if (["submitted", "returned", "accepted"].includes(row.status)) {
        const ctx = await loadReportContext(supabase, cycle, row.committee_id);
        if (ctx) model = composeReport(toReportInput(ctx));
      }
      return { row, stage: reportStage(row.status, row.internal_status, row.entries), late: isLateReport(row), model };
    }),
  );
}
